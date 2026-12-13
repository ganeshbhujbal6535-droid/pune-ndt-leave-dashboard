-- Add daily RT exposure count to attendance records.
-- Apply this additive migration to the ERP development Supabase project before testing Attendance.
alter table public.attendance_records
  add column if not exists total_exposures integer not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'attendance_records_total_exposures_nonnegative'
  ) then
    alter table public.attendance_records
      add constraint attendance_records_total_exposures_nonnegative
      check (total_exposures >= 0);
  end if;
end $$;
