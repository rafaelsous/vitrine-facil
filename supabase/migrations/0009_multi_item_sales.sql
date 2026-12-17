-- Vitrine Fácil — venda com vários produtos (migration 0009)
-- Pré-requisitos: migrations 0001 a 0008 aplicadas.
-- ATENÇÃO: aplique esta migration JUNTO com a versão nova do app, na
-- mesma janela. O app novo registra/edita vendas pelas RPCs
-- create_sale_items/update_sale_items; sem a migration, salvar venda
-- falha. As RPCs antigas create_sale/update_sale ficam intactas para
-- compatibilidade com versões anteriores do app.
--
-- Regras (as mesmas da 0008, agora para vários itens):
-- - p_items: array jsonb de
--   {"product_id": uuid, "variant_id": uuid|null,
--    "quantity": inteiro > 0, "unit_price": número > 0}.
-- - Cliente da loja é obrigatório; fiado exige vencimento, nasce com
--   amount_paid = 0 e sem receita; demais pagamentos nascem quitados
--   com a receita lançada. Editar venda com pagamentos é bloqueado.
-- - O total é calculado no servidor: soma de quantity * unit_price.
-- - Estoque é conferido somando itens repetidos do mesmo
--   produto/tamanho, e baixado por item (variação e total do produto).
-- - Linhas de produtos/variações são travadas em ordem de id para
--   evitar deadlock entre vendas simultâneas.

begin;

-- ------------------------------------------------------------
-- create_sale_items: venda nova com um ou mais itens
-- ------------------------------------------------------------
create or replace function public.create_sale_items(
  p_store_id uuid,
  p_items jsonb,
  p_payment text,
  p_client_request_id uuid default null,
  p_customer_id uuid default null,
  p_due_date date default null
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
    store_id, user_id, total, payment, client_request_id,
    customer_id, due_date, amount_paid
  )
  values (
    p_store_id, v_user, v_total, trim(p_payment), p_client_request_id,
    p_customer_id,
    case when v_is_fiado then p_due_date else null end,
    case when v_is_fiado then 0 else v_total end
  )
  returning id, date into v_sale_id, v_sale_date;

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

-- ------------------------------------------------------------
-- update_sale_items: edita a venda trocando todos os itens
-- ------------------------------------------------------------
create or replace function public.update_sale_items(
  p_sale_id uuid,
  p_items jsonb,
  p_payment text,
  p_customer_id uuid default null,
  p_due_date date default null
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_sale public.sales%rowtype;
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
  set total = v_total,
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
    set amount = v_total
    where sale_id = p_sale_id and sale_payment_id is null;
    if not found then
      insert into public.finance_entries (
        store_id, user_id, type, description, amount, date, sale_id
      )
      values (
        v_sale.store_id, v_user, 'income', 'Venda registrada', v_total, v_sale.date, p_sale_id
      );
    end if;
  end if;
end;
$$;

revoke execute on function public.create_sale_items(uuid, jsonb, text, uuid, uuid, date) from public, anon;
grant execute on function public.create_sale_items(uuid, jsonb, text, uuid, uuid, date) to authenticated;
revoke execute on function public.update_sale_items(uuid, jsonb, text, uuid, date) from public, anon;
grant execute on function public.update_sale_items(uuid, jsonb, text, uuid, date) to authenticated;

commit;
