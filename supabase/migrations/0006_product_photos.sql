-- Vitrine Fácil — fotos de produto (migration 0006)
-- Pré-requisitos: migrations 0001 a 0005 aplicadas.
-- Cria a tabela product_photos e o bucket privado product-photos.
-- Caminho no Storage: {store_id}/{product_id}/{arquivo}.jpg
-- A primeira foto (menor position) é a foto principal/capa do produto.

begin;

create table if not exists public.product_photos (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  storage_path text not null unique,
  position integer not null default 0 check (position >= 0),
  created_at timestamptz not null default now()
);

create index if not exists product_photos_product_idx
  on public.product_photos (product_id, position, created_at);
create index if not exists product_photos_store_idx
  on public.product_photos (store_id);

alter table public.product_photos enable row level security;

drop policy if exists product_photos_select on public.product_photos;
create policy product_photos_select on public.product_photos
  for select to authenticated
  using (public.can_read_store(store_id));

-- Verificação completa numa função security definer: subconsulta direta
-- em public.products dentro da policy é recusada pelo RLS no contexto
-- do Storage (ver migration 0007).
create or replace function public.can_write_product_photo(
  target_store uuid,
  target_product uuid
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.can_write_store(target_store)
    and exists (
      select 1 from public.products p
      where p.id = target_product and p.store_id = target_store
    );
$$;

revoke all on function public.can_write_product_photo(uuid, uuid) from public, anon;
grant execute on function public.can_write_product_photo(uuid, uuid) to authenticated;

drop policy if exists product_photos_insert on public.product_photos;
create policy product_photos_insert on public.product_photos
  for insert to authenticated
  with check (public.can_write_product_photo(store_id, product_id));

drop policy if exists product_photos_delete on public.product_photos;
create policy product_photos_delete on public.product_photos
  for delete to authenticated
  using (public.can_write_store(store_id));

-- No máximo 5 fotos por produto, mesmo via API direta.
create or replace function public.enforce_product_photo_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.product_photos where product_id = new.product_id) >= 5 then
    raise exception 'Cada produto pode ter no máximo 5 fotos.';
  end if;
  return new;
end;
$$;

drop trigger if exists product_photos_limit on public.product_photos;
create trigger product_photos_limit
  before insert on public.product_photos
  for each row execute function public.enforce_product_photo_limit();

-- Bucket privado: só JPEG (o app comprime/converte antes de enviar), até 2 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-photos', 'product-photos', false, 2097152, array['image/jpeg'])
on conflict (id) do update
set public = false,
    file_size_limit = 2097152,
    allowed_mime_types = array['image/jpeg'];

drop policy if exists product_photos_storage_select on storage.objects;
create policy product_photos_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'product-photos'
    and case
      when (storage.foldername(name))[1] ~
        '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then public.can_read_store((storage.foldername(name))[1]::uuid)
      else false
    end
  );

drop policy if exists product_photos_storage_insert on storage.objects;
create policy product_photos_storage_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'product-photos'
    and case
      when (storage.foldername(name))[1] ~
        '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
       and (storage.foldername(name))[2] ~
        '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then public.can_write_product_photo(
        (storage.foldername(name))[1]::uuid,
        (storage.foldername(name))[2]::uuid
      )
      else false
    end
  );

drop policy if exists product_photos_storage_delete on storage.objects;
create policy product_photos_storage_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'product-photos'
    and case
      when (storage.foldername(name))[1] ~
        '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      then public.can_write_store((storage.foldername(name))[1]::uuid)
      else false
    end
  );

commit;
