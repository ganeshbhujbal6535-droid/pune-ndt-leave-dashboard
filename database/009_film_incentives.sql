-- Pune NDT Services ERP: effective-dated film incentive policy and daily register
-- Additive only. Apply after migrations 003-008 and a verified backup.
create table if not exists public.pns_incentive_rates (
 id uuid primary key default gen_random_uuid(),
 effective_from date not null unique,
 team_free_films integer not null default 60 check(team_free_films>=0),
 team_rate_per_film numeric(10,2) not null default 7 check(team_rate_per_film>=0),
 single_rate_per_film numeric(10,2) not null default 10 check(single_rate_per_film>=0),
 created_by uuid,
 created_at timestamptz not null default now()
);
create table if not exists public.pns_incentive_entries (
 id uuid primary key default gen_random_uuid(),
 exposure_date date not null,
 rt_job_id uuid references public.rt_jobs(id) on delete restrict,
 operation_mode text not null check(operation_mode in ('Team','Single')),
 film_count integer not null check(film_count>=0),
 employee_ids text[] not null check(cardinality(employee_ids) between 1 and 2),
 free_threshold integer not null,
 rate_per_film numeric(10,2) not null,
 amount_per_employee numeric(14,2) not null,
 total_incentive numeric(14,2) not null,
 calculation_snapshot jsonb not null,
 remarks text,
 created_by uuid,
 created_at timestamptz not null default now(),
 check((operation_mode='Team' and cardinality(employee_ids)=2) or (operation_mode='Single' and cardinality(employee_ids)=1))
);
create index if not exists pns_incentive_entries_date_idx on public.pns_incentive_entries(exposure_date desc);
create index if not exists pns_incentive_entries_job_idx on public.pns_incentive_entries(rt_job_id);
create unique index if not exists pns_incentive_entries_unique_idx on public.pns_incentive_entries(exposure_date,coalesce(rt_job_id,'00000000-0000-0000-0000-000000000000'::uuid),operation_mode,employee_ids);
create table if not exists public.pns_incentive_audit_log (
 id uuid primary key default gen_random_uuid(),
 entry_id uuid references public.pns_incentive_entries(id) on delete restrict,
 action text not null,
 new_values jsonb,
 changed_by uuid,
 changed_at timestamptz not null default now()
);
alter table public.pns_incentive_rates enable row level security;
alter table public.pns_incentive_entries enable row level security;
alter table public.pns_incentive_audit_log enable row level security;
-- No anon/authenticated policies. All access through owner-verified Edge Function.

-- Initial policy reflects the Owner's current incentive rule; future changes use a new effective date.
insert into public.pns_incentive_rates(effective_from,team_free_films,team_rate_per_film,single_rate_per_film)
values('2026-01-01',60,7,10) on conflict(effective_from) do nothing;
