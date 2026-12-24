-- Vitrine Fácil — local-first transparente (migration 0014)
-- Pré-requisitos: migrations 0001 a 0013 aplicadas.
-- JANELA: pode aplicar antes ou depois do app novo. App antigo chama
-- save_product sem os parâmetros novos (têm default) e segue igual;
-- app novo sem esta migration cai para a assinatura antiga ao criar
-- produto — nesse caso o ID local é trocado pelo do servidor no
-- refresh, e uma venda feita antes da sincronização do produto pode
-- virar conflito visível nomeando esta migration. Com ela aplicada,
-- produto e variações nascem com o ID gerado no aparelho: salvar
-- local primeiro, vender em seguida e reenviar depois de timeout são
-- todos idempotentes, sem trocar ID no meio do caminho.
--
-- O que muda em save_product:
-- - p_new_product_id (opcional): ID do produto novo gerado no
--   aparelho. Se já existir produto com esse ID nesta loja, é
--   reenvio: atualiza em vez de duplicar.
-- - p_variants aceita "id" por variação (gerado no aparelho);
--   variação existente pelo rótulo mantém o ID que já tinha.

begin;

drop function if exists public.save_product(uuid, uuid, text, text, numeric, numeric, integer, integer, text, jsonb);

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
  p_variants jsonb default '[]'::jsonb,
  p_new_product_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := auth.uid();
  v_product_id uuid;
  v_variant jsonb;
  v_variant_id uuid;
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
    -- Produto novo com ID do aparelho (local-first): insert com o ID
    -- informado; reenvio colide na PK e vira atualização dos campos,
    -- nunca um segundo produto. ID de outra loja não é tocado: o
    -- conflito só atualiza se a linha for desta loja.
    insert into public.products (
      id, store_id, name, category, price, cost, stock, low_stock_at, color, size
    )
    values (
      coalesce(p_new_product_id, gen_random_uuid()),
      p_store_id, trim(p_name), trim(p_category), p_price, coalesce(p_cost, 0),
      0, coalesce(p_low_stock_at, 3), nullif(trim(coalesce(p_color, '')), ''), null
    )
    on conflict (id) do update
      set name = excluded.name,
          category = excluded.category,
          price = excluded.price,
          cost = excluded.cost,
          low_stock_at = excluded.low_stock_at,
          color = excluded.color,
          size = null
      where public.products.store_id = p_store_id
    returning id into v_product_id;
    if v_product_id is null then
      raise exception 'Produto não encontrado nesta loja.' using errcode = 'P0001';
    end if;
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
    -- ID da variação gerado no aparelho, quando informado e válido.
    begin
      v_variant_id := nullif(trim(coalesce(v_variant ->> 'id', '')), '')::uuid;
    exception when invalid_text_representation then
      v_variant_id := null;
    end;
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

    insert into public.product_variants (id, store_id, product_id, label, stock)
    values (coalesce(v_variant_id, gen_random_uuid()), p_store_id, v_product_id, v_label, v_variant_stock)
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

revoke execute on function public.save_product(uuid, uuid, text, text, numeric, numeric, integer, integer, text, jsonb, uuid) from public, anon;
grant execute on function public.save_product(uuid, uuid, text, text, numeric, numeric, integer, integer, text, jsonb, uuid) to authenticated;

commit;
