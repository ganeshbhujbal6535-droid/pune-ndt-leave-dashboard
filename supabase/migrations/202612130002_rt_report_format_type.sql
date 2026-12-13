alter table public.rt_reports
  add column if not exists report_type text not null default 'U-Stamp'
  check (report_type in ('EN', 'U-Stamp', 'Non-U Stamp'));
