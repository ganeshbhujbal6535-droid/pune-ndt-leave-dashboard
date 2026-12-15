-- Keep payslip numbering and advance recovery inside one atomic payroll approval transaction.
create or replace function public.apply_payroll_advance_recoveries(p_period_id uuid, p_owner_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_period public.payroll_periods%rowtype;
  v_entry record;
  v_advance record;
  v_remaining numeric(12,2);
  v_due numeric(12,2);
  v_take numeric(12,2);
  v_allocations jsonb := '[]'::jsonb;
  v_month text;
  v_pay_year integer;
  v_pay_month integer;
  v_fy_start integer;
  v_financial_year text;
  v_employee_code text;
  v_payslip_number text;
begin
  select * into v_period from public.payroll_periods where id=p_period_id for update;
  if not found then raise exception 'Payroll period not found'; end if;
  if v_period.status <> 'Draft' then raise exception 'Only Draft payroll can be approved'; end if;
  if not exists(select 1 from public.payroll_entries where payroll_period_id=p_period_id) then
    raise exception 'No payroll entries exist for this month';
  end if;

  v_month := v_period.period_name;
  if length(v_month) <> 7 or substring(v_month,5,1) <> '-' or translate(substring(v_month,1,4) || substring(v_month,6,2),'0123456789','') <> '' then
    raise exception 'Invalid payroll period name';
  end if;
  v_pay_month := split_part(v_month,'-',2)::integer;
  if v_pay_month < 1 or v_pay_month > 12 then raise exception 'Invalid payroll period month'; end if;
  v_fy_start := case when v_pay_month >= 4 then v_pay_year else v_pay_year-1 end;
  v_financial_year := v_fy_start::text || '-' || right((v_fy_start+1)::text,2);

  for v_entry in
    select pe.id, pe.employee_id, pe.advance_recovery, e.employee_code
    from public.payroll_entries pe
    left join public.employees e on e.id=pe.employee_id
    where pe.payroll_period_id=p_period_id
    order by pe.employee_id
    for update of pe
  loop
    v_employee_code := coalesce(nullif(v_entry.employee_code,''),left(v_entry.employee_id::text,8));
    v_payslip_number := 'PNS/PS/' || v_financial_year || '/' || replace(v_month,'-','') || '/' || v_employee_code;
    update public.payroll_entries set payslip_number=v_payslip_number where id=v_entry.id;

    v_due := coalesce(v_entry.advance_recovery,0);
    if v_due < 0 then raise exception 'Invalid advance recovery'; end if;
    if exists(select 1 from public.payroll_advance_recoveries where payroll_entry_id=v_entry.id) then
      raise exception 'Advance recovery already applied for payroll entry %',v_entry.id;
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
      v_remaining := v_advance.amount-v_advance.recovered_amount;
      v_take := least(v_due,v_remaining);
      if v_take > 0 then
        insert into public.payroll_advance_recoveries
          (payroll_entry_id,advance_id,employee_id,recovery_date,amount,created_by)
        values(v_entry.id,v_advance.id,v_entry.employee_id,v_period.end_date,v_take,p_owner_id);
        update public.employee_advances
          set recovered_amount=recovered_amount+v_take,
              status=case when recovered_amount+v_take>=amount then 'Recovered' else 'Partially Recovered' end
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
  set status='Approved',approved_by=p_owner_id,approved_at=now()
  where id=p_period_id and status='Draft';
  return jsonb_build_object('approved',true,'allocations',v_allocations);
end;
$function$;
 then raise exception 'Invalid payroll period name'; end if;
  v_pay_year := split_part(v_month,'-',1)::integer;
  v_pay_month := split_part(v_month,'-',2)::integer;
  if v_pay_month < 1 or v_pay_month > 12 then raise exception 'Invalid payroll period month'; end if;
  v_fy_start := case when v_pay_month >= 4 then v_pay_year else v_pay_year-1 end;
  v_financial_year := v_fy_start::text || '-' || right((v_fy_start+1)::text,2);

  for v_entry in
    select pe.id, pe.employee_id, pe.advance_recovery, e.employee_code
    from public.payroll_entries pe
    left join public.employees e on e.id=pe.employee_id
    where pe.payroll_period_id=p_period_id
    order by pe.employee_id
    for update of pe
  loop
    v_employee_code := coalesce(nullif(v_entry.employee_code,''),left(v_entry.employee_id::text,8));
    v_payslip_number := 'PNS/PS/' || v_financial_year || '/' || replace(v_month,'-','') || '/' || v_employee_code;
    update public.payroll_entries set payslip_number=v_payslip_number where id=v_entry.id;

    v_due := coalesce(v_entry.advance_recovery,0);
    if v_due < 0 then raise exception 'Invalid advance recovery'; end if;
    if exists(select 1 from public.payroll_advance_recoveries where payroll_entry_id=v_entry.id) then
      raise exception 'Advance recovery already applied for payroll entry %',v_entry.id;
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
      v_remaining := v_advance.amount-v_advance.recovered_amount;
      v_take := least(v_due,v_remaining);
      if v_take > 0 then
        insert into public.payroll_advance_recoveries
          (payroll_entry_id,advance_id,employee_id,recovery_date,amount,created_by)
        values(v_entry.id,v_advance.id,v_entry.employee_id,v_period.end_date,v_take,p_owner_id);
        update public.employee_advances
          set recovered_amount=recovered_amount+v_take,
              status=case when recovered_amount+v_take>=amount then 'Recovered' else 'Partially Recovered' end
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
  set status='Approved',approved_by=p_owner_id,approved_at=now()
  where id=p_period_id and status='Draft';
  return jsonb_build_object('approved',true,'allocations',v_allocations);
end;
$function$;
