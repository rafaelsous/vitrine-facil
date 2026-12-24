-- Vitrine Fácil — offline de verdade (migration 0013, Fase 3b)
-- Pré-requisitos: migrations 0001 a 0012 aplicadas.
-- JANELA: pode aplicar antes ou depois do app novo, sem venda real no
-- meio. App antigo ignora as colunas/parâmetros novos (têm default);
-- app novo sem esta migration continua online-only: as chamadas novas
-- caem para as assinaturas antigas e a fila avisa que falta a 0013.
--
-- O que muda:
-- - client_request_id em sale_payments e finance_entries (+ índice
--   único por loja): pagamento a prazo e movimentação manual registrados
--   offline podem ser reenviados sem duplicar (timeout depois de gravar
--   é o caso normal da fila, não exceção).
-- - register_sale_payment aceita p_client_request_id e p_paid_date
--   (data em que o pagamento aconteceu offline, não a da sincronização;
--   o financeiro do mês certo recebe o valor). Reenvio com o mesmo
--   client_request_id devolve o saldo atual sem registrar de novo.
-- - create_sale_items aceita p_already_realized: venda registrada
--   offline já aconteceu no mundo real, então a sincronização NÃO a
--   recusa por estoque (o estoque pode ficar negativo e é sinalizado
--   no app para ajuste) nem por vencimento a prazo que venceu enquanto
--   esperava conexão. Todas as outras validações continuam.
-- - As travas de estoque >= 0 saem de products/product_variants: sem
--   isso, a venda offline aceita quebraria na constraint. O cadastro
--   continua recusando estoque negativo digitado (save_product valida);
--   negativo só nasce de venda já realizada sincronizada depois.

begin;

alter table public.sale_payments
  add column if not exists client_request_id uuid;
create unique index if not exists sale_payments_client_request_id_idx
  on public.sale_payments (store_id, client_request_id)
  where client_request_id is not null;

alter table public.finance_entries
  add column if not exists client_request_id uuid;
create unique index if not exists finance_entries_client_request_id_idx
  on public.finance_entries (store_id, client_request_id)
  where client_request_id is not null;

-- Estoque negativo sinalizado é consequência aceita da venda offline
-- (decisão aprovada): as constraints de não-negativo precisam sair.
alter table public.products
  drop constraint if exists products_stock_non_negative;
alter table public.product_variants
  drop constraint if exists product_variants_stock_check;

-- Assinatura antiga sai para não virar overload ambíguo no PostgREST;
-- a nova tem default em tudo que é novo, então o app antigo continua
-- chamando sem os parâmetros novos.
drop function if exists public.create_sale_items(uuid, jsonb, text, uuid, uuid, date, date);
drop function if exists public.register_sale_payment(uuid, numeric, text);

