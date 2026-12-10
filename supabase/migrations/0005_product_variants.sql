-- Vitrine Fácil — variações de produto (tamanhos) no mesmo registro.
-- Requer a migration 0004 aplicada antes.
-- Um produto pode ter várias variações (ex.: P, M, G), cada uma com seu
-- estoque. products.stock continua sendo o total (soma das variações),
-- mantido pelas funções abaixo, para listagens e alertas seguirem simples.

begin;

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  label text not null check (length(trim(label)) > 0),
  stock integer not null default 0 check (stock >= 0),
  created_at timestamptz not null default now(),
  unique (product_id, label)
);

create index if not exists product_variants_store_idx
  on public.product_variants (store_id);
create index if not exists product_variants_product_idx
  on public.product_variants (product_id);

alter table public.product_variants enable row level security;

drop policy if exists variants_select on public.product_variants;
create policy variants_select on public.product_variants
  for select to authenticated using (public.can_read_store(store_id));
drop policy if exists variants_insert on public.product_variants;
create policy variants_insert on public.product_variants
  for insert to authenticated with check (public.can_write_store(store_id));
drop policy if exists variants_update on public.product_variants;
create policy variants_update on public.product_variants
  for update to authenticated
  using (public.can_write_store(store_id))
  with check (public.can_write_store(store_id));
drop policy if exists variants_delete on public.product_variants;
create policy variants_delete on public.product_variants
  for delete to authenticated using (public.can_write_store(store_id));

-- Produtos antigos com tamanho viram uma variação com o estoque atual.
insert into public.product_variants (store_id, product_id, label, stock)
select store_id, id, trim(size), greatest(stock, 0)
from public.products
where size is not null and length(trim(size)) > 0
on conflict (product_id, label) do nothing;

-- A venda guarda qual variação foi vendida (rótulo congelado para histórico).
alter table public.sale_items
  add column if not exists variant_id uuid
    references public.product_variants (id) on delete set null;
alter table public.sale_items
  add column if not exists variant_label text;

