-- Vitrine Fácil — catálogo público por link (migration 0011, Fase 2)
-- Pré-requisitos: migrations 0001 a 0010 aplicadas.
-- Desenho: desenho-catalogo-link.md §5.
--
-- O que esta migration faz:
--  1. Colunas de configuração do catálogo em stores (slug, ligado/
--     desligado, WhatsApp público e modo de exibição de estoque) e
--     visibilidade por produto em products.
--  2. Bucket PÚBLICO catalog-photos, só com cópias do que é público:
--     {store_id}/logo.jpg e {store_id}/{product_id}/{arquivo}.jpg
--     (mesmo storage_path da foto privada em product-photos). Os
--     buckets privados atuais (store-logos, product-photos) não mudam.
--  3. Função pública get_public_catalog(p_slug), única porta de
--     leitura anônima: nenhuma policy anon é criada nas tabelas nem
--     em storage.objects (sem listagem anônima do bucket; a URL
--     pública de um arquivo conhecido é servida pelo bucket público).
--
-- Compatibilidade: todas as colunas novas têm padrão seguro
-- (catálogo desligado, sem slug, sem WhatsApp público). O app atual
-- ignora as colunas novas e nada quebra; esta migration pode ser
-- aplicada antes do app novo, sem janela apertada. Nenhuma loja
-- fica pública só por aplicar a migration: ligar o catálogo, copiar
-- logo/fotos para catalog-photos e apagar as cópias ao desligar ou
-- ocultar produto é responsabilidade do app na sincronização.
-- Atenção: desligar catalog_enabled faz a função retornar NULL na
-- hora, mas a URL pública de uma cópia já enviada continua abrindo
-- até o app apagar o arquivo — por isso a sincronização apaga as
-- cópias ao desligar/ocultar, e esta migration não cria cópia
-- nenhuma de produtos/logos já existentes.

begin;

-- ---------------------------------------------------------------------
-- 1. Colunas de configuração
-- ---------------------------------------------------------------------
-- slug: apelido público da loja no link do catálogo. Único no banco
-- (a colisão vira erro de unicidade e o app avisa sem revelar de
-- quem é o apelido). NULL = loja ainda não escolheu apelido.
alter table public.stores
  add column if not exists slug text unique;
-- catalog_enabled: desligado por padrão — nada fica público sem a
-- lojista ligar explicitamente no app.
alter table public.stores
  add column if not exists catalog_enabled boolean not null default false;
-- catalog_whatsapp: telefone PÚBLICO, separado de qualquer telefone
-- de cadastro/cliente, vazio por padrão. Quem tem o link vê o
-- número; o app avisa isso antes de salvar. Só dígitos (DDI+DDD+
-- número), no formato que o wa.me espera.
alter table public.stores
  add column if not exists catalog_whatsapp text;
-- catalog_stock_display: 'none' não mostra quantidade nem selo,
-- 'low' (padrão) só sinaliza "últimas peças", 'exact' mostra a
-- quantidade real. O padrão não expõe o estoque inteiro.
alter table public.stores
  add column if not exists catalog_stock_display text not null default 'low';

-- visible_in_catalog: ligado por padrão; a lojista desliga o que
-- não quer mostrar (encomenda, consignação). Só tem efeito com o
-- catálogo da loja ligado.
alter table public.products
  add column if not exists visible_in_catalog boolean not null default true;

-- Constraints de domínio. As colunas nascem com valores que já
-- satisfazem todas as regras (NULL/false/'low'/true), então podem
-- ser validadas de imediato, sem NOT VALID.
do $$
declare
  c record;
begin
  for c in
    select * from (values
      ('stores', 'stores_slug_format',
       'slug is null or (char_length(slug) between 3 and 30 and slug ~ ''^[a-z0-9]+(-[a-z0-9]+)*$'')'),
      ('stores', 'stores_catalog_stock_display_valid',
       'catalog_stock_display in (''none'', ''low'', ''exact'')'),
      ('stores', 'stores_catalog_whatsapp_format',
       'catalog_whatsapp is null or catalog_whatsapp ~ ''^[0-9]{10,15}$'''),
      ('stores', 'stores_catalog_enabled_requires_slug',
       'not catalog_enabled or slug is not null')
    ) as t(table_name, constraint_name, check_expr)
  loop
    if not exists (
      select 1 from pg_constraint
      where conname = c.constraint_name
        and conrelid = ('public.' || c.table_name)::regclass
    ) then
      execute format(
        'alter table public.%I add constraint %I check (%s)',
        c.table_name, c.constraint_name, c.check_expr
      );
    end if;
  end loop;
