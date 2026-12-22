-- Pune NDT Services ERP: additive foundation only.
-- Run only after verified backup and review. Does not alter/drop existing tables.
create extension if not exists pgcrypto;

create table if not exists public.erp_audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid,
  action text not null,
  entity_type text not null,
  entity_id text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.erp_settings (
  setting_key text primary key,
  setting_value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.attendance_shifts (
  id uuid primary key default gen_random_uuid(),
  shift_code text unique not null,
  shift_name text not null,
  start_time time not null,
  end_time time not null,
  crosses_midnight boolean not null default false,
  is_active boolean not null default true
);

insert into public.attendance_shifts(shift_code,shift_name,start_time,end_time,crosses_midnight)
values ('DAY','Day Shift','09:00','21:00',false),
       ('NIGHT','Night Shift','21:00','09:00',true)
on conflict (shift_code) do nothing;

create table if not exists public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  employee_id text not null references public.employees(employee_id),
  work_date date not null,
  shift_code text not null references public.attendance_shifts(shift_code),
  in_at timestamptz,
  in_lat numeric(10,7),
  in_lng numeric(10,7),
  in_distance_m integer,
  out_at timestamptz,
  out_lat numeric(10,7),
  out_lng numeric(10,7),
  out_distance_m integer,
  total_expo_team integer check (total_expo_team is null or total_expo_team >= 0),
  total_expo_personal integer check (total_expo_personal is null or total_expo_personal >= 0),
  status text not null default 'present' check (status in ('present','late','absent','weekly_off','missing_in','missing_out','corrected')),
  source text not null default 'whatsapp',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(employee_id,work_date,shift_code)
);

create table if not exists public.attendance_corrections (
  id uuid primary key default gen_random_uuid(),
  attendance_id uuid not null references public.attendance_records(id),
  corrected_by uuid not null,
  reason text not null,
  old_data jsonb not null,
  new_data jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.incentive_rules (
  id uuid primary key default gen_random_uuid(),
  rule_name text not null,
  effective_from date not null,
  effective_to date,
  team_threshold integer not null default 60 check (team_threshold >= 0),
  team_rate_per_film numeric(10,2) not null default 7 check (team_rate_per_film >= 0),
  solo_rate_per_film numeric(10,2) not null default 10 check (solo_rate_per_film >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);

create table if not exists public.rt_jobs (
  id uuid primary key default gen_random_uuid(),
  job_no text unique not null,
  customer_name text not null,
  po_number text,
  site_name text,
  drawing_no text,
  code_standard text,
  job_date date not null default current_date,
  priority text not null default 'normal' check(priority in ('low','normal','high','urgent')),
  status text not null default 'open' check(status in ('open','in_progress','completed','on_hold','cancelled')),
  shift_code text references public.attendance_shifts(shift_code),
  supervisor_employee_id text references public.employees(employee_id),
  operator_count integer not null default 1 check(operator_count > 0),
  total_films integer not null default 0 check(total_films >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.job_team_members (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.rt_jobs(id) on delete cascade,
  employee_id text not null references public.employees(employee_id),
  unique(job_id,employee_id)
);

create table if not exists public.incentive_entries (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.rt_jobs(id),
  employee_id text not null references public.employees(employee_id),
  work_date date not null,
  operator_count integer not null check(operator_count > 0),
  team_films integer not null default 0 check(team_films >= 0),
  personal_films integer not null default 0 check(personal_films >= 0),
  applied_rule_id uuid references public.incentive_rules(id),
  incentive_amount numeric(12,2) not null default 0 check(incentive_amount >= 0),
  created_at timestamptz not null default now(),
  unique(job_id,employee_id,work_date)
);

create table if not exists public.payroll_periods (
  id uuid primary key default gen_random_uuid(),
  period_start date not null,
  period_end date not null,
  status text not null default 'draft' check(status in ('draft','review','approved','locked','paid')),
  approved_by uuid,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique(period_start,period_end),
  check(period_end >= period_start)
);

create table if not exists public.payroll_items (
  id uuid primary key default gen_random_uuid(),
  payroll_period_id uuid not null references public.payroll_periods(id) on delete cascade,
  employee_id text not null references public.employees(employee_id),
  basic_salary numeric(12,2) not null default 0,
  allowances numeric(12,2) not null default 0,
  incentives numeric(12,2) not null default 0,
  reimbursements numeric(12,2) not null default 0,
  advances_recovery numeric(12,2) not null default 0,
  other_deductions numeric(12,2) not null default 0,
  gross_pay numeric(12,2) not null default 0,
  net_pay numeric(12,2) not null default 0,
  payment_status text not null default 'pending' check(payment_status in ('pending','paid','on_hold')),
  unique(payroll_period_id,employee_id)
);

create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  item_code text unique not null,
  item_name text not null,
  category text not null,
  unit text not null default 'Nos',
  reorder_level numeric(12,2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.inventory_transactions (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.inventory_items(id),
  txn_type text not null check(txn_type in ('inward','issue','return','wastage','adjustment')),
  quantity numeric(12,2) not null check(quantity > 0),
  txn_date date not null default current_date,
  batch_no text,
  reference_no text,
  employee_id text references public.employees(employee_id),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.erp_documents (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id text not null,
  document_type text not null,
  file_path text not null,
  expires_on date,
  uploaded_by uuid,
  created_at timestamptz not null default now()
);

-- Default deny: RLS is enabled; owner-only policies must be added only after
-- the verified Supabase Auth owner UUID and server authorization are confirmed.
do $$
declare t text;
begin
  foreach t in array array['erp_audit_log','erp_settings','attendance_shifts','attendance_records',
    'attendance_corrections','incentive_rules','rt_jobs','job_team_members','incentive_entries',
    'payroll_periods','payroll_items','inventory_items','inventory_transactions','erp_documents']
  loop
    execute format('alter table public.%I enable row level security',t);
  end loop;
end $$;
