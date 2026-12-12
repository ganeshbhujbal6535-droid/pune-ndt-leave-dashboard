-- Pune NDT Services ERP: equipment, calibration, safety and competency register
-- Apply after verified backup and migrations 003-007.
create sequence if not exists public.pns_equipment_seq start 1;\ncreate or replace function public.next_pns_equipment_code() returns text language sql security definer set search_path=public as $ select 'PNS-EQP-'||lpad(nextval('public.pns_equipment_seq')::text,4,'0') $;\nrevoke all on function public.next_pns_equipment_code() from public,anon,authenticated;\ngrant execute on function public.next_pns_equipment_code() to service_role;\n\ncreate table if not exists public.ndt_equipment (
 id uuid primary key default gen_random_uuid(),
 equipment_code text not null unique,
 equipment_name text not null,
 equipment_type text not null check(equipment_type in ('X-ray','Gamma Camera','Survey Meter','Dosimeter','Film Processor','IQI','Other')),
 make_model text,
 serial_number text,
 source_type text,
 source_activity text,
 purchase_date date,
 commissioning_date date,
 calibration_due date,
 maintenance_due date,
 current_location text,
 status text not null default 'Active' check(status in ('Active','Under Maintenance','Out of Service','Retired')),
 remarks text,
 created_by uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists ndt_equipment_due_idx on public.ndt_equipment(calibration_due,maintenance_due);
create table if not exists public.ndt_equipment_service_log (
 id uuid primary key default gen_random_uuid(),
 equipment_id uuid not null references public.ndt_equipment(id) on delete restrict,
 service_type text not null check(service_type in ('Calibration','Maintenance','Repair','Performance Test','Other')),
 service_date date not null,
 next_due_date date,
 certificate_number text,
 service_provider text,
 findings text,
 cost numeric(14,2) not null default 0 check(cost>=0),
 attachment_metadata jsonb not null default '[]'::jsonb,
 remarks text,
 entered_by uuid,
 created_at timestamptz not null default now()
);
create table if not exists public.ndt_personnel_documents (
 id uuid primary key default gen_random_uuid(),
 employee_id text not null references public.employees(employee_id) on delete restrict,
 document_type text not null check(document_type in ('ASNT Level II','RSO Certificate','TLD Badge','Medical Fitness','Training','Identity','Other')),
 certificate_number text,
 issuing_authority text,
 issue_date date,
 expiry_date date,
 verification_status text not null default 'Pending' check(verification_status in ('Pending','Verified','Expired','Rejected')),
 storage_path text,
 remarks text,
 created_by uuid,
 created_at timestamptz not null default now()
);
create index if not exists ndt_personnel_expiry_idx on public.ndt_personnel_documents(expiry_date);
create table if not exists public.ndt_safety_events (
 id uuid primary key default gen_random_uuid(),
 event_date timestamptz not null default now(),
 event_type text not null check(event_type in ('Radiation Survey','TLD Review','Source Movement','Emergency Drill','Incident','Near Miss','Safety Inspection','Other')),
 location text,
 reference_number text,
 description text not null,
 corrective_action text,
 reported_by text,
 reviewed_by text,
 closure_date date,
 status text not null default 'Open' check(status in ('Open','Under Review','Closed')),
 created_by uuid,
 created_at timestamptz not null default now()
);
create table if not exists public.ndt_quality_safety_audit_log (
 id uuid primary key default gen_random_uuid(),
 entity_type text not null,
 entity_id uuid,
 action text not null,
 old_values jsonb,
 new_values jsonb,
 changed_by uuid,
 changed_at timestamptz not null default now()
);
alter table public.ndt_equipment enable row level security;
alter table public.ndt_equipment_service_log enable row level security;
alter table public.ndt_personnel_documents enable row level security;
alter table public.ndt_safety_events enable row level security;
alter table public.ndt_quality_safety_audit_log enable row level security;
-- No anon/authenticated policies. Access through owner-verified Edge Function only.
