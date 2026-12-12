-- Pune NDT Services ERP V2
-- HR & Attendance foundation. REVIEW/TEST ON AN ISOLATED DATABASE BEFORE APPLYING.
-- Additive only: does not alter or delete existing employees/leave data.
-- RLS is enabled with no client policies until owner authorization is implemented server-side.

create table if not exists public.employee_profiles (
  id uuid primary key default gen_random_uuid(),
  employee_id text not null unique references public.employees(employee_id) on update cascade on delete restrict,
  email text,
  address text,
  emergency_contact_name text,
  emergency_contact_number text,
  employment_type text not null default 'Full-time'
    check (employment_type in ('Full-time','Part-time','Contract','Trainee')),
  bank_name text,
  bank_account_last4 text,
  ifsc_code text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.employee_profiles is
  'Additional HR profile data linked to the existing employee master. Do not store Aadhaar/PAN scans or full bank credentials here.';

create table if not exists public.attendance_shifts (
  id uuid primary key default gen_random_uuid(),
  shift_code text not null unique,
  shift_name text not null,
  start_time time not null,
  end_time time not null,
  break_minutes integer not null default 0 check (break_minutes >= 0),
  is_night_shift boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  employee_id text not null references public.employees(employee_id) on update cascade on delete restrict,
  attendance_date date not null,
  shift_id uuid references public.attendance_shifts(id) on delete set null,
  attendance_status text not null
    check (attendance_status in ('Present','Absent','Weekly Off','Holiday','Leave','Half Day')),
  check_in timestamptz,
  check_out timestamptz,
  overtime_minutes integer not null default 0 check (overtime_minutes >= 0),
  approved_overtime_minutes integer not null default 0 check (approved_overtime_minutes >= 0),
  source text not null default 'Manual'
    check (source in ('Manual','Import','Device')),
  remarks text,
  entered_by uuid references auth.users(id) on delete set null,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (check_out is null or check_in is null or check_out >= check_in)
);

-- PostgreSQL treats NULL values as distinct in ordinary unique constraints. This
-- expression index also prevents duplicate employee/date rows when shift_id is NULL.
create unique index if not exists attendance_records_employee_date_shift_uidx
  on public.attendance_records(employee_id, attendance_date,
    coalesce(shift_id, '00000000-0000-0000-0000-000000000000'::uuid));

create index if not exists attendance_records_date_idx
  on public.attendance_records(attendance_date);
create index if not exists attendance_records_employee_date_idx
  on public.attendance_records(employee_id, attendance_date desc);

-- All new HR/attendance tables are protected until server-side owner checks and policies exist.
alter table public.employee_profiles enable row level security;
alter table public.attendance_shifts enable row level security;
alter table public.attendance_records enable row level security;

-- No public/anon/authenticated policies are intentionally created in this foundation migration.
