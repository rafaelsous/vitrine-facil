create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  email text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.store_members (
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'owner',
  primary key (store_id, user_id)
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  category text not null,
  price numeric(12,2) not null default 0,
  cost numeric(12,2) not null default 0,
  stock integer not null default 0,
  low_stock_at integer not null default 3,
  color text,
  size text,
  created_at timestamptz not null default now()
);

create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  total numeric(12,2) not null,
  payment text not null,
  date timestamptz not null default now()
);

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid not null references public.products(id),
  quantity integer not null,
  unit_price numeric(12,2) not null,
  total numeric(12,2) not null
);

create table if not exists public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  user_id uuid not null references public.profiles(id),
  type text not null check (type in ('income', 'expense')),
  description text not null,
  amount numeric(12,2) not null,
  sale_id uuid references public.sales(id) on delete set null,
  date timestamptz not null default now()
);

create or replace function public.is_store_member(target_store uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.store_members where store_id = target_store and user_id = auth.uid());
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)), new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.stores enable row level security;
alter table public.store_members enable row level security;
alter table public.products enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.finance_entries enable row level security;

create policy profiles_self on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());
create policy stores_member on public.stores for all using (public.is_store_member(id) or owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy members_self on public.store_members for all using (user_id = auth.uid() or public.is_store_member(store_id)) with check (user_id = auth.uid() or public.is_store_member(store_id));
create policy products_member on public.products for all using (public.is_store_member(store_id)) with check (public.is_store_member(store_id));
create policy sales_member on public.sales for all using (public.is_store_member(store_id)) with check (public.is_store_member(store_id));
create policy entries_member on public.finance_entries for all using (public.is_store_member(store_id)) with check (public.is_store_member(store_id));
create policy sale_items_member on public.sale_items for all using (exists (select 1 from public.sales s where s.id = sale_id and public.is_store_member(s.store_id))) with check (exists (select 1 from public.sales s where s.id = sale_id and public.is_store_member(s.store_id)));

create index if not exists products_store_id_idx on public.products(store_id);
create index if not exists sales_store_id_idx on public.sales(store_id);
create index if not exists finance_entries_store_id_idx on public.finance_entries(store_id);