-- Salva produto + variações numa transação só.
-- p_product_id nulo = novo produto. p_variants: [{"label":"M","stock":3}]
-- Sem variações, p_stock é o estoque único do produto.
create or replace function public.save_product(
  p_store_id uuid,
  p_product_id uuid,
  p_name text,
  p_category text,
  p_price numeric,
  p_cost numeric,
  p_stock integer,
  p_low_stock_at integer,
  p_color text,
  p_variants jsonb default '[]'::jsonb
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_product_id uuid;
  v_variant jsonb;
  v_label text;
  v_variant_stock integer;
  v_total_stock integer := 0;
  v_labels text[] := '{}';
begin
  if v_user is null or not public.can_write_store(p_store_id) then
    raise exception 'Você não tem permissão para salvar produtos nesta loja.' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Informe o nome do produto.' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_category, ''))) = 0 then
    raise exception 'Informe a categoria do produto.' using errcode = 'P0001';
  end if;
  if p_price is null or p_price <= 0 then
    raise exception 'Informe um preço válido para o produto.' using errcode = 'P0001';
  end if;
  if coalesce(p_cost, 0) < 0 or coalesce(p_stock, 0) < 0 then
    raise exception 'Custo e estoque não podem ser negativos.' using errcode = 'P0001';
  end if;

  if p_product_id is null then
    insert into public.products (
      store_id, name, category, price, cost, stock, low_stock_at, color, size
    )
    values (
      p_store_id, trim(p_name), trim(p_category), p_price, coalesce(p_cost, 0),
      0, coalesce(p_low_stock_at, 3), nullif(trim(coalesce(p_color, '')), ''), null
    )
    returning id into v_product_id;
  else
    update public.products
    set name = trim(p_name),
        category = trim(p_category),
        price = p_price,
        cost = coalesce(p_cost, 0),
        low_stock_at = coalesce(p_low_stock_at, 3),
        color = nullif(trim(coalesce(p_color, '')), ''),
        size = null
    where id = p_product_id and store_id = p_store_id
    returning id into v_product_id;
    if v_product_id is null then
      raise exception 'Produto não encontrado nesta loja.' using errcode = 'P0001';
    end if;
  end if;

  for v_variant in
    select * from jsonb_array_elements(coalesce(p_variants, '[]'::jsonb))
  loop
    v_label := trim(coalesce(v_variant ->> 'label', ''));
    v_variant_stock := coalesce((v_variant ->> 'stock')::integer, 0);
    if length(v_label) = 0 then
      raise exception 'Informe o tamanho de cada variação.' using errcode = 'P0001';
    end if;
    if v_variant_stock < 0 then
      raise exception 'A quantidade de cada variação não pode ser negativa.' using errcode = 'P0001';
    end if;
    if v_label = any (v_labels) then
      raise exception 'A variação "%" foi informada duas vezes.', v_label using errcode = 'P0001';
    end if;
    v_labels := array_append(v_labels, v_label);
    v_total_stock := v_total_stock + v_variant_stock;

    insert into public.product_variants (store_id, product_id, label, stock)
    values (p_store_id, v_product_id, v_label, v_variant_stock)
    on conflict (product_id, label)
    do update set stock = excluded.stock;
  end loop;

  -- Variações removidas na edição saem do cadastro (vendas antigas
  -- mantêm o rótulo congelado em sale_items.variant_label).
  delete from public.product_variants
  where product_id = v_product_id
    and not (label = any (v_labels));

  update public.products
  set stock = case
        when jsonb_array_length(coalesce(p_variants, '[]'::jsonb)) > 0
          then v_total_stock
        else coalesce(p_stock, 0)
      end
  where id = v_product_id;

  return v_product_id;
end;
$$;

-- Venda com variação: baixa o estoque da variação e o total do produto.
drop function if exists public.create_sale(uuid, uuid, integer, numeric, text, uuid);
create or replace function public.create_sale(
  p_store_id uuid,
  p_product_id uuid,
  p_quantity integer,
  p_total numeric,
  p_payment text,
  p_client_request_id uuid default null,
  p_variant_id uuid default null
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

  insert into public.sales (store_id, user_id, total, payment, client_request_id)
  values (p_store_id, v_user, p_total, trim(p_payment), p_client_request_id)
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

  insert into public.finance_entries (
    store_id, user_id, type, description, amount, date, sale_id
  )
  values (
    p_store_id, v_user, 'income', 'Venda registrada', p_total, v_sale_date, v_sale_id
  );

  return v_sale_id;
end;
$$;

drop function if exists public.update_sale(uuid, uuid, integer, numeric, text);
create or replace function public.update_sale(
  p_sale_id uuid,
  p_product_id uuid,
  p_quantity integer,
  p_total numeric,
  p_payment text,
  p_variant_id uuid default null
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
begin
  select * into v_sale from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'Venda não encontrada.' using errcode = 'P0001';
  end if;
  if v_user is null or not public.can_write_store(v_sale.store_id) then
    raise exception 'Você não tem permissão para alterar vendas desta loja.' using errcode = 'P0001';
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
  set total = p_total, payment = trim(p_payment)
  where id = p_sale_id;

  update public.sale_items
  set product_id = p_product_id,
      quantity = p_quantity,
      unit_price = round(p_total / p_quantity, 2),
      total = p_total,
      variant_id = v_new_variant.id,
      variant_label = v_new_variant.label
  where id = v_item.id;

  update public.finance_entries
  set amount = p_total
  where sale_id = p_sale_id;
  if not found then
    insert into public.finance_entries (
      store_id, user_id, type, description, amount, date, sale_id
    )
    values (
      v_sale.store_id, v_user, 'income', 'Venda registrada', p_total, v_sale.date, p_sale_id
    );
  end if;
end;
$$;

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

  delete from public.finance_entries where sale_id = p_sale_id;
  delete from public.sale_items where sale_id = p_sale_id;
  delete from public.sales where id = p_sale_id;
end;
$$;

revoke execute on function public.save_product(uuid, uuid, text, text, numeric, numeric, integer, integer, text, jsonb) from public, anon;
grant execute on function public.save_product(uuid, uuid, text, text, numeric, numeric, integer, integer, text, jsonb) to authenticated;
revoke execute on function public.create_sale(uuid, uuid, integer, numeric, text, uuid, uuid) from public, anon;
grant execute on function public.create_sale(uuid, uuid, integer, numeric, text, uuid, uuid) to authenticated;
revoke execute on function public.update_sale(uuid, uuid, integer, numeric, text, uuid) from public, anon;
grant execute on function public.update_sale(uuid, uuid, integer, numeric, text, uuid) to authenticated;
revoke execute on function public.delete_sale(uuid) from public, anon;
grant execute on function public.delete_sale(uuid) to authenticated;

commit;
