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
  v_fy_start integer;
  v_fy text;
  v_entitlement numeric;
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

  if p_status = 'Approved' and v_req.leave_type <> 'Emergency' then
    v_fy_start := case when extract(month from v_req.start_date) >= 4
      then extract(year from v_req.start_date)::integer
      else extract(year from v_req.start_date)::integer - 1 end;
    v_fy := v_fy_start::text || '-' || right((v_fy_start + 1)::text, 2);
    v_entitlement := case v_req.leave_type when 'CL' then 12 when 'SL' then 6 when 'EL' then 13 else null end;
    if v_entitlement is null then raise exception 'Invalid leave type.'; end if;

    insert into public.leave_balances
      (employee_id, leave_type, financial_year, opening_days, credited_days, used_days, adjusted_days)
    values (v_req.employee_id, v_req.leave_type, v_fy, 0, v_entitlement, 0, 0)
    on conflict (employee_id, leave_type, financial_year) do nothing;

    select * into v_bal from public.leave_balances
    where employee_id = v_req.employee_id
      and leave_type = v_req.leave_type
      and financial_year = v_fy
    for update;

    -- Leave balance checking is intentionally disabled per company policy.
    -- Usage is still recorded and may exceed the credited entitlement.
    update public.leave_balances
    set used_days = used_days + v_req.total_days, updated_at = now()
    where id = v_bal.id;
  end if;

  update public.leave_requests
  set status = p_status, approved_by = p_approved_by,
      approved_at = now(), approval_remarks = p_approval_remarks, updated_at = now()
  where id = p_request_id
  returning * into v_updated;

  return jsonb_build_object('success', true, 'request', to_jsonb(v_updated));
end;
$function$;
