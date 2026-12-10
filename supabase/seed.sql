-- Execute este arquivo depois de criar pelo menos um usuário no aplicativo.
-- O seed utiliza o primeiro usuário existente em auth.users.
do $$
declare
  v_user_id uuid;
  v_store_id uuid;
  v_product_id uuid;
  v_sale_id uuid;
  v_unit_price numeric;
  v_quantity integer;
  v_index integer;
begin
  select id into v_user_id from auth.users order by created_at limit 1;

  if v_user_id is null then
    raise exception 'Nenhum usuário encontrado. Cadastre um usuário no app antes de executar o seed.';
  end if;

  insert into public.profiles (id, name, email)
  select id, coalesce(raw_user_meta_data->>'name', split_part(email, '@', 1)), email
  from auth.users
  where id = v_user_id
  on conflict (id) do nothing;

  select id into v_store_id from public.stores where owner_id = v_user_id order by created_at limit 1;

  if v_store_id is null then
    insert into public.stores (owner_id, name) values (v_user_id, 'Vitrine da Maria') returning id into v_store_id;
    insert into public.store_members (store_id, user_id, role) values (v_store_id, v_user_id, 'owner');
  end if;

  if exists (select 1 from public.products where store_id = v_store_id) then
    raise notice 'A loja já possui produtos. Nenhum dado duplicado foi criado.';
    return;
  end if;

  insert into public.products (store_id, name, category, price, cost, stock, low_stock_at, color, size) values
    (v_store_id, 'Vestido midi floral', 'Roupas', 129.90, 64.90, 3, 4, 'Azul', 'M'),
    (v_store_id, 'Vestido tubinho preto', 'Roupas', 119.90, 58.00, 7, 3, 'Preto', 'G'),
    (v_store_id, 'Blusa canelada', 'Roupas', 69.90, 31.00, 12, 4, 'Rosa', 'M'),
    (v_store_id, 'Calça wide leg', 'Roupas', 149.90, 78.00, 5, 3, 'Jeans', '42'),
    (v_store_id, 'Tênis casual branco', 'Calçados', 179.90, 92.00, 8, 3, 'Branco', '37'),
    (v_store_id, 'Sandália rasteira', 'Calçados', 79.90, 35.00, 6, 3, 'Caramelo', '36'),
    (v_store_id, 'Bolsa tiracolo', 'Bolsas', 89.90, 38.00, 2, 3, 'Caramelo', null),
    (v_store_id, 'Bolsa tote grande', 'Bolsas', 159.90, 78.00, 10, 3, 'Preto', null),
    (v_store_id, 'Cinto fivela dourada', 'Acessórios', 49.90, 20.00, 8, 3, 'Marrom', 'M'),
    (v_store_id, 'Brinco argola', 'Acessórios', 29.90, 9.00, 21, 5, 'Dourado', null),
    (v_store_id, 'Necessaire', 'Variedades', 44.90, 19.00, 8, 3, 'Rosa', null),
    (v_store_id, 'Garrafa térmica', 'Variedades', 79.90, 38.00, 5, 2, 'Lilás', null);

  insert into public.finance_entries (store_id, user_id, type, description, amount, date) values
    (v_store_id, v_user_id, 'expense', 'Compra de mercadorias', 480.00, now() - interval '8 days'),
    (v_store_id, v_user_id, 'expense', 'Embalagens', 65.00, now() - interval '6 days'),
    (v_store_id, v_user_id, 'expense', 'Taxa da maquininha', 32.00, now() - interval '3 days');

  for v_index in 1..8 loop
    select id, price into v_product_id, v_unit_price
    from public.products
    where store_id = v_store_id
    order by created_at
    limit 1 offset ((v_index - 1) % 12);

    v_quantity := (v_index % 3) + 1;
    insert into public.sales (store_id, user_id, total, payment, date)
    values (v_store_id, v_user_id, v_unit_price * v_quantity, case when v_index % 2 = 0 then 'Cartão' else 'Pix' end, now() - make_interval(days => v_index))
    returning id into v_sale_id;

    insert into public.sale_items (sale_id, product_id, quantity, unit_price, total)
    values (v_sale_id, v_product_id, v_quantity, v_unit_price, v_unit_price * v_quantity);

    insert into public.finance_entries (store_id, user_id, type, description, amount, date, sale_id)
    values (v_store_id, v_user_id, 'income', 'Venda #' || lpad(v_index::text, 3, '0'), v_unit_price * v_quantity, now() - make_interval(days => v_index), v_sale_id);
  end loop;
end $$;
