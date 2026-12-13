alter table public.attendance_records
  add column if not exists late_minutes integer not null default 0 check (late_minutes >= 0),
  add column if not exists early_departure_minutes integer not null default 0 check (early_departure_minutes >= 0);
