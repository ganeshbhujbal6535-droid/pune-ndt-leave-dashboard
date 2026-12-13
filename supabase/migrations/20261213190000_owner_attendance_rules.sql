alter table public.company_settings
  add column if not exists attendance_full_day_hours numeric not null default 8,
  add column if not exists attendance_half_day_hours numeric not null default 4,
  add column if not exists attendance_in_grace_minutes integer not null default 15,
  add column if not exists attendance_out_grace_minutes integer not null default 15;

alter table public.company_settings
  drop constraint if exists company_settings_attendance_full_day_hours_check,
  add constraint company_settings_attendance_full_day_hours_check check (attendance_full_day_hours > 0 and attendance_full_day_hours <= 24),
  drop constraint if exists company_settings_attendance_half_day_hours_check,
  add constraint company_settings_attendance_half_day_hours_check check (attendance_half_day_hours >= 0 and attendance_half_day_hours < attendance_full_day_hours),
  drop constraint if exists company_settings_attendance_in_grace_minutes_check,
  add constraint company_settings_attendance_in_grace_minutes_check check (attendance_in_grace_minutes between 0 and 240),
  drop constraint if exists company_settings_attendance_out_grace_minutes_check,
  add constraint company_settings_attendance_out_grace_minutes_check check (attendance_out_grace_minutes between 0 and 240);
