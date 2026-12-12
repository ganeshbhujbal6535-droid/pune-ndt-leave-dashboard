-- Employee Master extension. Additive only: existing 15 employee rows and leave history are preserved.
alter table public.employees
  add column if not exists salary numeric(12,2),
  add column if not exists shift_code text,
  add column if not exists bank_name text,
  add column if not exists bank_account_name text,
  add column if not exists bank_account_number text,
  add column if not exists bank_ifsc text,
  add column if not exists document_metadata jsonb not null default '[]'::jsonb;

create sequence if not exists public.pns_employee_code_seq;
select setval(
  'public.pns_employee_code_seq',
  greatest(
    15,
    coalesce((select max(nullif(regexp_replace(employee_id, '^PNS', ''), '')::bigint)
              from public.employees where employee_id ~ '^PNS[0-9]+$'), 15)
  ),
  true
);

create or replace function public.next_pns_employee_code()
returns text
language sql
security definer
set search_path = public
as $$
  select 'PNS' || lpad(nextval('public.pns_employee_code_seq')::text, 3, '0');
$$;
revoke all on function public.next_pns_employee_code() from public, anon, authenticated;
grant execute on function public.next_pns_employee_code() to service_role;
grant usage, select on sequence public.pns_employee_code_seq to service_role;

create table if not exists public.employee_audit_log (
  id uuid primary key default gen_random_uuid(),
  employee_id text not null,
  action text not null check (action in ('created','updated','status_changed')),
  old_values jsonb,
  new_values jsonb,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
alter table public.employee_audit_log enable row level security;
-- No client policies: service-role-only access through the Owner-verified Edge Function.
