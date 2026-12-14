alter table public.work_program_film_lines
  add column if not exists plant_quantity integer not null default 0
  check (plant_quantity >= 0);

comment on column public.work_program_film_lines.plant_quantity is
  'Total weld joints / welds planned at the plant for this company and film-size line. Historical rows remain 0 (not recorded).';
