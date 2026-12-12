-- Vitrine Fácil — clientes e contas a receber (fiado) (migration 0008)
-- Pré-requisitos: migrations 0001 a 0007 aplicadas.
-- ATENÇÃO: create_sale/update_sale mudam de assinatura. Aplique esta
-- migration JUNTO com a versão nova do app, na mesma janela: o app antigo
-- chama as assinaturas anteriores e o novo exige cliente em toda venda.
--
-- Regras:
-- - TODA venda nova/editada exige um cliente da loja (histórico de compras).
--   Vendas antigas sem cliente (customer_id null) continuam existindo.
-- - Venda fiado exige vencimento, nasce com amount_paid = 0 e NÃO lança
--   receita no Financeiro. A receita entra a cada pagamento registrado
--   (parcial ou total) via register_sale_payment.
-- - Demais formas de pagamento nascem quitadas (amount_paid = total) e
--   lançam a receita na hora, como antes.

begin;

-- ------------------------------------------------------------
-- Clientes
-- ------------------------------------------------------------
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  phone text,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists customers_store_idx
  on public.customers (store_id, name);

alter table public.customers enable row level security;

drop policy if exists customers_select on public.customers;
create policy customers_select on public.customers
  for select to authenticated
  using (public.can_read_store(store_id));

drop policy if exists customers_insert on public.customers;
create policy customers_insert on public.customers
  for insert to authenticated
  with check (public.can_write_store(store_id));

drop policy if exists customers_update on public.customers;
create policy customers_update on public.customers
  for update to authenticated
  using (public.can_write_store(store_id))
  with check (public.can_write_store(store_id));

drop policy if exists customers_delete on public.customers;
create policy customers_delete on public.customers
  for delete to authenticated
  using (public.can_write_store(store_id));

-- ------------------------------------------------------------
-- Vendas: cliente, vencimento e valor já pago
-- ------------------------------------------------------------
alter table public.sales
  add column if not exists customer_id uuid
    references public.customers (id) on delete set null;
alter table public.sales
  add column if not exists due_date date;
alter table public.sales
  add column if not exists amount_paid numeric(12, 2) not null default 0;

-- Vendas existentes já foram recebidas na hora (inclusive fiados antigos,
-- que lançavam receita imediata): nascem quitadas nesta migration.
update public.sales set amount_paid = total where amount_paid = 0;

alter table public.sales
  drop constraint if exists sales_amount_paid_non_negative;
alter table public.sales
  add constraint sales_amount_paid_non_negative check (amount_paid >= 0);

create index if not exists sales_customer_idx
  on public.sales (customer_id);
create index if not exists sales_store_due_idx
  on public.sales (store_id, due_date)
  where due_date is not null;

