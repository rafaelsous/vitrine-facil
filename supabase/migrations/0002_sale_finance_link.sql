alter table public.finance_entries
  add column if not exists sale_id uuid references public.sales(id) on delete set null;

create index if not exists finance_entries_sale_id_idx on public.finance_entries(sale_id);
