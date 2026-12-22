-- Vitrine Fácil — data da venda informável e vencimento sem passado
-- (migration 0010)
-- Pré-requisitos: migrations 0001 a 0009 aplicadas.
-- JANELA: aplique junto com a versão nova do app, sem venda real no
-- meio (db push ou SQL Editor + migration repair). As RPCs novas têm
-- p_sale_date com default null e substituem as da 0009 (drop + create,
-- sem overload ambíguo): o app antigo, que não envia p_sale_date,
-- continua registrando venda com a data de hoje; o app novo sem esta
-- migration falha ao salvar venda, porque envia o parâmetro novo.
--
-- Regras novas (o restante é idêntico à 0009):
-- - p_sale_date (date, opcional): dia em que a venda aconteceu, para
--   lançar venda antiga esquecida. Futuro é recusado. Gravado em
--   sales.date (coluna que já era a data da venda; não há created_at
--   em sales) ao meio-dia de America/Sao_Paulo, para o dia não virar
--   por fuso na exibição; se for hoje, usa now() para a venda nova
--   ficar no topo da lista. O lançamento financeiro vinculado recebe
--   a mesma data, então Home/Financeiro refletem o mês da venda.
--   Pagamentos de fiado não mudam: receita na data do recebimento.
-- - Vencimento do fiado não pode estar no passado ao criar nem ao
--   trocar a data na edição. Sem constraint na tabela (histórico
--   vencido continua válido): a validação é nas RPCs. Na edição,
--   manter o vencimento original já vencido é permitido, para não
--   travar a correção de outra coisa; trocar para outra data passada
--   é recusado.
-- - Na edição sem p_sale_date (app antigo) ou com o mesmo dia, a data
--   original da venda é preservada, inclusive a hora.

begin;

drop function if exists public.create_sale_items(uuid, jsonb, text, uuid, uuid, date);
drop function if exists public.update_sale_items(uuid, jsonb, text, uuid, date);

