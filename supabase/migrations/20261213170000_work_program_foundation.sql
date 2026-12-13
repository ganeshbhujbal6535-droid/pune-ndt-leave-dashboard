-- Work Program foundation: multi-company, operator/team assignment and film stock in sheets.
create table if not exists public.work_programs (
  id uuid primary key default gen_random_uuid(),
  program_number text not null unique,
  program_date date not null default current_date,
  activity text not null,
  equipment_serial_number text not null,
  operator_mode text not null check (operator_mode in ('Single','Team')),
  status text not null default 'Draft' check (status in ('Draft','Assigned','In Progress','Completed','Cancelled')),
  remarks text,
  created_by uuid references auth.users(id) on delete set null,
  completed_by uuid references auth.users(id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.work_program_operators (
  id uuid primary key default gen_random_uuid(),
  work_program_id uuid not null references public.work_programs(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique(work_program_id, employee_id)
);
create table if not exists public.work_program_film_lines (
  id uuid primary key default gen_random_uuid(),
  work_program_id uuid not null references public.work_programs(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete restrict,
  film_size text not null,
  planned_quantity integer not null check (planned_quantity > 0),
  exposed_quantity integer not null default 0 check (exposed_quantity >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(work_program_id, customer_id, film_size),
  check (exposed_quantity <= planned_quantity)
);
create table if not exists public.film_stock_items (
  id uuid primary key default gen_random_uuid(),
  film_size text not null unique,
  sheets_per_packet integer not null default 100 check (sheets_per_packet > 0),
  opening_sheets integer not null default 0 check (opening_sheets >= 0),
  reorder_sheets integer not null default 0 check (reorder_sheets >= 0),
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.film_stock_movements (
  id uuid primary key default gen_random_uuid(),
  film_stock_item_id uuid not null references public.film_stock_items(id) on delete restrict,
  work_program_id uuid references public.work_programs(id) on delete restrict,
  movement_type text not null check (movement_type in ('Receipt','Exposure Issue','Adjustment In','Adjustment Out')),
  quantity_sheets integer not null check (quantity_sheets > 0),
  movement_date date not null default current_date,
  remarks text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists work_programs_date_idx on public.work_programs(program_date desc);
create index if not exists work_program_film_lines_customer_idx on public.work_program_film_lines(customer_id);
create index if not exists film_stock_movements_item_date_idx on public.film_stock_movements(film_stock_item_id,movement_date desc);
alter table public.work_programs enable row level security;
alter table public.work_program_operators enable row level security;
alter table public.work_program_film_lines enable row level security;
alter table public.film_stock_items enable row level security;
alter table public.film_stock_movements enable row level security;

create or replace function public.erp_complete_work_program(p_program_id uuid, p_owner_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_program public.work_programs%rowtype;
  v_line record;
  v_stock public.film_stock_items%rowtype;
  v_sheets integer;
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
  for v_line in
    select l.*, c.customer_name from public.work_program_film_lines l
    join public.customers c on c.id=l.customer_id
    where l.work_program_id=p_program_id and l.exposed_quantity>0
  loop
    select * into v_stock from public.film_stock_items
      where film_size=v_line.film_size and is_active=true for update;
    if not found then raise exception 'Film stock item missing for size %.',v_line.film_size; end if;
    v_sheets := v_line.exposed_quantity;
    if (select opening_sheets from public.film_stock_items where id=v_stock.id)
       + coalesce((select sum(case when movement_type in ('Receipt','Adjustment In') then quantity_sheets else -quantity_sheets end)
          from public.film_stock_movements where film_stock_item_id=v_stock.id),0) < v_sheets then
      raise exception 'Insufficient stock for film size %. Required % sheets.',v_line.film_size,v_sheets;
    end if;
    insert into public.film_stock_movements(film_stock_item_id,work_program_id,movement_type,quantity_sheets,movement_date,remarks,created_by)
    values(v_stock.id,p_program_id,'Exposure Issue',v_sheets,v_program.program_date,
      'Company: '||v_line.customer_name||'; exposed film consumption',p_owner_id);
  end loop;
  update public.work_programs set status='Completed',completed_by=p_owner_id,completed_at=now(),updated_at=now()
   where id=p_program_id;
  return jsonb_build_object('success',true,'program_id',p_program_id,'status','Completed');
end;
$$;

revoke all on function public.erp_complete_work_program(uuid, uuid) from public;
revoke all on function public.erp_complete_work_program(uuid, uuid) from anon, authenticated;
grant execute on function public.erp_complete_work_program(uuid, uuid) to service_role;
