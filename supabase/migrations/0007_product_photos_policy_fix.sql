-- Vitrine Fácil — correção das policies de fotos de produto (migration 0007)
-- Pré-requisito: migration 0006 aplicada.
-- O upload era recusado por RLS ("new row violates row-level security
-- policy"). As policies de insert faziam subconsulta direta em
-- public.products, sujeita ao RLS daquela tabela no contexto do Storage.
-- Agora a verificação inteira (pode escrever na loja + produto pertence
-- à loja) roda numa função security definer, como as demais verificações
-- do projeto (can_write_store, is_store_owner).

begin;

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

commit;
