-- Owner-controlled leave encashment request and approval workflow.
create or replace function public.erp_create_leave_encashment(
  p_employee_code text, p_financial_year text, p_days numeric, p_requested_by uuid, p_remarks text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_emp public.employees%rowtype; v_bal public.leave_balances%rowtype; v_available numeric; v_id uuid;
begin
  if p_days is null or p_days <= 0 then raise exception 'Encashment days must be greater than zero.'; end if;
  select * into v_emp from public.employees where employee_code=p_employee_code and is_active=true;
  if not found then raise exception 'Active employee not found.'; end if;
  if coalesce(v_emp.basic_salary,0) <= 0 then raise exception 'Basic salary must be configured before encashment.'; end if;
  select * into v_bal from public.leave_balances
    where employee_id=v_emp.id and leave_type='Combined' and financial_year=p_financial_year for update;
  if not found then raise exception 'Leave balance not found for selected year.'; end if;
  v_available := coalesce(v_bal.opening_days,0)+coalesce(v_bal.credited_days,0)+coalesce(v_bal.adjusted_days,0)-coalesce(v_bal.used_days,0);
  if v_available <= 30 then raise exception 'Encashment is eligible only when leave balance exceeds 30 days.'; end if;
  if p_days > v_available-30 then raise exception 'Encashment days exceed the balance above 30 days.'; end if;
  insert into public.leave_encashments(employee_id,financial_year,encashment_days,basic_salary,requested_by,remarks)
    values(v_emp.id,p_financial_year,p_days,v_emp.basic_salary,p_requested_by,nullif(trim(p_remarks),'')) returning id into v_id;
  return jsonb_build_object('success',true,'id',v_id,'available_days',v_available,'eligible_days',v_available-30);
end $$;

create or replace function public.erp_decide_leave_encashment(
  p_id uuid, p_status text, p_reviewed_by uuid, p_remarks text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare v_req public.leave_encashments%rowtype; v_bal public.leave_balances%rowtype; v_available numeric;
begin
  if p_status not in ('Approved','Rejected') then raise exception 'Invalid encashment decision.'; end if;
  select * into v_req from public.leave_encashments where id=p_id for update;
  if not found then raise exception 'Encashment request not found.'; end if;
  if v_req.status <> 'Pending' then raise exception 'Only pending requests can be decided.'; end if;
  if p_status='Approved' then
    select * into v_bal from public.leave_balances
      where employee_id=v_req.employee_id and leave_type='Combined' and financial_year=v_req.financial_year for update;
    if not found then raise exception 'Leave balance not found.'; end if;
    v_available := coalesce(v_bal.opening_days,0)+coalesce(v_bal.credited_days,0)+coalesce(v_bal.adjusted_days,0)-coalesce(v_bal.used_days,0);
    if v_req.encashment_days > v_available-30 then raise exception 'Eligible balance changed; refresh and submit again.'; end if;
    update public.leave_balances set used_days=used_days+v_req.encashment_days,updated_at=now() where id=v_bal.id;
  end if;
  update public.leave_encashments set status=p_status,reviewed_by=p_reviewed_by,reviewed_at=now(),
    remarks=coalesce(nullif(trim(p_remarks),''),remarks),updated_at=now() where id=p_id returning * into v_req;
  return jsonb_build_object('success',true,'request',to_jsonb(v_req));
end $$;
