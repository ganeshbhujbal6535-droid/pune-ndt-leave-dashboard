alter table public.employees
  add column if not exists basic_salary numeric(12,2) not null default 0,
  add column if not exists monthly_allowance numeric(12,2) not null default 0,
  add column if not exists food_allowance_per_day numeric(12,2) not null default 0;

alter table public.payroll_entries
  add column if not exists basic_salary numeric(12,2) not null default 0,
  add column if not exists monthly_allowance numeric(12,2) not null default 0,
  add column if not exists food_allowance_rate numeric(12,2) not null default 0,
  add column if not exists food_allowance_days numeric(6,2) not null default 0,
  add column if not exists food_allowance_amount numeric(12,2) not null default 0;

update public.employees
set basic_salary = fixed_monthly_salary
where basic_salary = 0 and fixed_monthly_salary > 0;

update public.payroll_entries
set basic_salary = fixed_salary
where basic_salary = 0 and fixed_salary > 0;