create or replace function public.create_sale_items(
  p_store_id uuid,
  p_items jsonb,
  p_payment text,
  p_client_request_id uuid default null,
  p_customer_id uuid default null,
  p_due_date date default null,
  p_sale_date date default null,
  p_already_realized boolean default false
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_sale_id uuid;
  v_sale_date timestamptz;
  v_total numeric;
  v_missing_product boolean;
  v_out_of_stock_name text;
  v_is_fiado boolean := lower(trim(coalesce(p_payment, ''))) = 'fiado';
begin
  if v_user is null or not public.can_write_store(p_store_id) then
    raise exception 'Você não tem permissão para registrar vendas nesta loja.' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_payment, ''))) = 0 then
    raise exception 'Informe a forma de pagamento.' using errcode = 'P0001';
  end if;
  if p_customer_id is null then
    raise exception 'Selecione o cliente da venda.' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.customers
    where id = p_customer_id and store_id = p_store_id
  ) then
    raise exception 'Cliente selecionado não encontrado nesta loja.' using errcode = 'P0001';
  end if;
  if v_is_fiado and p_due_date is null then
    raise exception 'Informe a data de vencimento do fiado.' using errcode = 'P0001';
  end if;
  if p_sale_date is not null
     and p_sale_date > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data da venda não pode estar no futuro. Escolha hoje ou um dia anterior.'
      using errcode = 'P0001';
  end if;
  if v_is_fiado
     and not coalesce(p_already_realized, false)
     and p_due_date < (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data de vencimento do fiado não pode estar no passado. Escolha hoje ou um dia futuro.'
      using errcode = 'P0001';
  end if;
  -- Instante gravado em sales.date/financeiro: hoje = agora (topo da
  -- lista); dia anterior = meio-dia local daquele dia.
  v_sale_date := case
    when p_sale_date is null
      or p_sale_date = (now() at time zone 'America/Sao_Paulo')::date
    then now()
    else (p_sale_date::timestamp + interval '12 hours')
      at time zone 'America/Sao_Paulo'
  end;
  if p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) = 0 then
    raise exception 'Adicione pelo menos um produto à venda.' using errcode = 'P0001';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_items)
      as item(product_id uuid, variant_id uuid, quantity integer, unit_price numeric)
    where product_id is null or quantity is null or quantity <= 0
       or unit_price is null or unit_price <= 0
  ) then
    raise exception 'Confira os itens da venda: quantidade e preço devem ser maiores que zero.'
      using errcode = 'P0001';
  end if;

  -- Idempotência: repetir a mesma tentativa devolve a venda já criada,
  -- sem baixar estoque nem lançar receita de novo.
  if p_client_request_id is not null then
    select id into v_sale_id
    from public.sales
    where store_id = p_store_id and client_request_id = p_client_request_id;
    if v_sale_id is not null then
      return v_sale_id;
    end if;
  end if;

  -- Trava produtos e variações em ordem determinística (anti-deadlock).
  perform p.id
  from public.products p
  where p.store_id = p_store_id
    and p.id in (
      select product_id
      from jsonb_to_recordset(p_items)
        as item(product_id uuid, variant_id uuid, quantity integer, unit_price numeric)
    )
  order by p.id
  for update;
  perform v.id
  from public.product_variants v
  where v.store_id = p_store_id
    and v.id in (
      select variant_id
      from jsonb_to_recordset(p_items)
        as item(product_id uuid, variant_id uuid, quantity integer, unit_price numeric)
      where variant_id is not null
    )
  order by v.id
  for update;

  select exists (
    select 1
    from (
      select distinct product_id
      from jsonb_to_recordset(p_items)
        as item(product_id uuid, variant_id uuid, quantity integer, unit_price numeric)
    ) requested
    where not exists (
      select 1 from public.products p
      where p.id = requested.product_id and p.store_id = p_store_id
    )
  ) into v_missing_product;
  if v_missing_product then
    raise exception 'Produto da venda não encontrado.' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items)
      as item(product_id uuid, variant_id uuid, quantity integer, unit_price numeric)
    where item.variant_id is null
      and exists (
        select 1 from public.product_variants v where v.product_id = item.product_id
      )
  ) then
    raise exception 'Selecione o tamanho vendido.' using errcode = 'P0001';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_items)
      as item(product_id uuid, variant_id uuid, quantity integer, unit_price numeric)
    where item.variant_id is not null
      and not exists (
        select 1 from public.product_variants v
        where v.id = item.variant_id
          and v.product_id = item.product_id
          and v.store_id = p_store_id
      )
  ) then
    raise exception 'Tamanho selecionado não encontrado para este produto.' using errcode = 'P0001';
  end if;

  -- Estoque somando itens repetidos do mesmo produto/tamanho.
  select p.name into v_out_of_stock_name
  from (
    select product_id, variant_id, sum(quantity) as quantity
    from jsonb_to_recordset(p_items)
      as item(product_id uuid, variant_id uuid, quantity integer, unit_price numeric)
    group by product_id, variant_id
  ) grouped
  join public.products p on p.id = grouped.product_id
  left join public.product_variants v on v.id = grouped.variant_id
  where grouped.quantity > coalesce(v.stock, p.stock)
  limit 1;
  if v_out_of_stock_name is not null and not coalesce(p_already_realized, false) then
    raise exception 'Estoque insuficiente de % para concluir a venda.', v_out_of_stock_name
      using errcode = 'P0001';
  end if;

  select round(sum(quantity * unit_price), 2) into v_total
  from jsonb_to_recordset(p_items)
    as item(product_id uuid, variant_id uuid, quantity integer, unit_price numeric);

  insert into public.sales (
    store_id, user_id, total, payment, date, client_request_id,
    customer_id, due_date, amount_paid
  )
  values (
    p_store_id, v_user, v_total, trim(p_payment), v_sale_date,
    p_client_request_id,
    p_customer_id,
    case when v_is_fiado then p_due_date else null end,
    case when v_is_fiado then 0 else v_total end
  )
  returning id into v_sale_id;

  insert into public.sale_items (
    sale_id, product_id, quantity, unit_price, total, variant_id, variant_label
  )
  select
    v_sale_id, item.product_id, item.quantity, item.unit_price,
    round(item.quantity * item.unit_price, 2), item.variant_id, v.label
  from jsonb_to_recordset(p_items)
    as item(product_id uuid, variant_id uuid, quantity integer, unit_price numeric)
  left join public.product_variants v on v.id = item.variant_id;

  update public.product_variants v
  set stock = v.stock - grouped.quantity
  from (
    select variant_id, sum(quantity) as quantity
    from jsonb_to_recordset(p_items)
      as item(product_id uuid, variant_id uuid, quantity integer, unit_price numeric)
    where variant_id is not null
    group by variant_id
  ) grouped
  where v.id = grouped.variant_id;

  update public.products p
  set stock = p.stock - grouped.quantity
  from (
    select product_id, sum(quantity) as quantity
    from jsonb_to_recordset(p_items)
      as item(product_id uuid, variant_id uuid, quantity integer, unit_price numeric)
    group by product_id
  ) grouped
  where p.id = grouped.product_id;

  -- Fiado não lança receita agora: ela entra a cada pagamento registrado.
  if not v_is_fiado then
    insert into public.finance_entries (
      store_id, user_id, type, description, amount, date, sale_id
    )
    values (
      p_store_id, v_user, 'income', 'Venda registrada', v_total, v_sale_date, v_sale_id
    );
  end if;

  return v_sale_id;
