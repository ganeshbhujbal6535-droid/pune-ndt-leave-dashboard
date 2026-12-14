-- Raw-film stock tracked in square inches. One incoming 12x15 sheet = 180 sq in.
alter table public.film_stock_items
  add column if not exists opening_area_sq_in numeric(14,2) not null default 0 check (opening_area_sq_in >= 0),
  add column if not exists reorder_area_sq_in numeric(14,2) not null default 0 check (reorder_area_sq_in >= 0);
alter table public.film_stock_movements
  add column if not exists quantity_area_sq_in numeric(14,2) not null default 0 check (quantity_area_sq_in >= 0);

create or replace function public.erp_complete_work_program(p_program_id uuid, p_owner_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_program public.work_programs%rowtype;
  v_line record;
  v_raw public.film_stock_items%rowtype;
  v_size text[];
  v_width numeric(10,2);
  v_height numeric(10,2);
  v_area numeric(14,2);
  v_required numeric(14,2);
  v_balance numeric(14,2);
begin
  select * into v_program from public.work_programs where id=p_program_id for update;
  if not found then raise exception 'Work Program not found.'; end if;
  if v_program.status='Completed' then raise exception 'Work Program is already completed.'; end if;
  if v_program.status='Cancelled' then raise exception 'Cancelled Work Program cannot be completed.'; end if;
  if not exists(select 1 from public.work_program_operators where work_program_id=p_program_id) then
    raise exception 'Assign at least one operator.';
  end if;
  if (v_program.operator_mode='Single' and (select count(*) from public.work_program_operators where work_program_id=p_program_id)<>1)
     or (v_program.operator_mode='Team' and (select count(*) from public.work_program_operators where work_program_id=p_program_id)<2) then
    raise exception 'Operator count does not match Single / Team mode.';
  end if;
  if not exists(select 1 from public.work_program_film_lines where work_program_id=p_program_id and exposed_quantity>0) then
    raise exception 'Enter exposed film quantity before completing.';
  end if;
  select * into v_raw from public.film_stock_items
   where lower(regexp_replace(film_size, '[^0-9x]', '', 'g'))='12x15' and is_active=true
   for update;
  if not found then raise exception 'Create Raw Film Stock item 12" x 15" before completing Work Programs.'; end if;

  for v_line in
    select l.*, c.customer_name from public.work_program_film_lines l
    join public.customers c on c.id=l.customer_id
    where l.work_program_id=p_program_id and l.exposed_quantity>0
  loop
    v_size := regexp_match(lower(replace(v_line.film_size, '"', '')), '^[[:space:]]*([0-9]+[.]?[0-9]*)[[:space:]]*x[[:space:]]*([0-9]+[.]?[0-9]*)[[:space:]]*
    if v_size is null then raise exception 'Invalid Film Size %. Use format width x length, e.g. 3 x 5.',v_line.film_size; end if;
    v_width := v_size[1]::numeric;
    v_height := v_size[2]::numeric;
    v_area := v_width * v_height;
    v_required := v_area * v_line.exposed_quantity;
    select opening_area_sq_in + coalesce(sum(quantity_area_sq_in),0)
      into v_balance
      from public.film_stock_movements
      where film_stock_item_id=v_raw.id
        and movement_type in ('Receipt','Adjustment In');
    v_balance := coalesce(v_raw.opening_area_sq_in,0)
      + coalesce((select sum(case when movement_type in ('Receipt','Adjustment In') then quantity_area_sq_in else -quantity_area_sq_in end)
        from public.film_stock_movements where film_stock_item_id=v_raw.id),0);
    if v_balance < v_required then
      raise exception 'Insufficient Raw Film Stock. Required % sq.in for % pieces of %, available % sq.in.',v_required,v_line.exposed_quantity,v_line.film_size,v_balance;
    end if;
    insert into public.film_stock_movements(film_stock_item_id,work_program_id,movement_type,quantity_sheets,quantity_area_sq_in,movement_date,remarks,created_by)
    values(v_raw.id,p_program_id,'Exposure Issue',greatest(1,ceil(v_required/180)::integer),v_required,v_program.program_date,
      'Company: '||v_line.customer_name||'; '||v_line.exposed_quantity||' pieces of '||v_line.film_size||'; area consumption',p_owner_id);
  end loop;
  update public.work_programs set status='Completed',completed_by=p_owner_id,completed_at=now(),updated_at=now()
   where id=p_program_id;
  return jsonb_build_object('success',true,'program_id',p_program_id,'status','Completed');
end;
$$;
revoke all on function public.erp_complete_work_program(uuid, uuid) from public, anon, authenticated;
grant execute on function public.erp_complete_work_program(uuid, uuid) to service_role;
);
    if v_size is null then raise exception 'Invalid Film Size %. Use format width x length, e.g. 3 x 5.',v_line.film_size; end if;
    v_width := v_size[1]::numeric;
    v_height := v_size[2]::numeric;
    v_area := v_width * v_height;
    v_required := v_area * v_line.exposed_quantity;
    select opening_area_sq_in + coalesce(sum(quantity_area_sq_in),0)
      into v_balance
      from public.film_stock_movements
      where film_stock_item_id=v_raw.id
        and movement_type in ('Receipt','Adjustment In');
    v_balance := coalesce(v_raw.opening_area_sq_in,0)
      + coalesce((select sum(case when movement_type in ('Receipt','Adjustment In') then quantity_area_sq_in else -quantity_area_sq_in end)
        from public.film_stock_movements where film_stock_item_id=v_raw.id),0);
    if v_balance < v_required then
      raise exception 'Insufficient Raw Film Stock. Required % sq.in for % pieces of %, available % sq.in.',v_required,v_line.exposed_quantity,v_line.film_size,v_balance;
    end if;
    insert into public.film_stock_movements(film_stock_item_id,work_program_id,movement_type,quantity_sheets,quantity_area_sq_in,movement_date,remarks,created_by)
    values(v_raw.id,p_program_id,'Exposure Issue',greatest(1,ceil(v_required/180)::integer),v_required,v_program.program_date,
      'Company: '||v_line.customer_name||'; '||v_line.exposed_quantity||' pieces of '||v_line.film_size||'; area consumption',p_owner_id);
  end loop;
  update public.work_programs set status='Completed',completed_by=p_owner_id,completed_at=now(),updated_at=now()
   where id=p_program_id;
  return jsonb_build_object('success',true,'program_id',p_program_id,'status','Completed');
end;
$$;
revoke all on function public.erp_complete_work_program(uuid, uuid) from public, anon, authenticated;
grant execute on function public.erp_complete_work_program(uuid, uuid) to service_role;