end $$;

comment on column public.stores.slug is
  'Apelido público único da loja no link do catálogo (minúsculas, números e hífen, 3-30 caracteres). NULL = sem apelido.';
comment on column public.stores.catalog_enabled is
  'Catálogo público ligado. Desligado por padrão; exige slug (constraint stores_catalog_enabled_requires_slug).';
comment on column public.stores.catalog_whatsapp is
  'Telefone público do WhatsApp do catálogo, só dígitos (10-15). Visível para qualquer pessoa com o link.';
comment on column public.stores.catalog_stock_display is
  'Estoque no catálogo: none (nada), low (só selo de últimas peças, padrão) ou exact (quantidade real).';
comment on column public.products.visible_in_catalog is
  'Produto aparece no catálogo público da loja (quando ligado). Ligado por padrão.';

-- ---------------------------------------------------------------------
-- 2. Bucket público catalog-photos
-- ---------------------------------------------------------------------
-- Público por definição: tudo que estiver aqui abre por URL pública
-- sem login. Por isso só entram cópias do que a lojista ligou para
-- mostrar, e os originais seguem nos buckets privados. Mesmo
-- limite das fotos de produto (JPEG, até 2 MB; o app já comprime).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalog-photos', 'catalog-photos', true, 2097152, array['image/jpeg'])
on conflict (id) do update
set public = true,
    file_size_limit = 2097152,
    allowed_mime_types = array['image/jpeg'];

-- Policies de storage.objects, no mesmo padrão da 0006: a primeira
-- pasta do caminho é o store_id, com cast seguro via regex (caminho
-- fora do formato é recusado sem erro de cast). Escrita (insert/
-- update/delete) só de quem pode escrever na loja
-- (can_write_store: owner/member, viewer não escreve).
--
-- SEM policy select para anon: a leitura pública acontece pela URL
-- pública do bucket, que não passa por RLS; policy anon aqui só
-- serviria para LISTAR os arquivos de todas as lojas, o que não
-- queremos.
--
-- A policy select para authenticated (membros da loja, via
-- can_read_store) existe para a sincronização do app: o upsert do
-- Storage precisa enxergar o objeto existente para substituir, e a
-- limpeza de cópias órfãs precisa listar a pasta da própria loja.
-- Ela não expõe nada além do que já é público por URL, e só da
-- loja da qual a pessoa é membro.
drop policy if exists catalog_photos_storage_select on storage.objects;
create policy catalog_photos_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'catalog-photos'
    and case
      when (storage.foldername(name))[1] ~
        '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then public.can_read_store((storage.foldername(name))[1]::uuid)
      else false
    end
  );

drop policy if exists catalog_photos_storage_insert on storage.objects;
create policy catalog_photos_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'catalog-photos'
    and case
      when (storage.foldername(name))[1] ~
        '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then public.can_write_store((storage.foldername(name))[1]::uuid)
      else false
    end
  );

drop policy if exists catalog_photos_storage_update on storage.objects;
create policy catalog_photos_storage_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'catalog-photos'
    and case
      when (storage.foldername(name))[1] ~
        '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then public.can_write_store((storage.foldername(name))[1]::uuid)
      else false
    end
  )
  with check (
    bucket_id = 'catalog-photos'
    and case
      when (storage.foldername(name))[1] ~
        '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then public.can_write_store((storage.foldername(name))[1]::uuid)
      else false
    end
  );

drop policy if exists catalog_photos_storage_delete on storage.objects;
create policy catalog_photos_storage_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'catalog-photos'
    and case
      when (storage.foldername(name))[1] ~
        '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then public.can_write_store((storage.foldername(name))[1]::uuid)
      else false
    end
  );

