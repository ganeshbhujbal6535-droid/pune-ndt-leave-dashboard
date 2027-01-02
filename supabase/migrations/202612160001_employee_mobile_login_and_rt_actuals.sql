-- Employee mobile/password access and employee-entered RT actual quantities.
-- Apply only to the Development Supabase project after reviewing the migration.
alter table public.employees
  add column if not exists auth_user_id uuid unique references auth.users(id) on delete set null;

create table if not exists public.rt_job_actuals (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.rt_jobs(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete restrict,
  actual_date date not null default current_date,
  actual_quantity integer not null check (actual_quantity >= 0),
  remarks text,
  status text not null default 'Pending' check (status in ('Pending','Approved')),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(job_id, employee_id, actual_date)
);

create index if not exists rt_job_actuals_job_idx on public.rt_job_actuals(job_id, actual_date);
create index if not exists rt_job_actuals_employee_idx on public.rt_job_actuals(employee_id, actual_date);

alter table public.rt_job_actuals enable row level security;
revoke all on public.rt_job_actuals from anon, authenticated;
grant select, insert, update on public.rt_job_actuals to service_role;

-- Employee account mapping is only written by the owner-authenticated edge function.
