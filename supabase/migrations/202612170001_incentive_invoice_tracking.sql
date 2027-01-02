-- Additive schema support for employee-specific incentives and manual external invoice tracking.
-- Existing customer, invoice, receipt and incentive history is retained.
-- Safe to re-run against a Development database where these additions already exist.

alter table public.incentive_rules
  add column if not exists employee_id uuid references public.employees(id) on delete restrict,
  add column if not exists applicable_period text not null default 'Monthly',
  add column if not exists target_films integer not null default 0,
  add column if not exists target_bonus numeric(12,2) not null default 0,
  add column if not exists extra_quantity_bonus numeric(12,2) not null default 0,
  add column if not exists special_bonus numeric(12,2) not null default 0,
  add column if not exists slab_config jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conname='incentive_rules_applicable_period_check') then
    alter table public.incentive_rules add constraint incentive_rules_applicable_period_check
      check (applicable_period in ('Daily','Weekly','Monthly','Quarterly','Yearly'));
  end if;
  if not exists (select 1 from pg_constraint where conname='incentive_rules_target_films_check') then
    alter table public.incentive_rules add constraint incentive_rules_target_films_check check (target_films >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname='incentive_rules_target_bonus_check') then
    alter table public.incentive_rules add constraint incentive_rules_target_bonus_check check (target_bonus >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname='incentive_rules_extra_quantity_bonus_check') then
    alter table public.incentive_rules add constraint incentive_rules_extra_quantity_bonus_check check (extra_quantity_bonus >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname='incentive_rules_special_bonus_check') then
    alter table public.incentive_rules add constraint incentive_rules_special_bonus_check check (special_bonus >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname='incentive_rules_slab_config_check') then
    alter table public.incentive_rules add constraint incentive_rules_slab_config_check check (jsonb_typeof(slab_config) = 'array');
  end if;
end $$;

create index if not exists incentive_rules_employee_effective_idx
  on public.incentive_rules(employee_id, effective_from, effective_to)
  where employee_id is not null and is_active = true;

alter table public.incentive_entries
  add column if not exists incentive_rule_id uuid references public.incentive_rules(id) on delete set null,
  add column if not exists target_films integer not null default 0,
  add column if not exists target_bonus_amount numeric(12,2) not null default 0,
  add column if not exists slab_bonus_amount numeric(12,2) not null default 0,
  add column if not exists special_bonus_amount numeric(12,2) not null default 0,
  add column if not exists calculation_details jsonb not null default '{}'::jsonb,
  add column if not exists source_key text;

create unique index if not exists incentive_entries_source_key_uidx
  on public.incentive_entries(source_key) where source_key is not null;

alter table public.invoice_documents
  add column if not exists due_days integer not null default 0;

alter table public.invoice_documents
  drop constraint if exists invoice_documents_document_type_check;
alter table public.invoice_documents
  add constraint invoice_documents_document_type_check
  check (document_type = any (array['Quotation','Proforma Invoice','Tax Invoice','Credit Note','External Invoice']));

alter table public.invoice_documents
  drop constraint if exists invoice_documents_status_check;
alter table public.invoice_documents
  add constraint invoice_documents_status_check
  check (status = any (array['Draft','Issued','Part Paid','Partially Paid','Paid','Overdue','Cancelled']));

alter table public.invoice_documents
  drop constraint if exists invoice_documents_due_days_check;
alter table public.invoice_documents
  add constraint invoice_documents_due_days_check check (due_days >= 0);

create or replace function public.record_customer_payment(
  p_invoice_id uuid,
  p_receipt_number text,
  p_payment_date date,
  p_payment_mode text,
  p_amount numeric,
  p_reference_number text,
  p_notes text,
  p_entered_by uuid
) returns jsonb
language plpgsql
set search_path to 'public'
as $function$
declare
  v_invoice public.invoice_documents%rowtype;
  v_receipt public.customer_payment_receipts%rowtype;
  v_received numeric(14,2);
  v_balance numeric(14,2);
  v_status text;
begin
  if p_amount is null or p_amount <= 0 then
    raise exception 'Receipt amount must be greater than zero.';
  end if;
  if p_payment_date is null then
    raise exception 'Payment date is required.';
  end if;
  if p_payment_mode not in ('Bank Transfer','NEFT','RTGS','UPI','Cheque','Cash','Other') then
    raise exception 'Invalid payment mode.';
  end if;

  select * into v_invoice
  from public.invoice_documents
  where id = p_invoice_id
  for update;
  if not found then
    raise exception 'Invoice not found.';
  end if;
  if v_invoice.document_type not in ('Tax Invoice','External Invoice') then
    raise exception 'Only issued invoices can receive payment.';
  end if;
  if v_invoice.status not in ('Issued','Partially Paid','Part Paid','Overdue') then
    raise exception 'Only outstanding invoices can receive payment.';
  end if;
  if p_payment_date < v_invoice.document_date then
    raise exception 'Payment date cannot be before the invoice date.';
  end if;
  if p_amount > v_invoice.balance_amount then
    raise exception 'Receipt exceeds outstanding balance of %.', v_invoice.balance_amount;
  end if;

  insert into public.customer_payment_receipts(
    receipt_number, invoice_id, payment_date, payment_mode, amount,
    reference_number, notes, entered_by
  ) values (
    p_receipt_number, p_invoice_id, p_payment_date, p_payment_mode, p_amount,
    p_reference_number, p_notes, p_entered_by
  ) returning * into v_receipt;

  v_received := round(v_invoice.received_amount + p_amount, 2);
  v_balance := round(v_invoice.balance_amount - p_amount, 2);
  v_status := case when v_balance <= 0 then 'Paid' else 'Partially Paid' end;

  update public.invoice_documents
  set received_amount = v_received,
      balance_amount = greatest(v_balance, 0),
      status = v_status,
      updated_at = now()
  where id = p_invoice_id;

  return jsonb_build_object(
    'receipt', to_jsonb(v_receipt),
    'invoice_id', p_invoice_id,
    'received_amount', v_received,
    'balance_amount', greatest(v_balance, 0),
    'status', v_status
  );
end;
$function$;