-- ---------------------------------------------------------------------
-- 3. Função pública do catálogo
-- ---------------------------------------------------------------------
-- Única porta de leitura anônima. security definer porque as
-- tabelas não têm (e não ganham) policy anon: a função roda como
-- dona, mas devolve SOMENTE os campos do contrato público abaixo —
-- nunca cost, low_stock_at, owner, clientes, vendas ou financeiro.
-- search_path fixo em public, como as demais funções do projeto;
-- storage.objects vai qualificado porque fica fora do search_path.
--
-- Retorna NULL tanto para slug inexistente quanto para catálogo
-- desligado: a página mostra a mesma mensagem neutra nos dois
-- casos, sem revelar se a loja existe.
--
-- Contrato do JSON (a página pública e o app dependem dele):
-- {"store":{"name":text,"slug":text,"whatsapp":text|null,
--           "stockDisplay":"none|low|exact","logoPath":text|null},
--  "products":[{"id":uuid,"name":text,"category":text,
--               "price":numeric,"color":text|null,"photos":[paths],
--               "variants":[{"label":text,"stock":int|null}],
--               "stock":int|null,"lowStock":bool}]}
--
-- Regras:
-- - só produtos visible_in_catalog com estoque total > 0 (esgotado
--   some do catálogo; products.stock é o total, soma das variações,
--   mantido desde a 0005);
-- - variações só com estoque > 0, ordenadas por created_at;
-- - photos só inclui a foto cuja CÓPIA pública já existe em
--   catalog-photos com o mesmo storage_path (foto ainda não
--   sincronizada não vira link quebrado na página), ordenadas por
--   position; logoPath segue a mesma ideia com {store_id}/logo.jpg;
-- - estoque conforme catalog_stock_display: 'none' esconde tudo
--   (stock/variants[].stock NULL, lowStock false), 'low' esconde as
--   quantidades mas sinaliza lowStock quando o total está no
--   limite de estoque baixo do produto, 'exact' mostra as
--   quantidades reais e o mesmo lowStock. O limite (low_stock_at)
--   em si nunca sai daqui;
-- - produtos ordenados por created_at.
create or replace function public.get_public_catalog(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'store', jsonb_build_object(
      'name', s.name,
      'slug', s.slug,
      'whatsapp', s.catalog_whatsapp,
      'stockDisplay', s.catalog_stock_display,
      'logoPath', case
        when exists (
          select 1 from storage.objects o
          where o.bucket_id = 'catalog-photos'
            and o.name = s.id::text || '/logo.jpg'
        )
        then s.id::text || '/logo.jpg'
        else null
      end
    ),
    'products', coalesce((
      select jsonb_agg(product_json order by product_created_at, product_id)
      from (
        select
          p.created_at as product_created_at,
          p.id as product_id,
          jsonb_build_object(
            'id', p.id,
            'name', p.name,
            'category', p.category,
            'price', p.price,
            'color', p.color,
            'photos', coalesce((
              select jsonb_agg(pp.storage_path order by pp.position, pp.created_at, pp.id)
              from public.product_photos pp
              join storage.objects o
                on o.bucket_id = 'catalog-photos'
               and o.name = pp.storage_path
              where pp.product_id = p.id
                and pp.store_id = s.id
            ), '[]'::jsonb),
            'variants', coalesce((
              select jsonb_agg(
                jsonb_build_object(
                  'label', v.label,
                  'stock', case
                    when s.catalog_stock_display = 'exact' then v.stock
                    else null
                  end
                )
                order by v.created_at, v.id
              )
              from public.product_variants v
              where v.product_id = p.id
                and v.store_id = s.id
                and v.stock > 0
            ), '[]'::jsonb),
            'stock', case
              when s.catalog_stock_display = 'exact' then p.stock
              else null
            end,
            'lowStock', case
              when s.catalog_stock_display = 'none' then false
              else coalesce(p.stock <= p.low_stock_at, false)
            end
          ) as product_json
        from public.products p
        where p.store_id = s.id
          and p.visible_in_catalog
          and p.stock > 0
      ) visible_products
    ), '[]'::jsonb)
  )
  from public.stores s
  where s.slug = p_slug
    and s.catalog_enabled;
$$;

comment on function public.get_public_catalog(text) is
  'Catálogo público da loja pelo slug, só com campos públicos. NULL se o slug não existe ou o catálogo está desligado (não revela se a loja existe).';

-- Sem o execute padrão para PUBLIC: só anon (página pública, com a
-- chave publicável) e authenticated chamam. Nenhuma outra função
-- auxiliar foi criada nesta migration.
revoke all on function public.get_public_catalog(text) from public;
grant execute on function public.get_public_catalog(text) to anon, authenticated;

commit;
