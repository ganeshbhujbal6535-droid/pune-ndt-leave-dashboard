-- WhatsApp attendance conversation state. Additive only; run after verified backup.
create table if not exists public.whatsapp_attendance_sessions (
  phone_number text primary key,
  employee_id text not null references public.employees(employee_id),
  state text not null check (state in ('idle','in_waiting_location','out_waiting_team_films','out_waiting_personal_films','out_waiting_location')),
  team_films integer check (team_films is null or team_films >= 0),
  updated_at timestamptz not null default now()
);
alter table public.whatsapp_attendance_sessions enable row level security;
