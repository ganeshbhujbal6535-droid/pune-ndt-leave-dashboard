-- Deduplicated owner notifications for vehicle document expiry.
create table if not exists public.pns_vehicle_expiry_alert_log (
 id uuid primary key default gen_random_uuid(),
 vehicle_id uuid not null references public.pns_vehicles(id) on delete restrict,
 document_type text not null check(document_type in ('Insurance','PUC','Fitness')),
 expiry_date date not null,
 alert_stage integer not null check(alert_stage in (30,15,7,0)),
 delivery_status text not null default 'pending' check(delivery_status in ('pending','sent','failed')),
 provider_message_id text,
 error_message text,
 attempted_at timestamptz not null default now(),
 sent_at timestamptz,
 created_at timestamptz not null default now(),
 unique(vehicle_id,document_type,expiry_date,alert_stage)
);
create index if not exists pns_vehicle_expiry_alert_status_idx on public.pns_vehicle_expiry_alert_log(delivery_status,attempted_at desc);
alter table public.pns_vehicle_expiry_alert_log enable row level security;
