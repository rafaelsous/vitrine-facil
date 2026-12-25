-- Fase 4 (nosso lado): plano da loja + contador mensal de
-- compartilhamentos com foto no WhatsApp. Lojas existentes viram Pro
-- para ninguém perder o que já usa; lojas novas nascem gratuitas.
alter table public.stores add column if not exists plan text not null default 'free';
alter table public.stores add column if not exists whatsapp_photo_share_month text;
alter table public.stores add column if not exists whatsapp_photo_share_count integer not null default 0;
do $$ begin
  if not exists (select 1 from pg_constraint where conname='stores_plan_valid') then
    alter table public.stores add constraint stores_plan_valid check (plan in ('free','pro'));
  end if;
  if not exists (select 1 from pg_constraint where conname='stores_share_count_valid') then
    alter table public.stores add constraint stores_share_count_valid check (whatsapp_photo_share_count >= 0);
  end if;
end $$;
update public.stores set plan='pro' where plan='free';

-- Impede o próprio usuário de se promover a Pro pela API: mudança de
-- plano/contador só por service_role (SQL Editor / futuro webhook Play).
create or replace function public.protect_store_plan()
returns trigger language plpgsql as $$
begin
  if auth.role() = 'authenticated'
     and coalesce(current_setting('vitrine.allow_plan_change', true),'') <> '1' and (
    new.plan is distinct from old.plan or
    new.whatsapp_photo_share_month is distinct from old.whatsapp_photo_share_month or
    new.whatsapp_photo_share_count is distinct from old.whatsapp_photo_share_count
  ) then
    raise exception 'O plano da loja só pode ser alterado pela assinatura.';
  end if;
  return new;
end $$;
drop trigger if exists stores_protect_plan on public.stores;
create trigger stores_protect_plan before update on public.stores
  for each row execute function public.protect_store_plan();

-- Consome 1 compartilhamento com foto (gratuito: 10/mês). Retorna
-- quantos restam; -1 = Pro (sem limite). Mês no fuso de São Paulo.
create or replace function public.consume_whatsapp_photo_share(p_store_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_plan text; v_month text; v_count integer; v_now text;
begin
  if auth.uid() is null or not public.can_write_store(p_store_id) then
    raise exception 'Você não tem permissão para esta loja.';
  end if;
  v_now := to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM');
  select plan, whatsapp_photo_share_month, whatsapp_photo_share_count
    into v_plan, v_month, v_count from public.stores where id=p_store_id for update;
  if not found then raise exception 'Loja não encontrada.'; end if;
  if v_plan='pro' then return -1; end if;
  if v_month is distinct from v_now then v_count := 0; end if;
  if v_count >= 10 then return 0; end if;
  -- security definer roda como dono; o trigger libera pois auth.role()
  -- continua authenticated... então marcamos via variável local:
  perform set_config('vitrine.allow_plan_change','1',true);
  update public.stores set whatsapp_photo_share_month=v_now,
    whatsapp_photo_share_count=v_count+1 where id=p_store_id;
  return 10-(v_count+1);
end $$;
revoke all on function public.consume_whatsapp_photo_share(uuid) from public;
grant execute on function public.consume_whatsapp_photo_share(uuid) to authenticated;
