-- Owner-managed RT report dropdown masters. Additive and isolated to ERP development.
create table if not exists public.rt_report_dropdown_options (
  id uuid primary key default gen_random_uuid(),
  field_key text not null check (field_key ~ '^[a-z][a-z0-9_]{1,59}$'),
  option_value text not null check (length(trim(option_value)) between 1 and 160),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(field_key, option_value)
);
alter table public.rt_report_dropdown_options enable row level security;
create index if not exists rt_report_dropdown_options_active_idx
  on public.rt_report_dropdown_options(field_key, is_active, option_value);
drop trigger if exists rt_report_dropdown_options_set_updated_at on public.rt_report_dropdown_options;
create trigger rt_report_dropdown_options_set_updated_at
before update on public.rt_report_dropdown_options
for each row execute function public.erp_set_updated_at();
