insert into public.attendance_shifts
  (shift_code, shift_name, start_time, end_time, break_minutes, minimum_duty_hours, is_night_shift, is_active)
values
  ('GENERAL-01', 'General Shift', '09:30', '18:00', 30, 8, false, true)
on conflict (shift_code) do update
set shift_name = excluded.shift_name,
    start_time = excluded.start_time,
    end_time = excluded.end_time,
    break_minutes = excluded.break_minutes,
    minimum_duty_hours = excluded.minimum_duty_hours,
    is_night_shift = excluded.is_night_shift,
    is_active = true;
