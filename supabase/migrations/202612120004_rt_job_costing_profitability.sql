create table if not exists public.rt_job_cost_entries (
 id uuid primary key default gen_random_uuid(),
 job_id uuid not null references public.rt_jobs(id) on delete restrict,
 entry_date date not null default current_date,
 entry_type text not null check(entry_type in ('Cost','Revenue')),
 category text not null check(category in ('Film Consumption','Source Loading','Labour','Travel / Conveyance','Vehicle / Fuel','Accommodation','Other Cost','Service Revenue','Other Revenue')),
 description text not null,
 quantity numeric(12,3) not null default 1 check(quantity>0),
 unit text not null default 'Nos',
 rate numeric(12,2) not null default 0 check(rate>=0),
 amount numeric(14,2) generated always as (round(quantity*rate,2)) stored,
 employee_id uuid references public.employees(id) on delete set null,
 reference_number text,
 remarks text,
 entered_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create index if not exists rt_job_cost_entries_job_date_idx on public.rt_job_cost_entries(job_id,entry_date);
alter table public.rt_job_cost_entries enable row level security;