-- Payroll foundation. Apply only after database/003_employee_master.sql and verified backup.
create table if not exists public.payroll_runs (
  id uuid primary key default gen_random_uuid(),
  payroll_year integer not null check (payroll_year between 2000 and 2100),
  payroll_month integer not null check (payroll_month between 1 and 12),
  period_start date not null,
  period_end date not null,
  status text not null default 'draft' check (status in ('draft','approved','locked')),
  created_by uuid,
  approved_by uuid,
  approved_at timestamptz,
  locked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (payroll_year,payroll_month),
  check (period_end >= period_start)
);

create table if not exists public.payroll_items (
  id uuid primary key default gen_random_uuid(),
  payroll_run_id uuid not null references public.payroll_runs(id) on delete restrict,
  employee_id text not null references public.employees(employee_id) on delete restrict,
  employee_name_snapshot text not null,
  designation_snapshot text,
  salary_snapshot numeric(12,2) not null default 0 check (salary_snapshot >= 0),
  allowances numeric(12,2) not null default 0 check (allowances >= 0),
  incentive numeric(12,2) not null default 0 check (incentive >= 0),
  extra_payment numeric(12,2) not null default 0 check (extra_payment >= 0),
  reimbursement numeric(12,2) not null default 0 check (reimbursement >= 0),
  advance_recovery numeric(12,2) not null default 0 check (advance_recovery >= 0),
  other_deduction numeric(12,2) not null default 0 check (other_deduction >= 0),
  pt_deduction numeric(12,2) not null default 0 check (pt_deduction >= 0),
  gross_pay numeric(12,2) not null default 0,
  total_deductions numeric(12,2) not null default 0,
  net_pay numeric(12,2) not null default 0,
  remarks text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (payroll_run_id,employee_id),
  check (gross_pay >= 0 and total_deductions >= 0 and net_pay >= 0)
);

create table if not exists public.payroll_audit_log (
  id uuid primary key default gen_random_uuid(),
  payroll_run_id uuid not null references public.payroll_runs(id) on delete restrict,
  payroll_item_id uuid references public.payroll_items(id) on delete restrict,
  action text not null check (action in ('draft_created','item_updated','run_approved','run_locked')),
  old_values jsonb,
  new_values jsonb,
  changed_by uuid,
  changed_at timestamptz not null default now()
);

alter table public.payroll_runs enable row level security;
alter table public.payroll_items enable row level security;
alter table public.payroll_audit_log enable row level security;
-- Intentionally no anon/authenticated policies. Owner-verified Edge Function uses service role.
