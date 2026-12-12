-- Pune NDT Services ERP: inventory, film stock and chemical register
-- Apply after verified restorable backup and migrations 003-006.
create sequence if not exists public.pns_inventory_item_seq start 1;\ncreate or replace function public.next_pns_inventory_item_code() returns text language sql security definer set search_path=public as $ select 'PNS-STK-'||lpad(nextval('public.pns_inventory_item_seq')::text,5,'0') $;\nrevoke all on function public.next_pns_inventory_item_code() from public,anon,authenticated;\ngrant execute on function public.next_pns_inventory_item_code() to service_role;\n\ncreate table if not exists public.inventory_items (
 id uuid primary key default gen_random_uuid(),
 item_code text not null unique,
 item_name text not null,
 category text not null check(category in ('Film','Chemical','Consumable','Equipment','Other')),
 brand text,
 specification text,
 unit text not null default 'Nos',
 reorder_level numeric(14,3) not null default 0 check(reorder_level>=0),
 current_stock numeric(14,3) not null default 0 check(current_stock>=0),
 average_rate numeric(14,2) not null default 0 check(average_rate>=0),
 storage_location text,
 batch_tracking boolean not null default true,
 is_active boolean not null default true,
 remarks text,
 created_by uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists inventory_items_category_idx on public.inventory_items(category,is_active);
create table if not exists public.inventory_stock_transactions (
 id uuid primary key default gen_random_uuid(),
 item_id uuid not null references public.inventory_items(id) on delete restrict,
 transaction_type text not null check(transaction_type in ('Opening','Inward','Issue','Return','Wastage','Adjustment')),
 transaction_date date not null default current_date,
 quantity numeric(14,3) not null check(quantity>0),
 unit_rate numeric(14,2) not null default 0 check(unit_rate>=0),
 batch_no text,
 expiry_date date,
 reference_no text,
 issued_to text,
 rt_job_id uuid references public.rt_jobs(id) on delete restrict,
 remarks text,
 balance_after numeric(14,3) not null,
 entered_by uuid,
 created_at timestamptz not null default now()
);
create index if not exists inventory_txn_item_date_idx on public.inventory_stock_transactions(item_id,transaction_date desc);
create index if not exists inventory_txn_job_idx on public.inventory_stock_transactions(rt_job_id);
create table if not exists public.chemical_disposal_register (
 id uuid primary key default gen_random_uuid(),
 chemical_name text not null,
 chemical_type text not null check(chemical_type in ('Developer','Fixer','Stop Bath','Other')),
 batch_no text,
 quantity numeric(14,3) not null check(quantity>0),
 unit text not null default 'Litre',
 generation_date date not null default current_date,
 disposal_date date,
 disposal_method text,
 authorized_vendor text,
 manifest_reference text,
 handled_by text,
 approved_by text,
 remarks text,
 created_by uuid,
 created_at timestamptz not null default now(),
 check(disposal_date is null or disposal_date>=generation_date)
);
create table if not exists public.inventory_audit_log (
 id uuid primary key default gen_random_uuid(),
 entity_type text not null,
 entity_id uuid,
 action text not null,
 old_values jsonb,
 new_values jsonb,
 changed_by uuid,
 changed_at timestamptz not null default now()
);
-- Atomic stock movement: transaction row and stock balance update commit together.
create or replace function public.pns_inventory_move(
 p_item_id uuid,p_type text,p_qty numeric,p_rate numeric,p_date date,
 p_batch text,p_expiry date,p_reference text,p_issued_to text,
 p_rt_job_id uuid,p_remarks text,p_actor uuid
) returns jsonb language plpgsql security definer set search_path=public as $$
declare v_item public.inventory_items%rowtype; v_delta numeric; v_balance numeric; v_tx public.inventory_stock_transactions%rowtype;
begin
 if p_type not in ('Opening','Inward','Issue','Return','Wastage','Adjustment') then raise exception 'Invalid movement type'; end if;
 if p_qty is null or p_qty<=0 or p_rate is null or p_rate<0 then raise exception 'Invalid quantity or rate'; end if;
 select * into v_item from public.inventory_items where id=p_item_id and is_active=true for update;
 if not found then raise exception 'Active inventory item not found'; end if;
 if p_type in ('Opening','Inward','Return') then v_delta:=p_qty; else v_delta:=-p_qty; end if;
 v_balance:=v_item.current_stock+v_delta;
 if v_balance<0 then raise exception 'Insufficient stock'; end if;
 update public.inventory_items set current_stock=v_balance,average_rate=case when p_type in ('Opening','Inward','Return') and v_balance>0 then round(((current_stock*average_rate)+(p_qty*p_rate))/v_balance,2) else average_rate end,updated_at=now() where id=p_item_id;
 insert into public.inventory_stock_transactions(item_id,transaction_type,transaction_date,quantity,unit_rate,batch_no,expiry_date,reference_no,issued_to,rt_job_id,remarks,balance_after,entered_by)
 values(p_item_id,p_type,coalesce(p_date,current_date),p_qty,p_rate,nullif(p_batch,''),p_expiry,nullif(p_reference,''),nullif(p_issued_to,''),p_rt_job_id,nullif(p_remarks,''),v_balance,p_actor) returning * into v_tx;
 return jsonb_build_object('transaction',to_jsonb(v_tx),'balance',v_balance);
end; $$;
revoke all on function public.pns_inventory_move(uuid,text,numeric,numeric,date,text,date,text,text,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.pns_inventory_move(uuid,text,numeric,numeric,date,text,date,text,text,uuid,text,uuid) to service_role;
alter table public.inventory_items enable row level security;
alter table public.inventory_stock_transactions enable row level security;
alter table public.chemical_disposal_register enable row level security;
alter table public.inventory_audit_log enable row level security;
-- No anon/authenticated policies; all access through owner-verified Edge Function.
