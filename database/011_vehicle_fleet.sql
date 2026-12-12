-- Pune NDT Services ERP: fleet, fuel, maintenance and allocation register
-- Additive migration. Apply only after a verified restorable backup and migrations 003-010.
create table if not exists public.pns_vehicles (
 id uuid primary key default gen_random_uuid(),
 vehicle_number text not null unique,
 vehicle_type text not null check(vehicle_type in ('Car','Van','SUV','Pickup','Two Wheeler','Other')),
 make_model text,
 fuel_type text not null default 'Diesel' check(fuel_type in ('Diesel','Petrol','CNG','Electric','Other')),
 registration_date date,
 insurance_expiry date,
 puc_expiry date,
 fitness_expiry date,
 odometer_km numeric(12,1) not null default 0 check(odometer_km>=0),
 status text not null default 'Available' check(status in ('Available','Allocated','Under Maintenance','Inactive')),
 current_location text,
 remarks text,
 created_by uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists pns_vehicles_status_idx on public.pns_vehicles(status);
create index if not exists pns_vehicles_expiry_idx on public.pns_vehicles(insurance_expiry,puc_expiry,fitness_expiry);
create table if not exists public.pns_vehicle_fuel_logs (
 id uuid primary key default gen_random_uuid(),
 vehicle_id uuid not null references public.pns_vehicles(id) on delete restrict,
 fuel_date date not null default current_date,
 odometer_km numeric(12,1) not null check(odometer_km>=0),
 fuel_quantity numeric(12,3) not null check(fuel_quantity>0),
 amount numeric(14,2) not null check(amount>=0),
 fuel_rate numeric(12,2) generated always as (case when fuel_quantity>0 then round(amount/fuel_quantity,2) else 0 end) stored,
 fuel_station text,
 receipt_number text,
 rt_job_id uuid references public.rt_jobs(id) on delete restrict,
 filled_by text,
 remarks text,
 created_by uuid,
 created_at timestamptz not null default now()
);
create index if not exists pns_vehicle_fuel_date_idx on public.pns_vehicle_fuel_logs(fuel_date desc);
create index if not exists pns_vehicle_fuel_vehicle_idx on public.pns_vehicle_fuel_logs(vehicle_id,fuel_date desc);
create table if not exists public.pns_vehicle_service_logs (
 id uuid primary key default gen_random_uuid(),
 vehicle_id uuid not null references public.pns_vehicles(id) on delete restrict,
 service_date date not null default current_date,
 service_type text not null check(service_type in ('Periodic Service','Repair','Tyre','Battery','Insurance','PUC','Fitness','Other')),
 odometer_km numeric(12,1) check(odometer_km is null or odometer_km>=0),
 vendor_name text,
 description text not null,
 amount numeric(14,2) not null default 0 check(amount>=0),
 next_service_date date,
 next_service_odometer numeric(12,1),
 invoice_reference text,
 rt_job_id uuid references public.rt_jobs(id) on delete restrict,
 remarks text,
 created_by uuid,
 created_at timestamptz not null default now()
);
create index if not exists pns_vehicle_service_date_idx on public.pns_vehicle_service_logs(service_date desc);
create table if not exists public.pns_vehicle_allocations (
 id uuid primary key default gen_random_uuid(),
 vehicle_id uuid not null references public.pns_vehicles(id) on delete restrict,
 rt_job_id uuid references public.rt_jobs(id) on delete restrict,
 employee_id text references public.employees(employee_id) on delete restrict,
 allocated_from timestamptz not null,
 allocated_to timestamptz,
 purpose text,
 start_odometer numeric(12,1),
 end_odometer numeric(12,1),
 status text not null default 'Active' check(status in ('Active','Completed','Cancelled')),
 created_by uuid,
 created_at timestamptz not null default now(),
 check(allocated_to is null or allocated_to>=allocated_from),
 check(end_odometer is null or start_odometer is null or end_odometer>=start_odometer)
);
create unique index if not exists pns_vehicle_one_active_allocation_idx on public.pns_vehicle_allocations(vehicle_id) where status='Active';
create index if not exists pns_vehicle_allocations_job_idx on public.pns_vehicle_allocations(rt_job_id);
create table if not exists public.pns_vehicle_audit_log (
 id uuid primary key default gen_random_uuid(),
 entity_type text not null,
 entity_id uuid,
 action text not null,
 old_values jsonb,
 new_values jsonb,
 changed_by uuid,
 changed_at timestamptz not null default now()
);
alter table public.pns_vehicles enable row level security;
alter table public.pns_vehicle_fuel_logs enable row level security;
alter table public.pns_vehicle_service_logs enable row level security;
alter table public.pns_vehicle_allocations enable row level security;
alter table public.pns_vehicle_audit_log enable row level security;
-- No anon/authenticated policies. Owner-verified erp-owner Edge Function is the only access path.
