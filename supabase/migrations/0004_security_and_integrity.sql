-- Vitrine Fácil — segurança e integridade (revisão de 2026-12-10)
--
-- Corrige:
--  1. Qualquer usuário autenticado podia se adicionar como membro de
--     qualquer loja (policy members_self) e até excluir a loja.
--  2. Venda não era transacional: venda/item/estoque/financeiro eram
--     requisições separadas e erros intermediários eram ignorados.
--  3. Estoque era baixado a partir de cache local, mascarando venda
--     sem estoque e perdendo atualizações concorrentes.
--  4. Cadastro com logo falhava e deixava loja órfã (logo antes do
--     vínculo em store_members).
--  5. Faltavam constraints de domínio e integridade entre lojas.
--
-- Execute este arquivo inteiro no SQL Editor do Supabase DEPOIS de
-- atualizar o app: versões antigas escreviam direto em sales,
-- sale_items e finance_entries vinculados, o que as novas policies
-- não permitem mais (essas escritas passam pelas RPCs abaixo).

begin;

-- ---------------------------------------------------------------------
-- 0. Reparo de dados: dono de loja sempre é membro "owner"
-- ---------------------------------------------------------------------
insert into public.store_members (store_id, user_id, role)
select id, owner_id, 'owner' from public.stores
on conflict (store_id, user_id) do update set role = 'owner';

-- Idempotência de venda (duplo toque / retry não duplica a venda)
alter table public.sales
  add column if not exists client_request_id uuid;

create unique index if not exists sales_client_request_id_idx
  on public.sales (store_id, client_request_id)
  where client_request_id is not null;

-- Uma venda tem no máximo uma receita vinculada
do $$
begin
  if exists (
    select 1 from public.finance_entries
    where sale_id is not null
    group by sale_id having count(*) > 1
  ) then
    raise exception 'Existem vendas com mais de uma receita vinculada em finance_entries. Remova as duplicadas antes de aplicar esta migration.';
  end if;
end $$;

create unique index if not exists finance_entries_sale_id_unique_idx
  on public.finance_entries (sale_id)
  where sale_id is not null;

-- ---------------------------------------------------------------------
-- 1. Funções auxiliares de permissão
-- ---------------------------------------------------------------------
create or replace function public.is_store_owner(target_store uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.stores
    where id = target_store and owner_id = auth.uid()
  );
$$;

create or replace function public.can_write_store(target_store uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.store_members
    where store_id = target_store
      and user_id = auth.uid()
      and role in ('owner', 'member')
  ) or public.is_store_owner(target_store);
$$;

