create table if not exists public.payroll_payment_transactions (
 id uuid primary key default gen_random_uuid(),
 payroll_entry_id uuid not null references public.payroll_entries(id) on delete restrict,
 payment_date date not null default current_date,
 amount numeric(12,2) not null check(amount>0),
 payment_mode text not null check(payment_mode in ('Bank Transfer','NEFT','RTGS','IMPS','UPI','Cheque','Cash','Other')),
 bank_reference text,
 bank_name text,
 remarks text,
 entered_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create index if not exists payroll_payment_transactions_entry_idx on public.payroll_payment_transactions(payroll_entry_id,payment_date);
alter table public.payroll_payment_transactions enable row level security;

create or replace function public.record_payroll_payment(
 p_payroll_entry_id uuid,p_payment_date date,p_amount numeric,p_payment_mode text,
 p_bank_reference text,p_bank_name text,p_remarks text,p_owner_id uuid
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
 v_entry public.payroll_entries%rowtype;
 v_period public.payroll_periods%rowtype;
 v_paid numeric(12,2);
 v_remaining numeric(12,2);
 v_tx public.payroll_payment_transactions%rowtype;
begin
 select * into v_entry from public.payroll_entries where id=p_payroll_entry_id for update;
 if not found then raise exception 'Payroll entry not found'; end if;
 select * into v_period from public.payroll_periods where id=v_entry.payroll_period_id;
 if v_period.status not in ('Approved','Paid','Closed') then raise exception 'Payroll must be approved before payment'; end if;
 if p_amount is null or p_amount<=0 then raise exception 'Payment amount must be greater than zero'; end if;
 if p_payment_mode not in ('Bank Transfer','NEFT','RTGS','IMPS','UPI','Cheque','Cash','Other') then raise exception 'Invalid payment mode'; end if;
 select coalesce(sum(amount),0) into v_paid from public.payroll_payment_transactions where payroll_entry_id=p_payroll_entry_id;
 v_remaining := v_entry.net_amount-v_paid;
 if p_amount>v_remaining then raise exception 'Payment exceeds outstanding balance %',v_remaining; end if;
 insert into public.payroll_payment_transactions(payroll_entry_id,payment_date,amount,payment_mode,bank_reference,bank_name,remarks,entered_by)
 values(p_payroll_entry_id,p_payment_date,p_amount,p_payment_mode,nullif(trim(p_bank_reference),''),nullif(trim(p_bank_name),''),nullif(trim(p_remarks),''),p_owner_id)
 returning * into v_tx;
 v_paid:=v_paid+p_amount;
 update public.payroll_entries set payment_status=case when v_paid>=net_amount then 'Paid' else 'Pending' end where id=p_payroll_entry_id;
 return jsonb_build_object('transaction',to_jsonb(v_tx),'paid_total',v_paid,'outstanding',v_entry.net_amount-v_paid,
   'payment_status',case when v_paid>=v_entry.net_amount then 'Paid' else 'Pending' end);
end; $$;
revoke all on function public.record_payroll_payment(uuid,date,numeric,text,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.record_payroll_payment(uuid,date,numeric,text,text,text,text,uuid) to service_role;