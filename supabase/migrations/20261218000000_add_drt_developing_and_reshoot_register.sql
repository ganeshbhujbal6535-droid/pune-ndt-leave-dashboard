-- Additive RT workflow structures for DRT developing and reshoot register.
-- Development migration; no existing customer/employee/program records are modified.
create table if not exists public.drt_developing_plans (
 id uuid primary key default gen_random_uuid(),
 plan_date date not null,
 operator_employee_id uuid not null references public.employees(id),
 status text not null default 'Assigned' check (status in ('Assigned','Submitted','Approved')),
 created_by uuid,
 approved_by uuid,
 approved_at timestamptz,
 remarks text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.drt_developing_lines (
 id uuid primary key default gen_random_uuid(),
 plan_id uuid not null references public.drt_developing_plans(id) on delete cascade,
 work_program_id uuid not null references public.work_programs(id) on delete cascade,
 film_line_id uuid not null references public.work_program_film_lines(id) on delete cascade,
 planned_quantity integer not null default 0 check(planned_quantity >= 0),
 developed_quantity integer check(developed_quantity is null or developed_quantity >= 0),
 submitted_at timestamptz,
 created_at timestamptz not null default now(),
 unique(plan_id, film_line_id)
);
create table if not exists public.rt_reshoot_register (
 id uuid primary key default gen_random_uuid(),
 reshoot_date date not null,
 work_program_id uuid not null references public.work_programs(id),
 film_line_id uuid not null references public.work_program_film_lines(id),
 reshoot_operator_employee_id uuid references public.employees(id),
 site_plant text not null,
 weld_joint_no text not null,
 reshoot_quantity integer not null check(reshoot_quantity > 0),
 reason text not null,
 owner_approved boolean not null default false,
 owner_approved_by uuid,
 owner_approved_at timestamptz,
 owner_remarks text,
 created_by uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists drt_developing_plans_date_idx on public.drt_developing_plans(plan_date);
create index if not exists drt_developing_lines_program_idx on public.drt_developing_lines(work_program_id);
create index if not exists rt_reshoot_register_date_idx on public.rt_reshoot_register(reshoot_date);
create index if not exists rt_reshoot_register_program_idx on public.rt_reshoot_register(work_program_id);
alter table public.drt_developing_plans enable row level security;
alter table public.drt_developing_lines enable row level security;
alter table public.rt_reshoot_register enable row level security;
