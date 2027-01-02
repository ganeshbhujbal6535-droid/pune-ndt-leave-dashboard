-- PNS-015 prorated leave entitlement and future-year accrual rule.
-- Annual entitlement for calendar year Y is based on service months in Y-1.
-- Example: joining 22-Jul-2026 => 10.5 days credited for 2027; 21 for 2028.

create or replace function public.erp_decide_leave_request(
  p_request_id uuid,
  p_status text,
  p_approved_by uuid,
  p_approval_remarks text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_req public.leave_requests%rowtype;
  v_bal public.leave_balances%rowtype;
  v_year integer;
  v_days numeric;
  v_opening numeric;
  v_joining_date date;
  v_service_months numeric;
  v_credited_days numeric;
  v_updated public.leave_requests%rowtype;
begin
  if p_status not in ('Approved','Rejected') then
    raise exception 'Invalid leave decision.';
  end if;

  select * into v_req
  from public.leave_requests
  where id = p_request_id
  for update;

  if not found then raise exception 'Leave request not found.'; end if;
  if v_req.status <> 'Pending' then
    raise exception 'Only pending leave requests can be decided.';
  end if;

  if p_status = 'Approved' then
    select joining_date into v_joining_date
    from public.employees
    where id = v_req.employee_id;

    if v_joining_date is null then
      raise exception 'Employee joining date is required to calculate leave entitlement.';
    end if;

    for v_year in
      select distinct extract(year from d)::integer
      from generate_series(v_req.start_date::timestamp, v_req.end_date::timestamp, interval '1 day') as g(d)
      order by 1
    loop
      select count(*)::numeric into v_days
      from generate_series(v_req.start_date::timestamp, v_req.end_date::timestamp, interval '1 day') as g(d)
      where extract(year from d)::integer = v_year;

      -- Count service months in the preceding calendar year.
      v_service_months := greatest(
        0,
        least(
          12,
          12 - extract(month from v_joining_date)::numeric + 1
        )
      );
      if extract(year from v_joining_date)::integer < v_year - 1 then
        v_service_months := 12;
      elsif extract(year from v_joining_date)::integer > v_year - 1 then
        v_service_months := 0;
      end if;
      v_credited_days := round(21 * v_service_months / 12, 2);

      select coalesce(opening_days + credited_days + adjusted_days - used_days, 0)
      into v_opening
      from public.leave_balances
      where employee_id = v_req.employee_id
        and leave_type = 'Combined'
        and financial_year = (v_year - 1)::text
      limit 1;

      insert into public.leave_balances
        (employee_id, leave_type, financial_year, opening_days, credited_days, used_days, adjusted_days)
      values
        (v_req.employee_id, 'Combined', v_year::text, coalesce(v_opening, 0), v_credited_days, 0, 0)
      on conflict (employee_id, leave_type, financial_year) do nothing;

      select * into v_bal
      from public.leave_balances
      where employee_id = v_req.employee_id
        and leave_type = 'Combined'
        and financial_year = v_year::text
      for update;

      update public.leave_balances
      set used_days = used_days + v_days, updated_at = now()
      where id = v_bal.id;
    end loop;
  end if;

  update public.leave_requests
  set status = p_status, approved_by = p_approved_by,
      approved_at = now(), approval_remarks = p_approval_remarks, updated_at = now()
  where id = p_request_id
  returning * into v_updated;

  return jsonb_build_object('success', true, 'request', to_jsonb(v_updated));
end;
$function$;

-- Correct the already-created 2027 Combined credit for this employee only.
update public.leave_balances
set credited_days = 10.5, updated_at = now()
where employee_id = (select id from public.employees where employee_code = 'PNS-015')
  and leave_type = 'Combined'
  and financial_year = '2027'
  and credited_days = 21;