create or replace function public.create_sale_items(
  p_store_id uuid,
  p_items jsonb,
  p_payment text,
  p_client_request_id uuid default null,
  p_customer_id uuid default null,
  p_due_date date default null,
  p_sale_date date default null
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
  if v_out_of_stock_name is not null then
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


create or replace function public.update_sale_items(
  p_sale_id uuid,
  p_items jsonb,
  p_payment text,
  p_customer_id uuid default null,
  p_due_date date default null,
  p_sale_date date default null
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_sale public.sales%rowtype;
  v_sale_date timestamptz;
  v_total numeric;
  v_missing_product boolean;
  v_out_of_stock_name text;
  v_is_fiado boolean := lower(trim(coalesce(p_payment, ''))) = 'fiado';
begin
  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'Venda não encontrada.' using errcode = 'P0001';
  end if;
  if v_user is null or not public.can_write_store(v_sale.store_id) then
    raise exception 'Você não tem permissão para alterar vendas desta loja.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.sale_payments where sale_id = p_sale_id)
     or (lower(trim(v_sale.payment)) = 'fiado' and v_sale.amount_paid > 0) then
    raise exception 'Esta venda já tem pagamentos registrados e não pode ser editada. Se precisar corrigir, exclua a venda e registre novamente.'
      using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_payment, ''))) = 0 then
    raise exception 'Informe a forma de pagamento.' using errcode = 'P0001';
  end if;
  if p_customer_id is null then
    raise exception 'Selecione o cliente da venda.' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.customers
    where id = p_customer_id and store_id = v_sale.store_id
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
  -- Vencimento passado só é recusado se for uma troca: manter o
  -- vencimento original já vencido não trava a edição de outra coisa.
  if v_is_fiado
     and p_due_date < (now() at time zone 'America/Sao_Paulo')::date
     and p_due_date is distinct from v_sale.due_date then
    raise exception 'A data de vencimento do fiado não pode estar no passado. Escolha hoje ou um dia futuro.'
      using errcode = 'P0001';
  end if;
  -- Sem data nova ou mesmo dia: preserva o instante original. Dia
  -- trocado para hoje: agora. Dia anterior: meio-dia local dele.
  v_sale_date := case
    when p_sale_date is null
      or p_sale_date = (v_sale.date at time zone 'America/Sao_Paulo')::date
    then v_sale.date
    when p_sale_date = (now() at time zone 'America/Sao_Paulo')::date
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

  -- Trava produtos/variações antigos e novos em ordem de id.
  perform p.id
  from public.products p
  where p.id in (
    select product_id from public.sale_items where sale_id = p_sale_id
    union
    select product_id
    from jsonb_to_recordset(p_items)
      as item(product_id uuid, variant_id uuid, quantity integer, unit_price numeric)
  )
  order by p.id
  for update;
  perform v.id
  from public.product_variants v
  where v.id in (
    select variant_id from public.sale_items
    where sale_id = p_sale_id and variant_id is not null
    union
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
      where p.id = requested.product_id and p.store_id = v_sale.store_id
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
          and v.store_id = v_sale.store_id
      )
  ) then
    raise exception 'Tamanho selecionado não encontrado para este produto.' using errcode = 'P0001';
  end if;

  -- Estoque disponível = atual + devolvido pelos itens antigos da venda,
  -- conferido somando itens repetidos do mesmo produto/tamanho.
  select p.name into v_out_of_stock_name
  from (
    select product_id, variant_id, sum(quantity) as quantity
    from jsonb_to_recordset(p_items)
      as item(product_id uuid, variant_id uuid, quantity integer, unit_price numeric)
    group by product_id, variant_id
  ) grouped
  join public.products p on p.id = grouped.product_id
  left join public.product_variants v on v.id = grouped.variant_id
  left join (
    select product_id, variant_id, sum(quantity) as quantity
    from public.sale_items
    where sale_id = p_sale_id
    group by product_id, variant_id
  ) restored
    on restored.product_id = grouped.product_id
   and restored.variant_id is not distinct from grouped.variant_id
  where grouped.quantity
        > coalesce(v.stock, p.stock) + coalesce(restored.quantity, 0)
  limit 1;
  if v_out_of_stock_name is not null then
    raise exception 'Estoque insuficiente de % para concluir a venda.', v_out_of_stock_name
      using errcode = 'P0001';
  end if;

  select round(sum(quantity * unit_price), 2) into v_total
  from jsonb_to_recordset(p_items)
    as item(product_id uuid, variant_id uuid, quantity integer, unit_price numeric);

  -- Devolve o estoque dos itens antigos e apaga os itens.
  update public.product_variants v
  set stock = v.stock + grouped.quantity
  from (
    select variant_id, sum(quantity) as quantity
    from public.sale_items
    where sale_id = p_sale_id and variant_id is not null
    group by variant_id
  ) grouped
  where v.id = grouped.variant_id;

  update public.products p
  set stock = p.stock + grouped.quantity
  from (
    select product_id, sum(quantity) as quantity
    from public.sale_items
    where sale_id = p_sale_id
    group by product_id
  ) grouped
  where p.id = grouped.product_id;

  delete from public.sale_items where sale_id = p_sale_id;

  insert into public.sale_items (
    sale_id, product_id, quantity, unit_price, total, variant_id, variant_label
  )
  select
    p_sale_id, item.product_id, item.quantity, item.unit_price,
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

  update public.sales
  set date = v_sale_date,
      total = v_total,
      payment = trim(p_payment),
      customer_id = p_customer_id,
      due_date = case when v_is_fiado then p_due_date else null end,
      amount_paid = case when v_is_fiado then 0 else v_total end
  where id = p_sale_id;

  -- Receita vinculada acompanha a forma de pagamento (sem pagamentos
  -- registrados, há no máximo a receita imediata da venda).
  if v_is_fiado then
    delete from public.finance_entries
    where sale_id = p_sale_id and sale_payment_id is null;
  else
    update public.finance_entries
    set amount = v_total,
        date = v_sale_date
    where sale_id = p_sale_id and sale_payment_id is null;
    if not found then
      insert into public.finance_entries (
        store_id, user_id, type, description, amount, date, sale_id
      )
      values (
        v_sale.store_id, v_user, 'income', 'Venda registrada', v_total, v_sale_date, p_sale_id
      );
    end if;
  end if;
end;
$$;

revoke execute on function public.create_sale_items(uuid, jsonb, text, uuid, uuid, date, date) from public, anon;
grant execute on function public.create_sale_items(uuid, jsonb, text, uuid, uuid, date, date) to authenticated;
revoke execute on function public.update_sale_items(uuid, jsonb, text, uuid, date, date) from public, anon;
grant execute on function public.update_sale_items(uuid, jsonb, text, uuid, date, date) to authenticated;

commit;
