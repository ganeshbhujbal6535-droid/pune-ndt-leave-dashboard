-- Attendance-based incentive ledger linkage; additive and idempotent.
-- This supports owner-approved attendance incentive calculation and Payroll's
-- existing Approved incentive_entries aggregation without modifying old records.
alter table public.incentive_entries
  add column if not exists attendance_record_id uuid
    references public.attendance_records(id) on delete set null;

create unique index if not exists incentive_entries_attendance_record_uidx
  on public.incentive_entries(attendance_record_id);

alter table public.attendance_records
  add column if not exists incentive_work_type text,
  add column if not exists incentive_amount numeric(12,2),
  add column if not exists incentive_rule_id uuid references public.incentive_rules(id) on delete set null;
