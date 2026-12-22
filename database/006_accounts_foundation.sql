-- Pune NDT Services ERP: customer, vendor, quotation, invoice and receipt foundation
-- Additive only. Apply after verified restorable backup and migrations 003-005.

create table if not exists public.erp_parties (
 id uuid primary key default gen_random_uuid(),
 party_type text not null check (party_type in ('Customer','Vendor','Both')),
 party_name text not null,
 contact_person text,
 mobile text,
 email text,
 billing_address text,
 site_address text,
 gstin text,
 state_code text,
 pan text,
 credit_days integer not null default 0 check (credit_days between 0 and 365),
 opening_balance numeric(14,2) not null default 0,
 is_active boolean not null default true,
 remarks text,
 created_by uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists erp_parties_name_idx on public.erp_parties(party_name);
create index if not exists erp_parties_type_idx on public.erp_parties(party_type,is_active);

create sequence if not exists public.pns_quote_seq start 1;
create sequence if not exists public.pns_invoice_seq start 1;
create sequence if not exists public.pns_receipt_seq start 1;

create or replace function public.next_pns_document_no(doc_type text)
returns text language plpgsql security definer set search_path=public as $$
declare n bigint; prefix text;
begin
 if doc_type='QUOTE' then n:=nextval('public.pns_quote_seq'); prefix:='PNS/QTN/';
 elsif doc_type='INVOICE' then n:=nextval('public.pns_invoice_seq'); prefix:='PNS/INV/';
 elsif doc_type='RECEIPT' then n:=nextval('public.pns_receipt_seq'); prefix:='PNS/REC/';
 else raise exception 'Invalid document type'; end if;
 return prefix||to_char(current_date,'YY')||'-'||lpad(n::text,5,'0');
end; $$;
revoke all on function public.next_pns_document_no(text) from public,anon,authenticated;
grant execute on function public.next_pns_document_no(text) to service_role;

create table if not exists public.erp_quotations (
 id uuid primary key default gen_random_uuid(),
 quotation_no text not null unique,
 party_id uuid not null references public.erp_parties(id) on delete restrict,
 quotation_date date not null default current_date,
 valid_until date,
 subject text,
 reference_no text,
 place_of_supply text,
 gst_treatment text not null default 'IGST' check(gst_treatment in ('IGST','CGST_SGST','EXEMPT','UNREGISTERED')),
 subtotal numeric(14,2) not null default 0,
 discount_amount numeric(14,2) not null default 0,
 cgst_amount numeric(14,2) not null default 0,
 sgst_amount numeric(14,2) not null default 0,
 igst_amount numeric(14,2) not null default 0,
 grand_total numeric(14,2) not null default 0,
 status text not null default 'Draft' check(status in ('Draft','Sent','Accepted','Rejected','Expired','Converted')),
 terms text,
 notes text,
 created_by uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.erp_quotation_items (
 id uuid primary key default gen_random_uuid(),
 quotation_id uuid not null references public.erp_quotations(id) on delete cascade,
 description text not null,
 hsn_sac text,
 quantity numeric(14,3) not null default 1 check(quantity>0),
 unit text not null default 'Job',
 rate numeric(14,2) not null default 0 check(rate>=0),
 gst_rate numeric(5,2) not null default 18 check(gst_rate between 0 and 100),
 taxable_amount numeric(14,2) not null default 0,
 line_total numeric(14,2) not null default 0
);
create index if not exists erp_quotation_items_quote_idx on public.erp_quotation_items(quotation_id);

create table if not exists public.erp_invoices (
 id uuid primary key default gen_random_uuid(),
 invoice_no text not null unique,
 party_id uuid not null references public.erp_parties(id) on delete restrict,
 quotation_id uuid references public.erp_quotations(id) on delete restrict,
 rt_job_id uuid references public.rt_jobs(id) on delete restrict,
 invoice_date date not null default current_date,
 due_date date,
 place_of_supply text,
 gst_treatment text not null default 'IGST' check(gst_treatment in ('IGST','CGST_SGST','EXEMPT','UNREGISTERED')),
 subtotal numeric(14,2) not null default 0,
 discount_amount numeric(14,2) not null default 0,
 cgst_amount numeric(14,2) not null default 0,
 sgst_amount numeric(14,2) not null default 0,
 igst_amount numeric(14,2) not null default 0,
 tds_amount numeric(14,2) not null default 0,
 round_off numeric(14,2) not null default 0,
 grand_total numeric(14,2) not null default 0,
 amount_received numeric(14,2) not null default 0,
 balance_due numeric(14,2) not null default 0,
 status text not null default 'Draft' check(status in ('Draft','Issued','Partially Paid','Paid','Overdue','Cancelled')),
 terms text,
 notes text,
 created_by uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.erp_invoice_items (
 id uuid primary key default gen_random_uuid(),
 invoice_id uuid not null references public.erp_invoices(id) on delete cascade,
 description text not null,
 hsn_sac text,
 quantity numeric(14,3) not null default 1 check(quantity>0),
 unit text not null default 'Job',
 rate numeric(14,2) not null default 0 check(rate>=0),
 gst_rate numeric(5,2) not null default 18 check(gst_rate between 0 and 100),
 taxable_amount numeric(14,2) not null default 0,
 line_total numeric(14,2) not null default 0
);
create index if not exists erp_invoice_items_invoice_idx on public.erp_invoice_items(invoice_id);

create table if not exists public.erp_receipts (
 id uuid primary key default gen_random_uuid(),
 receipt_no text not null unique,
 invoice_id uuid not null references public.erp_invoices(id) on delete restrict,
 receipt_date date not null default current_date,
 amount numeric(14,2) not null check(amount>0),
 payment_mode text not null check(payment_mode in ('Cash','Bank Transfer','UPI','Cheque','Other')),
 reference_no text,
 bank_name text,
 remarks text,
 created_by uuid,
 created_at timestamptz not null default now()
);
create index if not exists erp_receipts_invoice_idx on public.erp_receipts(invoice_id,receipt_date);

create table if not exists public.erp_expenses (
 id uuid primary key default gen_random_uuid(),
 expense_date date not null default current_date,
 category text not null,
 description text not null,
 vendor_party_id uuid references public.erp_parties(id) on delete restrict,
 amount numeric(14,2) not null check(amount>=0),
 gst_amount numeric(14,2) not null default 0,
 payment_mode text check(payment_mode is null or payment_mode in ('Cash','Bank Transfer','UPI','Cheque','Other')),
 reference_no text,
 rt_job_id uuid references public.rt_jobs(id) on delete restrict,
 remarks text,
 created_by uuid,
 created_at timestamptz not null default now()
);
create index if not exists erp_expenses_date_idx on public.erp_expenses(expense_date desc);

create table if not exists public.erp_accounts_audit_log (
 id uuid primary key default gen_random_uuid(),
 entity_type text not null,
 entity_id uuid,
 action text not null,
 old_values jsonb,
 new_values jsonb,
 changed_by uuid,
 changed_at timestamptz not null default now()
);

alter table public.erp_parties enable row level security;
alter table public.erp_quotations enable row level security;
alter table public.erp_quotation_items enable row level security;
alter table public.erp_invoices enable row level security;
alter table public.erp_invoice_items enable row level security;
alter table public.erp_receipts enable row level security;
alter table public.erp_expenses enable row level security;
alter table public.erp_accounts_audit_log enable row level security;
-- Intentionally no anon/authenticated policies. Use owner-verified server API only.
