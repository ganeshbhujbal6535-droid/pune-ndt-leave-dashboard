create table if not exists public.payroll_advance_recoveries (
  id uuid primary key default gen_random_uuid(),
  payroll_entry_id uuid not null references public.payroll_entries(id) on delete restrict,
  advance_id uuid not null references public.employee_advances(id) on delete restrict,
  employee_id uuid not null references public.employees(id) on delete restrict,
  recovery_date date not null default current_date,
  amount numeric(12,2) not null check (amount > 0),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (payroll_entry_id, advance_id)
);
create index if not exists payroll_advance_recoveries_employee_idx
  on public.payroll_advance_recoveries(employee_id,recovery_date);
alter table public.payroll_advance_recoveries enable row level security;

create or replace function public.apply_payroll_advance_recoveries(p_period_id uuid, p_owner_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period public.payroll_periods%rowtype;
  v_entry record;
  v_advance record;
  v_remaining numeric(12,2);
  v_due numeric(12,2);
  v_take numeric(12,2);
  v_allocations jsonb := '[]'::jsonb;
begin
  select * into v_period from public.payroll_periods where id=p_period_id for update;
  if not found then raise exception 'Payroll period not found'; end if;
  if v_period.status <> 'Draft' then raise exception 'Only Draft payroll can be approved'; end if;
  if not exists(select 1 from public.payroll_entries where payroll_period_id=p_period_id) then
    raise exception 'No payroll entries exist for this month';
  end if;
  for v_entry in
    select id, employee_id, advance_recovery
    from public.payroll_entries
    where payroll_period_id=p_period_id
    order by employee_id
    for update
  loop
    v_due := coalesce(v_entry.advance_recovery,0);
    if v_due < 0 then raise exception 'Invalid advance recovery'; end if;
    if exists(select 1 from public.payroll_advance_recoveries where payroll_entry_id=v_entry.id) then
      raise exception 'Advance recovery already applied for payroll entry %', v_entry.id;
    end if;
    for v_advance in
      select id, amount, recovered_amount
      from public.employee_advances
      where employee_id=v_entry.employee_id
        and approved_by is not null
        and status in ('Open','Partially Recovered')
        and recovered_amount < amount
      order by advance_date, created_at, id
      for update
    loop
      exit when v_due <= 0;
      v_remaining := v_advance.amount - v_advance.recovered_amount;
      v_take := least(v_due,v_remaining);
      if v_take > 0 then
        insert into public.payroll_advance_recoveries
          (payroll_entry_id,advance_id,employee_id,recovery_date,amount,created_by)
        values (v_entry.id,v_advance.id,v_entry.employee_id,v_period.end_date,v_take,p_owner_id);
        update public.employee_advances
          set recovered_amount=recovered_amount+v_take,
              status=case when recovered_amount+v_take >= amount then 'Recovered' else 'Partially Recovered' end
          where id=v_advance.id;
        v_due := v_due-v_take;
        v_allocations := v_allocations || jsonb_build_array(jsonb_build_object(
          'payroll_entry_id',v_entry.id,'advance_id',v_advance.id,'amount',v_take));
      end if;
    end loop;
    if v_due > 0 then
      raise exception 'Advance recovery exceeds approved outstanding advances for employee % (short by %)',v_entry.employee_id,v_due;
    end if;
  end loop;
  update public.payroll_periods
  set status='Approved', approved_by=p_owner_id, approved_at=now()
  where id=p_period_id and status='Draft';
  return jsonb_build_object('approved',true,'allocations',v_allocations);
end;
$$;
revoke all on function public.apply_payroll_advance_recoveries(uuid,uuid) from public, anon, authenticated;
grant execute on function public.apply_payroll_advance_recoveries(uuid,uuid) to service_role;
