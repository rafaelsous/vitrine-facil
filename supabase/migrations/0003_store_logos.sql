alter table public.stores
  add column if not exists logo_path text;

insert into storage.buckets (id, name, public)
values ('store-logos', 'store-logos', false)
on conflict (id) do update set public = false;

drop policy if exists store_logos_select on storage.objects;
create policy store_logos_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'store-logos'
    and public.is_store_member((storage.foldername(name))[2]::uuid)
  );

drop policy if exists store_logos_insert on storage.objects;
create policy store_logos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'store-logos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_store_member((storage.foldername(name))[2]::uuid)
  );

drop policy if exists store_logos_update on storage.objects;
create policy store_logos_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'store-logos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_store_member((storage.foldername(name))[2]::uuid)
  )
  with check (
    bucket_id = 'store-logos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_store_member((storage.foldername(name))[2]::uuid)
  );

drop policy if exists store_logos_delete on storage.objects;
create policy store_logos_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'store-logos'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.is_store_member((storage.foldername(name))[2]::uuid)
  );
