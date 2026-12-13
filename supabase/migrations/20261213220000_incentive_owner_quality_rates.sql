alter table public.incentive_entries
  add column if not exists quality_grade text not null default 'Standard',
  add column if not exists threshold_films integer not null default 0;

alter table public.incentive_entries
  drop constraint if exists incentive_entries_threshold_films_check;

alter table public.incentive_entries
  add constraint incentive_entries_threshold_films_check
  check (threshold_films >= 0);

comment on column public.incentive_entries.quality_grade is 'Owner-defined quality label captured with the incentive entry.';
comment on column public.incentive_entries.threshold_films is 'Owner-defined daily film threshold captured with the incentive entry.';
