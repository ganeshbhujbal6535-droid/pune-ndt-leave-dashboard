alter table public.company_settings
  add column if not exists incentive_single_threshold integer not null default 1,
  add column if not exists incentive_single_rate numeric(12,2) not null default 10,
  add column if not exists incentive_team_threshold integer not null default 60,
  add column if not exists incentive_team_rate numeric(12,2) not null default 7;

alter table public.company_settings
  add constraint company_settings_incentive_thresholds_nonnegative
    check (incentive_single_threshold >= 0 and incentive_team_threshold >= 0),
  add constraint company_settings_incentive_rates_nonnegative
    check (incentive_single_rate >= 0 and incentive_team_rate >= 0);