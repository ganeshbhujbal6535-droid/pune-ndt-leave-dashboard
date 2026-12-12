create table if not exists public.customer_payment_receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_number text not null unique,
  invoice_id uuid not null references public.invoice_documents(id) on delete restrict,
  payment_date date not null,
  payment_mode text not null check (payment_mode in ('Bank Transfer','NEFT','RTGS','UPI','Cheque','Cash','Other')),
  amount numeric(14,2) not null check (amount > 0),
  reference_number text,
  notes text,
  entered_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists customer_payment_receipts_invoice_date_idx
  on public.customer_payment_receipts(invoice_id, payment_date desc);
alter table public.customer_payment_receipts enable row level security;

create or replace function public.record_customer_payment(
  p_invoice_id uuid, p_receipt_number text, p_payment_date date, p_payment_mode text,
  p_amount numeric, p_reference_number text, p_notes text, p_entered_by uuid
) returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_invoice public.invoice_documents%rowtype;
  v_receipt public.customer_payment_receipts%rowtype;
  v_received numeric(14,2);
  v_balance numeric(14,2);
  v_status text;
begin
  if p_amount is null or p_amount <= 0 then raise exception 'Receipt amount must be greater than zero.'; end if;
  if p_payment_mode not in ('Bank Transfer','NEFT','RTGS','UPI','Cheque','Cash','Other') then raise exception 'Invalid payment mode.'; end if;
  select * into v_invoice from public.invoice_documents where id = p_invoice_id for update;
  if not found then raise exception 'Invoice not found.'; end if;
  if v_invoice.document_type <> 'Tax Invoice' then raise exception 'Only Tax Invoices can receive payment.'; end if;
  if v_invoice.status not in ('Issued','Partially Paid') then raise exception 'Only Issued or Partially Paid invoices can receive payment.'; end if;
  if p_amount > v_invoice.balance_amount then raise exception 'Receipt exceeds outstanding balance of %.', v_invoice.balance_amount;
  end if;
  insert into public.customer_payment_receipts(receipt_number,invoice_id,payment_date,payment_mode,amount,reference_number,notes,entered_by)
  values(p_receipt_number,p_invoice_id,p_payment_date,p_payment_mode,p_amount,p_reference_number,p_notes,p_entered_by)
  returning * into v_receipt;
  v_received := round(v_invoice.received_amount + p_amount, 2);
  v_balance := round(v_invoice.balance_amount - p_amount, 2);
  v_status := case when v_balance <= 0 then 'Paid' else 'Partially Paid' end;
  update public.invoice_documents set received_amount=v_received,balance_amount=greatest(v_balance,0),status=v_status,updated_at=now()
  where id=p_invoice_id;
  return jsonb_build_object('receipt',to_jsonb(v_receipt),'invoice_id',p_invoice_id,'received_amount',v_received,'balance_amount',greatest(v_balance,0),'status',v_status);
end;
$$;
revoke all on function public.record_customer_payment(uuid,text,date,text,numeric,text,text,uuid) from public, anon, authenticated;
grant execute on function public.record_customer_payment(uuid,text,date,text,numeric,text,text,uuid) to service_role;
grant all on public.customer_payment_receipts to service_role;