-- ------------------------------------------------------------
-- Pagamentos de fiado (parciais ou totais)
-- ------------------------------------------------------------
create table if not exists public.sale_payments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  sale_id uuid not null references public.sales (id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  method text not null check (length(trim(method)) > 0),
  paid_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists sale_payments_sale_idx
  on public.sale_payments (sale_id, paid_at);
create index if not exists sale_payments_store_idx
  on public.sale_payments (store_id);

alter table public.sale_payments enable row level security;

-- Leitura para membros da loja; escrita só pela RPC register_sale_payment
-- (security definer), para pagamento e receita nascerem juntos.
drop policy if exists sale_payments_select on public.sale_payments;
create policy sale_payments_select on public.sale_payments
  for select to authenticated
  using (public.can_read_store(store_id));

-- ------------------------------------------------------------
-- Financeiro: várias receitas por venda (pagamentos parciais)
-- ------------------------------------------------------------
alter table public.finance_entries
  add column if not exists sale_payment_id uuid
    references public.sale_payments (id) on delete cascade;

create unique index if not exists finance_entries_sale_payment_unique_idx
  on public.finance_entries (sale_payment_id)
  where sale_payment_id is not null;

-- O índice único por venda impedia mais de uma receita vinculada;
-- pagamentos parciais geram uma receita por pagamento.
drop index if exists public.finance_entries_sale_id_unique_idx;

-- ------------------------------------------------------------
-- create_sale: cliente obrigatório; fiado sem receita imediata
-- ------------------------------------------------------------
drop function if exists public.create_sale(uuid, uuid, integer, numeric, text, uuid, uuid);
create or replace function public.create_sale(
  p_store_id uuid,
  p_product_id uuid,
  p_quantity integer,
  p_total numeric,
  p_payment text,
  p_client_request_id uuid default null,
  p_variant_id uuid default null,
  p_customer_id uuid default null,
  p_due_date date default null
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_product public.products%rowtype;
  v_variant public.product_variants%rowtype;
  v_has_variants boolean;
  v_sale_id uuid;
  v_sale_date timestamptz;
  v_is_fiado boolean := lower(trim(coalesce(p_payment, ''))) = 'fiado';
begin
  if v_user is null or not public.can_write_store(p_store_id) then
    raise exception 'Você não tem permissão para registrar vendas nesta loja.' using errcode = 'P0001';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'A quantidade da venda deve ser maior que zero.' using errcode = 'P0001';
  end if;
  if p_total is null or p_total <= 0 then
    raise exception 'O total da venda deve ser maior que zero.' using errcode = 'P0001';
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

  if p_client_request_id is not null then
    select id into v_sale_id
    from public.sales
    where store_id = p_store_id and client_request_id = p_client_request_id;
    if v_sale_id is not null then
      return v_sale_id;
    end if;
  end if;

  select * into v_product
  from public.products
  where id = p_product_id and store_id = p_store_id
  for update;
  if not found then
    raise exception 'Produto da venda não encontrado.' using errcode = 'P0001';
  end if;

  select exists (
    select 1 from public.product_variants where product_id = p_product_id
  ) into v_has_variants;

  if v_has_variants then
    if p_variant_id is null then
      raise exception 'Selecione o tamanho vendido.' using errcode = 'P0001';
    end if;
    select * into v_variant
    from public.product_variants
    where id = p_variant_id and product_id = p_product_id and store_id = p_store_id
    for update;
    if not found then
      raise exception 'Tamanho selecionado não encontrado para este produto.' using errcode = 'P0001';
    end if;
    if v_variant.stock < p_quantity then
      raise exception 'Estoque insuficiente do tamanho % para concluir a venda.', v_variant.label
        using errcode = 'P0001';
    end if;
  elsif v_product.stock < p_quantity then
    raise exception 'Estoque insuficiente para concluir a venda.' using errcode = 'P0001';
  end if;

  insert into public.sales (
    store_id, user_id, total, payment, client_request_id,
    customer_id, due_date, amount_paid
  )
  values (
    p_store_id, v_user, p_total, trim(p_payment), p_client_request_id,
    p_customer_id,
    case when v_is_fiado then p_due_date else null end,
    case when v_is_fiado then 0 else p_total end
  )
  returning id, date into v_sale_id, v_sale_date;

  insert into public.sale_items (
    sale_id, product_id, quantity, unit_price, total, variant_id, variant_label
  )
  values (
    v_sale_id, p_product_id, p_quantity,
    round(p_total / p_quantity, 2), p_total,
    v_variant.id, v_variant.label
  );

  if v_variant.id is not null then
    update public.product_variants
    set stock = stock - p_quantity
    where id = v_variant.id;
  end if;
  update public.products
  set stock = stock - p_quantity
  where id = p_product_id;

  -- Fiado não lança receita agora: ela entra a cada pagamento registrado.
  if not v_is_fiado then
    insert into public.finance_entries (
      store_id, user_id, type, description, amount, date, sale_id
    )
    values (
      p_store_id, v_user, 'income', 'Venda registrada', p_total, v_sale_date, v_sale_id
    );
  end if;

  return v_sale_id;
end;
$$;

-- ------------------------------------------------------------
-- update_sale: cliente obrigatório; com pagamentos, não edita
-- ------------------------------------------------------------
drop function if exists public.update_sale(uuid, uuid, integer, numeric, text, uuid);
create or replace function public.update_sale(
  p_sale_id uuid,
  p_product_id uuid,
  p_quantity integer,
  p_total numeric,
  p_payment text,
  p_variant_id uuid default null,
  p_customer_id uuid default null,
  p_due_date date default null
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_sale public.sales%rowtype;
  v_item public.sale_items%rowtype;
  v_item_count integer;
  v_new_product public.products%rowtype;
  v_new_variant public.product_variants%rowtype;
  v_has_variants boolean;
  v_available integer;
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
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'A quantidade da venda deve ser maior que zero.' using errcode = 'P0001';
  end if;
  if p_total is null or p_total <= 0 then
    raise exception 'O total da venda deve ser maior que zero.' using errcode = 'P0001';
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

  select count(*) into v_item_count
  from public.sale_items where sale_id = p_sale_id;
  if v_item_count <> 1 then
    raise exception 'Esta venda possui mais de um item e não pode ser editada pelo aplicativo.' using errcode = 'P0001';
  end if;

  select * into v_item
  from public.sale_items where sale_id = p_sale_id
  for update;

  perform id from public.products
  where id in (v_item.product_id, p_product_id)
  order by id
  for update;
  perform id from public.product_variants
  where id in (v_item.variant_id, p_variant_id)
  order by id
  for update;

  select * into v_new_product
  from public.products
  where id = p_product_id and store_id = v_sale.store_id;
  if not found then
    raise exception 'Produto da venda não encontrado.' using errcode = 'P0001';
  end if;

  select exists (
    select 1 from public.product_variants where product_id = p_product_id
  ) into v_has_variants;

  if v_has_variants then
    if p_variant_id is null then
      raise exception 'Selecione o tamanho vendido.' using errcode = 'P0001';
    end if;
    select * into v_new_variant
    from public.product_variants
    where id = p_variant_id and product_id = p_product_id
      and store_id = v_sale.store_id;
    if not found then
      raise exception 'Tamanho selecionado não encontrado para este produto.' using errcode = 'P0001';
    end if;
    v_available := v_new_variant.stock
      + case when v_item.variant_id = p_variant_id then v_item.quantity else 0 end;
    if v_available < p_quantity then
      raise exception 'Estoque insuficiente do tamanho % para concluir a venda.', v_new_variant.label
        using errcode = 'P0001';
    end if;
  else
    v_available := v_new_product.stock
      + case when v_item.product_id = p_product_id then v_item.quantity else 0 end;
    if v_available < p_quantity then
      raise exception 'Estoque insuficiente para concluir a venda.' using errcode = 'P0001';
    end if;
  end if;

  -- Devolve o estoque antigo e baixa o novo (variação e total).
  if v_item.variant_id is not null then
    update public.product_variants
    set stock = stock + v_item.quantity
    where id = v_item.variant_id;
  end if;
  update public.products
  set stock = stock + v_item.quantity
  where id = v_item.product_id;

  if v_new_variant.id is not null then
    update public.product_variants
    set stock = stock - p_quantity
    where id = v_new_variant.id;
  end if;
  update public.products
  set stock = stock - p_quantity
  where id = p_product_id;

  update public.sales
  set total = p_total,
      payment = trim(p_payment),
      customer_id = p_customer_id,
      due_date = case when v_is_fiado then p_due_date else null end,
      amount_paid = case when v_is_fiado then 0 else p_total end
  where id = p_sale_id;

  update public.sale_items
  set product_id = p_product_id,
      quantity = p_quantity,
      unit_price = round(p_total / p_quantity, 2),
      total = p_total,
      variant_id = v_new_variant.id,
      variant_label = v_new_variant.label
  where id = v_item.id;

  -- Receita vinculada acompanha a forma de pagamento (sem pagamentos
  -- registrados, há no máximo a receita imediata da venda).
  if v_is_fiado then
    delete from public.finance_entries
    where sale_id = p_sale_id and sale_payment_id is null;
  else
    update public.finance_entries
    set amount = p_total
    where sale_id = p_sale_id and sale_payment_id is null;
    if not found then
      insert into public.finance_entries (
        store_id, user_id, type, description, amount, date, sale_id
      )
      values (
        v_sale.store_id, v_user, 'income', 'Venda registrada', p_total, v_sale.date, p_sale_id
      );
    end if;
  end if;
end;
$$;

-- ------------------------------------------------------------
-- delete_sale: limpa pagamentos e receitas vinculadas
-- ------------------------------------------------------------
create or replace function public.delete_sale(p_sale_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_sale public.sales%rowtype;
  v_item record;
begin
  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'Venda não encontrada.' using errcode = 'P0001';
  end if;
  if v_user is null or not public.can_write_store(v_sale.store_id) then
    raise exception 'Você não tem permissão para excluir vendas desta loja.' using errcode = 'P0001';
  end if;

  for v_item in
    select product_id, variant_id, quantity
    from public.sale_items where sale_id = p_sale_id
  loop
    if v_item.variant_id is not null then
      update public.product_variants
      set stock = stock + v_item.quantity
      where id = v_item.variant_id;
    end if;
    update public.products
    set stock = stock + v_item.quantity
    where id = v_item.product_id;
  end loop;

  -- Receitas primeiro (FK sale_payment_id), depois pagamentos e itens.
  delete from public.finance_entries where sale_id = p_sale_id;
  delete from public.sale_payments where sale_id = p_sale_id;
  delete from public.sale_items where sale_id = p_sale_id;
  delete from public.sales where id = p_sale_id;
end;
$$;

-- ------------------------------------------------------------
-- register_sale_payment: pagamento parcial/total de fiado
-- ------------------------------------------------------------
create or replace function public.register_sale_payment(
  p_sale_id uuid,
  p_amount numeric,
  p_method text
)
returns numeric
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_sale public.sales%rowtype;
  v_balance numeric;
  v_payment_id uuid;
begin
  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'Venda não encontrada.' using errcode = 'P0001';
  end if;
  if v_user is null or not public.can_write_store(v_sale.store_id) then
    raise exception 'Você não tem permissão para registrar pagamentos nesta loja.' using errcode = 'P0001';
  end if;
  if lower(trim(v_sale.payment)) <> 'fiado' then
    raise exception 'Só vendas no fiado recebem pagamentos depois.' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_method, ''))) = 0 then
    raise exception 'Informe a forma de pagamento.' using errcode = 'P0001';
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

  insert into public.sale_payments (store_id, sale_id, amount, method)
  values (v_sale.store_id, p_sale_id, p_amount, trim(p_method))
  returning id into v_payment_id;

  update public.sales
  set amount_paid = amount_paid + p_amount
  where id = p_sale_id;

  insert into public.finance_entries (
    store_id, user_id, type, description, amount, date, sale_id, sale_payment_id
  )
  values (
    v_sale.store_id, v_user, 'income', 'Pagamento de fiado', p_amount, now(),
    p_sale_id, v_payment_id
  );

  return v_balance - p_amount;
end;
$$;

revoke execute on function public.create_sale(uuid, uuid, integer, numeric, text, uuid, uuid, uuid, date) from public, anon;
grant execute on function public.create_sale(uuid, uuid, integer, numeric, text, uuid, uuid, uuid, date) to authenticated;
revoke execute on function public.update_sale(uuid, uuid, integer, numeric, text, uuid, uuid, date) from public, anon;
grant execute on function public.update_sale(uuid, uuid, integer, numeric, text, uuid, uuid, date) to authenticated;
revoke execute on function public.delete_sale(uuid) from public, anon;
grant execute on function public.delete_sale(uuid) to authenticated;
revoke execute on function public.register_sale_payment(uuid, numeric, text) from public, anon;
grant execute on function public.register_sale_payment(uuid, numeric, text) to authenticated;

commit;