end;
$$;

create or replace function public.register_sale_payment(
  p_sale_id uuid,
  p_amount numeric,
  p_method text,
  p_client_request_id uuid default null,
  p_paid_date date default null
)
returns numeric
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_sale public.sales%rowtype;
  v_balance numeric;
  v_payment_id uuid;
  v_paid_at timestamptz;
begin
  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'Venda não encontrada.' using errcode = 'P0001';
  end if;
  if v_user is null or not public.can_write_store(v_sale.store_id) then
    raise exception 'Você não tem permissão para registrar pagamentos nesta loja.' using errcode = 'P0001';
  end if;
  -- Idempotência da fila offline: reenvio do mesmo pagamento devolve
  -- o saldo atual sem registrar (nem lançar receita) de novo.
  if p_client_request_id is not null and exists (
    select 1 from public.sale_payments
    where store_id = v_sale.store_id
      and client_request_id = p_client_request_id
  ) then
    return v_sale.total - v_sale.amount_paid;
  end if;
  if lower(trim(v_sale.payment)) <> 'fiado' then
    raise exception 'Só vendas no fiado recebem pagamentos depois.' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_method, ''))) = 0 then
    raise exception 'Informe a forma de pagamento.' using errcode = 'P0001';
  end if;
  if p_paid_date is not null
     and p_paid_date > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data do pagamento não pode estar no futuro.' using errcode = 'P0001';
  end if;
  v_balance := v_sale.total - v_sale.amount_paid;
  if v_balance <= 0 then
    raise exception 'Este fiado já está quitado.' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Informe um valor de pagamento maior que zero.' using errcode = 'P0001';
  end if;
  if p_amount > v_balance then
    raise exception 'O pagamento não pode ser maior que o saldo a receber (%).',
      to_char(v_balance, 'FM999G999G990D00')
      using errcode = 'P0001';
  end if;
  -- Pagamento offline entra na data em que aconteceu (meio-dia local
  -- para o dia não virar por fuso); hoje/sem data = agora.
  v_paid_at := case
    when p_paid_date is null
      or p_paid_date = (now() at time zone 'America/Sao_Paulo')::date
    then now()
    else (p_paid_date::timestamp + interval '12 hours')
      at time zone 'America/Sao_Paulo'
  end;

  insert into public.sale_payments (
    store_id, sale_id, amount, method, paid_at, client_request_id
  )
  values (
    v_sale.store_id, p_sale_id, p_amount, trim(p_method), v_paid_at,
    p_client_request_id
  )
  returning id into v_payment_id;

  update public.sales
  set amount_paid = amount_paid + p_amount
  where id = p_sale_id;

  insert into public.finance_entries (
    store_id, user_id, type, description, amount, date, sale_id, sale_payment_id
  )
  values (
    v_sale.store_id, v_user, 'income', 'Pagamento de fiado', p_amount, v_paid_at,
    p_sale_id, v_payment_id
  );

  return v_balance - p_amount;
end;
$$;

revoke execute on function public.create_sale_items(uuid, jsonb, text, uuid, uuid, date, date, boolean) from public, anon;
grant execute on function public.create_sale_items(uuid, jsonb, text, uuid, uuid, date, date, boolean) to authenticated;
revoke execute on function public.register_sale_payment(uuid, numeric, text, uuid, date) from public, anon;
grant execute on function public.register_sale_payment(uuid, numeric, text, uuid, date) to authenticated;

commit;
