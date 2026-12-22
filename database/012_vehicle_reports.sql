-- Pune NDT Services ERP: vehicle efficiency, expiry and expense reporting
-- Additive only. Apply after migration 011 and verified restorable backup.
alter table public.pns_vehicle_fuel_logs
 add column if not exists full_tank boolean not null default false,
 add column if not exists payment_mode text check(payment_mode is null or payment_mode in ('Cash','Bank Transfer','UPI','Cheque','Other'));
alter table public.pns_vehicle_service_logs
 add column if not exists payment_mode text check(payment_mode is null or payment_mode in ('Cash','Bank Transfer','UPI','Cheque','Other'));
create index if not exists pns_vehicle_fuel_full_tank_idx on public.pns_vehicle_fuel_logs(vehicle_id,odometer_km) where full_tank=true;
create index if not exists pns_vehicle_fuel_job_idx on public.pns_vehicle_fuel_logs(rt_job_id);
create index if not exists pns_vehicle_service_job_idx on public.pns_vehicle_service_logs(rt_job_id);