create or replace function public.can_read_store(target_store uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_store_member(target_store) or public.is_store_owner(target_store);
$$;

-- ---------------------------------------------------------------------
-- 2. Policies por operação (substitui as policies "for all")
-- ---------------------------------------------------------------------
drop policy if exists profiles_self on public.profiles;
drop policy if exists stores_member on public.stores;
drop policy if exists members_self on public.store_members;
drop policy if exists products_member on public.products;
drop policy if exists sales_member on public.sales;
drop policy if exists entries_member on public.finance_entries;
drop policy if exists sale_items_member on public.sale_items;

-- Perfis: cada um só vê e edita o próprio; sem exclusão pelo app.
create policy profiles_select on public.profiles
  for select to authenticated using (id = auth.uid());
create policy profiles_insert on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy profiles_update on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- Lojas: membro lê; só o dono cria (para si), edita e exclui.
create policy stores_select on public.stores
  for select to authenticated using (public.can_read_store(id));
create policy stores_insert on public.stores
  for insert to authenticated with check (owner_id = auth.uid());
create policy stores_update on public.stores
  for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy stores_delete on public.stores
  for delete to authenticated using (owner_id = auth.uid());

-- Membros: ninguém se adiciona a uma loja. Só o dono convida
-- (member/viewer), altera e remove membros que não sejam o dono.
-- O vínculo do dono é criado pela RPC create_store.
create policy members_select on public.store_members
  for select to authenticated
  using (user_id = auth.uid() or public.is_store_member(store_id));
create policy members_insert on public.store_members
  for insert to authenticated
  with check (
    public.is_store_owner(store_id)
    and role in ('member', 'viewer')
  );
create policy members_update on public.store_members
  for update to authenticated
  using (public.is_store_owner(store_id) and role <> 'owner')
  with check (public.is_store_owner(store_id) and role in ('member', 'viewer'));
create policy members_delete on public.store_members
  for delete to authenticated
  using (public.is_store_owner(store_id) and role <> 'owner');

-- Produtos: membro lê; owner/member escreve (viewer só lê).
create policy products_select on public.products
  for select to authenticated using (public.can_read_store(store_id));
create policy products_insert on public.products
  for insert to authenticated with check (public.can_write_store(store_id));
create policy products_update on public.products
  for update to authenticated
  using (public.can_write_store(store_id))
  with check (public.can_write_store(store_id));
create policy products_delete on public.products
  for delete to authenticated using (public.can_write_store(store_id));

-- Vendas e itens: leitura para membros; escrita somente pelas RPCs
-- transacionais (create_sale/update_sale/delete_sale).
create policy sales_select on public.sales
  for select to authenticated using (public.can_read_store(store_id));
create policy sale_items_select on public.sale_items
  for select to authenticated
  using (exists (
    select 1 from public.sales s
    where s.id = sale_id and public.can_read_store(s.store_id)
  ));

-- Financeiro: lançamentos manuais podem ser editados/excluídos;
-- receita vinculada a venda só muda pelas RPCs de venda.
create policy entries_select on public.finance_entries
  for select to authenticated using (public.can_read_store(store_id));
create policy entries_insert on public.finance_entries
  for insert to authenticated
  with check (
    public.can_write_store(store_id)
    and user_id = auth.uid()
    and sale_id is null
  );
create policy entries_update on public.finance_entries
  for update to authenticated
  using (public.can_write_store(store_id) and sale_id is null)
  with check (
    public.can_write_store(store_id)
    and user_id = auth.uid()
    and sale_id is null
  );
create policy entries_delete on public.finance_entries
  for delete to authenticated
  using (public.can_write_store(store_id) and sale_id is null);

-- ---------------------------------------------------------------------
-- 3. Constraints de domínio (NOT VALID: valem para linhas novas sem
--    travar a migration por dados antigos; valide depois de limpar)
-- ---------------------------------------------------------------------
do $$
declare
  c record;
begin
  for c in
    select * from (values
      ('stores', 'stores_name_not_blank', 'length(trim(name)) > 0'),
      ('store_members', 'store_members_role_valid', 'role in (''owner'', ''member'', ''viewer'')'),
      ('products', 'products_name_not_blank', 'length(trim(name)) > 0'),
      ('products', 'products_category_not_blank', 'length(trim(category)) > 0'),
      ('products', 'products_price_non_negative', 'price >= 0'),
      ('products', 'products_cost_non_negative', 'cost >= 0'),
      ('products', 'products_stock_non_negative', 'stock >= 0'),
      ('products', 'products_low_stock_non_negative', 'low_stock_at >= 0'),
      ('sales', 'sales_total_positive', 'total > 0'),
      ('sales', 'sales_payment_not_blank', 'length(trim(payment)) > 0'),
      ('sale_items', 'sale_items_quantity_positive', 'quantity > 0'),
      ('sale_items', 'sale_items_unit_price_non_negative', 'unit_price >= 0'),
      ('sale_items', 'sale_items_total_non_negative', 'total >= 0'),
      ('finance_entries', 'finance_entries_amount_positive', 'amount > 0'),
      ('finance_entries', 'finance_entries_description_not_blank', 'length(trim(description)) > 0')
    ) as t(table_name, constraint_name, check_expr)
  loop
    if not exists (
      select 1 from pg_constraint where conname = c.constraint_name
    ) then
      execute format(
        'alter table public.%I add constraint %I check (%s) not valid',
        c.table_name, c.constraint_name, c.check_expr
      );
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 4. Integridade entre lojas e campos imutáveis (triggers)
-- ---------------------------------------------------------------------
create or replace function public.validate_sale_item_store()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_sale_store uuid;
  v_product_store uuid;
begin
  select store_id into v_sale_store from public.sales where id = new.sale_id;
  select store_id into v_product_store from public.products where id = new.product_id;
  if v_sale_store is null or v_product_store is null or v_sale_store <> v_product_store then
    raise exception 'O produto não pertence à loja desta venda.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists sale_items_validate_store on public.sale_items;
create trigger sale_items_validate_store
  before insert or update of sale_id, product_id on public.sale_items
  for each row execute function public.validate_sale_item_store();

create or replace function public.validate_finance_sale_store()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_sale_store uuid;
begin
  if new.sale_id is not null then
    select store_id into v_sale_store from public.sales where id = new.sale_id;
    if v_sale_store is null or v_sale_store <> new.store_id then
      raise exception 'A venda vinculada não pertence a esta loja.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists finance_entries_validate_sale_store on public.finance_entries;
create trigger finance_entries_validate_sale_store
  before insert or update of sale_id, store_id on public.finance_entries
  for each row execute function public.validate_finance_sale_store();

create or replace function public.prevent_store_change()
returns trigger language plpgsql as $$
begin
  if new.store_id is distinct from old.store_id then
    raise exception 'Não é permitido mover um registro para outra loja.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists products_prevent_store_change on public.products;
create trigger products_prevent_store_change
  before update of store_id on public.products
  for each row execute function public.prevent_store_change();

drop trigger if exists sales_prevent_store_change on public.sales;
create trigger sales_prevent_store_change
  before update of store_id on public.sales
  for each row execute function public.prevent_store_change();

drop trigger if exists finance_entries_prevent_store_change on public.finance_entries;
create trigger finance_entries_prevent_store_change
  before update of store_id on public.finance_entries
  for each row execute function public.prevent_store_change();

-- ---------------------------------------------------------------------
-- 5. RPCs transacionais
-- ---------------------------------------------------------------------
create or replace function public.create_store(p_name text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_store_id uuid;
begin
  if v_user is null then
    raise exception 'É preciso estar autenticado para criar uma loja.' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Informe o nome da loja.' using errcode = 'P0001';
  end if;

  insert into public.stores (owner_id, name)
  values (v_user, trim(p_name))
  returning id into v_store_id;

  insert into public.store_members (store_id, user_id, role)
  values (v_store_id, v_user, 'owner');

  return v_store_id;
end;
$$;

create or replace function public.create_sale(
  p_store_id uuid,
  p_product_id uuid,
  p_quantity integer,
  p_total numeric,
  p_payment text,
  p_client_request_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_product public.products%rowtype;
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
  if v_product.stock < p_quantity then
    raise exception 'Estoque insuficiente para concluir a venda.' using errcode = 'P0001';
  end if;

  insert into public.sales (store_id, user_id, total, payment, client_request_id)
  values (p_store_id, v_user, p_total, trim(p_payment), p_client_request_id)
  returning id, date into v_sale_id, v_sale_date;

  insert into public.sale_items (sale_id, product_id, quantity, unit_price, total)
  values (
    v_sale_id,
    p_product_id,
    p_quantity,
    round(p_total / p_quantity, 2),
    p_total
  );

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

create or replace function public.update_sale(
  p_sale_id uuid,
  p_product_id uuid,
  p_quantity integer,
  p_total numeric,
  p_payment text
)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_sale public.sales%rowtype;
  v_item public.sale_items%rowtype;
  v_item_count integer;
  v_new_product public.products%rowtype;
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

  -- Trava os produtos envolvidos em ordem estável (evita deadlock).
  perform id from public.products
  where id in (v_item.product_id, p_product_id)
  order by id
  for update;

  select * into v_new_product
  from public.products
  where id = p_product_id and store_id = v_sale.store_id;
  if not found then
    raise exception 'Produto da venda não encontrado.' using errcode = 'P0001';
  end if;

  v_available := v_new_product.stock
    + case when v_item.product_id = p_product_id then v_item.quantity else 0 end;
  if v_available < p_quantity then
    raise exception 'Estoque insuficiente para concluir a venda.' using errcode = 'P0001';
  end if;

  update public.products
  set stock = stock + v_item.quantity
  where id = v_item.product_id;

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
      total = p_total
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
    select product_id, quantity from public.sale_items where sale_id = p_sale_id
  loop
    update public.products
    set stock = stock + v_item.quantity
    where id = v_item.product_id;
  end loop;

  delete from public.finance_entries where sale_id = p_sale_id;
  delete from public.sale_items where sale_id = p_sale_id;
  delete from public.sales where id = p_sale_id;
end;
$$;

revoke execute on function public.create_store(text) from public, anon;
revoke execute on function public.create_sale(uuid, uuid, integer, numeric, text, uuid) from public, anon;
revoke execute on function public.update_sale(uuid, uuid, integer, numeric, text) from public, anon;
revoke execute on function public.delete_sale(uuid) from public, anon;
grant execute on function public.create_store(text) to authenticated;
grant execute on function public.create_sale(uuid, uuid, integer, numeric, text, uuid) to authenticated;
grant execute on function public.update_sale(uuid, uuid, integer, numeric, text) to authenticated;
grant execute on function public.delete_sale(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Storage das logos: limites e policies sem cast inseguro
-- ---------------------------------------------------------------------
update storage.buckets
set public = false,
    file_size_limit = 1048576,
    allowed_mime_types = array['image/jpeg']
where id = 'store-logos';

drop policy if exists store_logos_select on storage.objects;
create policy store_logos_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'store-logos'
    and case
      when (storage.foldername(name))[2] ~
        '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then public.can_read_store((storage.foldername(name))[2]::uuid)
      else false
    end
  );

drop policy if exists store_logos_insert on storage.objects;
create policy store_logos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'store-logos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and case
      when (storage.foldername(name))[2] ~
        '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then public.can_write_store((storage.foldername(name))[2]::uuid)
      else false
    end
  );

drop policy if exists store_logos_update on storage.objects;
create policy store_logos_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'store-logos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and case
      when (storage.foldername(name))[2] ~
        '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then public.can_write_store((storage.foldername(name))[2]::uuid)
      else false
    end
  )
  with check (
    bucket_id = 'store-logos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and case
      when (storage.foldername(name))[2] ~
        '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then public.can_write_store((storage.foldername(name))[2]::uuid)
      else false
    end
  );

-- Quem pode escrever na loja pode remover a logo antiga, mesmo que
-- ela tenha sido enviada por outro membro.
drop policy if exists store_logos_delete on storage.objects;
create policy store_logos_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'store-logos'
    and case
      when (storage.foldername(name))[2] ~
        '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then public.can_write_store((storage.foldername(name))[2]::uuid)
      else false
    end
  );

-- ---------------------------------------------------------------------
-- 7. Índices de apoio
-- ---------------------------------------------------------------------
create index if not exists store_members_user_id_idx
  on public.store_members (user_id);
create index if not exists sale_items_sale_id_idx
  on public.sale_items (sale_id);
create index if not exists sale_items_product_id_idx
  on public.sale_items (product_id);
create index if not exists sales_store_date_idx
  on public.sales (store_id, date desc);
create index if not exists finance_entries_store_date_idx
  on public.finance_entries (store_id, date desc);

commit;
