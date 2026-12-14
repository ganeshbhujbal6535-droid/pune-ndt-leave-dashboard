-- Persistent named teams for independent daily incentive accounting.
create table if not exists public.incentive_teams (
  id uuid primary key default gen_random_uuid(),
  team_name text not null,
  employee_ids uuid[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint incentive_teams_name_unique unique (team_name),
  constraint incentive_teams_name_nonempty check (length(trim(team_name)) between 1 and 80),
  constraint incentive_teams_member_count check (cardinality(employee_ids) between 1 and 15)
);

alter table public.incentive_entries
  add column if not exists team_id uuid references public.incentive_teams(id) on delete restrict;

create index if not exists incentive_entries_team_date_idx
  on public.incentive_entries (team_id, incentive_date)
  where team_id is not null;

alter table public.incentive_teams enable row level security;
revoke all on public.incentive_teams from anon, authenticated;
grant all on public.incentive_teams to service_role;
