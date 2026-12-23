-- Fix owner-approved actual quantity Film Stock deduction balance calculation.
-- Keep the existing owner-only RPC/service-role execution boundary.
create or replace function public.approve_work_actual_and_deduct_stock(
  p_submission_id uuid,
  p_actual_quantity integer,
  p_reshoot_quantity integer,
  p_approved_by uuid,
  p_owner_remarks text
) returns jsonb
language plpgsql
security definer
set search_path=public
as $$
declare
  v_submission public.work_program_actual_submissions%rowtype;
  v_line public.work_program_film_lines%rowtype;
  v_program public.work_programs%rowtype;
  v_size_match text[];
  v_area_per_film numeric;
  v_total_area numeric := 0;
  v_remaining numeric := 0;
  v_available numeric;
  v_allocate numeric;
  v_stock public.film_stock_items%rowtype;
  v_existing_area numeric;
  v_marker text := 'Actual approval deduction for submission: '||p_submission_id::text;
  v_old_quantity integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_submission_id::text,0));

  select * into v_submission
  from public.work_program_actual_submissions
  where id=p_submission_id for update;
  if not found then raise exception 'Actual Quantity submission not found'; end if;

  select * into v_line
  from public.work_program_film_lines
  where id=v_submission.film_line_id for update;
  if not found then raise exception 'Related film line not found'; end if;

  select * into v_program
  from public.work_programs
  where id=v_submission.work_program_id;
  if not found then raise exception 'Related Work Program not found'; end if;

  if p_actual_quantity is null or p_actual_quantity<0 then
    raise exception 'Actual Quantity must be a non-negative whole number';
  end if;
  if p_reshoot_quantity is null or p_reshoot_quantity<0 then
    raise exception 'Reshoot Quantity must be a non-negative whole number';
  end if;
  if p_actual_quantity>v_line.planned_quantity then
    raise exception 'Actual Quantity cannot exceed planned film quantity';
  end if;

  select coalesce(sum(quantity_area_sq_in),0)
  into v_existing_area
  from public.film_stock_movements
  where movement_type='Adjustment Out' and remarks like v_marker||'%';

  if v_existing_area>0 or (v_submission.status='Approved' and p_actual_quantity=v_submission.actual_quantity and p_actual_quantity=0) then
    if v_submission.actual_quantity<>p_actual_quantity then
      raise exception 'This submission was already approved and stock deducted. Quantity edits require a stock reversal workflow.';
    end if;
    return jsonb_build_object('success',true,'already_deducted',true,'submission',to_jsonb(v_submission));
  end if;

  if v_program.operator_mode in ('Single','Team') and p_actual_quantity>0 then
    v_size_match:=regexp_match(lower(coalesce(v_line.film_size,'')),'([0-9]+([.][0-9]+)?)\s*["]?[[:space:]]*[x×]\s*([0-9]+([.][0-9]+)?)');
    if v_size_match is null then
      raise exception 'Film size format is not recognized. Use dimensions such as 3x5 or 3"x5".';
    end if;
    v_area_per_film:=v_size_match[1]::numeric*v_size_match[3]::numeric;
    v_total_area:=v_area_per_film*p_actual_quantity;
    v_remaining:=v_total_area;

    for v_stock in
      select * from public.film_stock_items
      where is_active=true
      order by created_at,id
      for update
    loop
      -- Align stock availability with the Owner Stock Management ledger:
      -- opening stock (area or raw 12x15 sheets), receipts, returns and adjustment-ins,
      -- minus adjustment-outs. Support legacy sheet quantities where area is null.
      select greatest(
        0,
        coalesce(v_stock.opening_area_sq_in,coalesce(v_stock.opening_sheets,0)*180)
        + coalesce(sum(case
            when movement_type in ('Receipt','Return','Adjustment In')
              then coalesce(quantity_area_sq_in,coalesce(quantity_sheets,0)*180)
            else 0 end),0)
        - coalesce(sum(case
            when movement_type='Adjustment Out'
              then coalesce(quantity_area_sq_in,coalesce(quantity_sheets,0)*180)
            else 0 end),0)
      )
      into v_available
      from public.film_stock_movements
      where film_stock_item_id=v_stock.id;

      if v_available>0 then
        v_allocate:=least(v_available,v_remaining);
        if v_allocate>0 then
          insert into public.film_stock_movements(
            film_stock_item_id,work_program_id,movement_type,quantity_sheets,
            movement_date,remarks,created_by,quantity_area_sq_in,film_size_snapshot
          )
          values(
            v_stock.id,v_submission.work_program_id,'Adjustment Out',1,current_date,
            v_marker||' | RT film size '||v_line.film_size||' | Actual qty '||p_actual_quantity,
            p_approved_by,v_allocate,v_line.film_size
          );
          v_remaining:=v_remaining-v_allocate;
        end if;
      end if;
      exit when v_remaining<=0;
    end loop;

    if v_remaining>0 then
      raise exception 'Insufficient Film Stock. Required % sq.in; shortage % sq.in.',v_total_area,v_remaining;
    end if;
  end if;

  v_old_quantity:=v_submission.actual_quantity;
  update public.work_program_actual_submissions
  set actual_quantity=p_actual_quantity,reshoot_quantity=p_reshoot_quantity,
      status='Approved',approved_by=p_approved_by,approved_at=now(),
      owner_remarks=p_owner_remarks,updated_at=now()
  where id=p_submission_id returning * into v_submission;

  update public.work_program_film_lines
  set exposed_quantity=p_actual_quantity,updated_at=now()
  where id=v_line.id;

  insert into public.work_program_actual_audit(
    submission_id,old_quantity,new_quantity,changed_by_user_id,change_source,note
  )
  values(p_submission_id,v_old_quantity,p_actual_quantity,p_approved_by,'Approval',p_owner_remarks);

  return jsonb_build_object(
    'success',true,'already_deducted',false,
    'deducted_area_sq_in',v_total_area,'submission',to_jsonb(v_submission)
  );
end;
$$;

revoke all on function public.approve_work_actual_and_deduct_stock(uuid,integer,integer,uuid,text) from public,anon,authenticated;
grant execute on function public.approve_work_actual_and_deduct_stock(uuid,integer,integer,uuid,text) to service_role;
