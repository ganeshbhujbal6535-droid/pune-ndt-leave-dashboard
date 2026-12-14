-- Add the Ir-192 / source activity in Ci to each Work Program.
-- Existing records remain valid with 0 until edited; new records are validated by erp-admin.
alter table public.work_programs
  add column if not exists source_activity_ci numeric(10,3) not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'work_programs_source_activity_ci_nonnegative'
      and conrelid = 'public.work_programs'::regclass
  ) then
    alter table public.work_programs
      add constraint work_programs_source_activity_ci_nonnegative
      check (source_activity_ci >= 0);
  end if;
end
$$;

comment on column public.work_programs.source_activity_ci is
  'Radiation source activity in curies (Ci) recorded for this Work Program.';
