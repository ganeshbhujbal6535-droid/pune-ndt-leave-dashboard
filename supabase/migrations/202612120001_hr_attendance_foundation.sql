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


-- Maintain updated_at consistently for editable HR and attendance rows.
create or replace function public.erp_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $
begin
  new.updated_at = now();
  return new;
end;
$;

drop trigger if exists employee_profiles_set_updated_at on public.employee_profiles;
create trigger employee_profiles_set_updated_at
before update on public.employee_profiles
for each row execute function public.erp_set_updated_at();

drop trigger if exists attendance_records_set_updated_at on public.attendance_records;
create trigger attendance_records_set_updated_at
before update on public.attendance_records
for each row execute function public.erp_set_updated_at();

-- Immutable change history for attendance edits and approvals.
create table if not exists public.attendance_audit_log (
  id bigint generated always as identity primary key,
  attendance_record_id uuid not null,
  employee_id text not null,
  action text not null check (action in ('INSERT','UPDATE','DELETE')),
  old_values jsonb,
  new_values jsonb,
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now()
);

create index if not exists attendance_audit_log_record_idx
  on public.attendance_audit_log(attendance_record_id, changed_at desc);

create or replace function public.erp_audit_attendance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
begin
  if tg_op = 'INSERT' then
    insert into public.attendance_audit_log
      (attendance_record_id, employee_id, action, new_values, changed_by)
    values (new.id, new.employee_id, 'INSERT', to_jsonb(new), auth.uid());
    return new;
  elsif tg_op = 'UPDATE' then
    insert into public.attendance_audit_log
      (attendance_record_id, employee_id, action, old_values, new_values, changed_by)
    values (new.id, new.employee_id, 'UPDATE', to_jsonb(old), to_jsonb(new), auth.uid());
    return new;
  else
    insert into public.attendance_audit_log
      (attendance_record_id, employee_id, action, old_values, changed_by)
    values (old.id, old.employee_id, 'DELETE', to_jsonb(old), auth.uid());
    return old;
  end if;
end;
$;

drop trigger if exists attendance_records_audit on public.attendance_records;
create trigger attendance_records_audit
after insert or update or delete on public.attendance_records
for each row execute function public.erp_audit_attendance();

alter table public.attendance_audit_log enable row level security;

-- No public/anon/authenticated policies are intentionally created in this foundation migration.
