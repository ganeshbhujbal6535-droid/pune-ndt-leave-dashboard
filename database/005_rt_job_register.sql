-- Pune NDT Services ERP: additive RT Job Register and Film Tracking
-- Apply only after a verified, restorable database backup.
create sequence if not exists public.pns_rt_job_seq start 1;

create or replace function public.next_pns_rt_job_no()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare n bigint;
begin
  n := nextval('public.pns_rt_job_seq');
  return 'PNS-RT-' || to_char(current_date,'YYYY') || '-' || lpad(n::text,5,'0');
end;
$$;
revoke all on function public.next_pns_rt_job_no() from public, anon, authenticated;
grant execute on function public.next_pns_rt_job_no() to service_role;

create table if not exists public.rt_jobs (
  id uuid primary key default gen_random_uuid(),
  job_no text not null unique,
  customer_name text not null,
  customer_contact text,
  po_number text,
  po_date date,
  site_name text not null,
  site_address text,
  drawing_number text,
  code_standard text,
  job_description text,
  priority text not null default 'Normal' check (priority in ('Low','Normal','High','Urgent')),
  status text not null default 'Open' check (status in ('Open','Scheduled','In Progress','On Hold','Completed','Cancelled')),
  planned_date date,
  assigned_team text,
  operator_count integer not null default 1 check (operator_count between 1 and 20),
  supervisor text,
  shift_code text check (shift_code is null or shift_code in ('Day','Night','Rotational')),
  vehicle_number text,
  remarks text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists rt_jobs_status_date_idx on public.rt_jobs(status, planned_date desc);
create index if not exists rt_jobs_customer_idx on public.rt_jobs(customer_name);

create table if not exists public.rt_film_entries (
  id uuid primary key default gen_random_uuid(),
  rt_job_id uuid not null references public.rt_jobs(id) on delete restrict,
  exposure_date date not null default current_date,
  film_type text,
  film_size text,
  film_qty integer not null default 0 check (film_qty >= 0),
  exposure_type text,
  report_number text,
  reshoot_qty integer not null default 0 check (reshoot_qty >= 0 and reshoot_qty <= film_qty),
  reshoot_reason text,
  remarks text,
  entered_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists rt_film_entries_job_date_idx on public.rt_film_entries(rt_job_id, exposure_date desc);

create table if not exists public.rt_job_audit_log (
  id uuid primary key default gen_random_uuid(),
  rt_job_id uuid references public.rt_jobs(id) on delete set null,
  film_entry_id uuid references public.rt_film_entries(id) on delete set null,
  action text not null,
  old_values jsonb,
  new_values jsonb,
  changed_by uuid,
  changed_at timestamptz not null default now()
);

alter table public.rt_jobs enable row level security;
alter table public.rt_film_entries enable row level security;
alter table public.rt_job_audit_log enable row level security;
-- No anon/authenticated policies: access is through owner-verified Edge Function only.
