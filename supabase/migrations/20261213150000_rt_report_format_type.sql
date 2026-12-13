alter table public.rt_reports
  add column if not exists report_type text not null default 'U-Stamp';

alter table public.rt_reports
  drop constraint if exists rt_reports_report_type_check;

alter table public.rt_reports
  add constraint rt_reports_report_type_check
  check (report_type in ('EN', 'U-Stamp', 'IBR', 'Non-U Stamp', 'N-IBR'));
