-- Apply after migration 009 and a verified restorable backup.
-- Atomically transfer unposted daily incentive entries into a draft payroll.
alter table public.pns_incentive_entries
 add column if not exists applied_payroll_run_id uuid references public.payroll_runs(id) on delete restrict,
 add column if not exists applied_at timestamptz;
create index if not exists pns_incentive_entries_unapplied_idx
 on public.pns_incentive_entries(exposure_date,applied_payroll_run_id);
create or replace function public.pns_apply_incentives_to_payroll(p_run_id uuid,p_actor uuid)
returns jsonb language plpgsql security definer set search_path=public as $$
declare v_run public.payroll_runs%rowtype; v_entry public.pns_incentive_entries%rowtype;
 v_person jsonb; v_employee_id text; v_amount numeric; v_updated integer;
 v_entries integer:=0; v_total numeric:=0; v_people integer:=0;
begin
 select * into v_run from public.payroll_runs where id=p_run_id for update;
 if not found then raise exception 'Payroll run not found'; end if;
 if v_run.status<>'draft' then raise exception 'Only draft payroll can receive incentives'; end if;
 for v_entry in
   select * from public.pns_incentive_entries
   where applied_payroll_run_id is null
     and exposure_date between v_run.period_start and v_run.period_end
   order by exposure_date,created_at
   for update
 loop
   for v_person in select value from jsonb_array_elements(v_entry.calculation_snapshot->'employees')
   loop
     v_employee_id:=v_person->>'employee_id';
     v_amount:=coalesce((v_person->>'amount')::numeric,0);
     if v_employee_id is null or v_amount<0 then raise exception 'Invalid employee incentive snapshot'; end if;
     update public.payroll_items
       set incentive=incentive+v_amount,
           gross_pay=gross_pay+v_amount,
           net_pay=net_pay+v_amount,
           updated_at=now()
       where payroll_run_id=p_run_id and employee_id=v_employee_id;
     get diagnostics v_updated=row_count;
     if v_updated<>1 then raise exception 'Payroll row missing for employee %',v_employee_id; end if;
     v_people:=v_people+1;
   end loop;
   update public.pns_incentive_entries
     set applied_payroll_run_id=p_run_id,applied_at=now()
     where id=v_entry.id and applied_payroll_run_id is null;
   if not found then raise exception 'Incentive entry was already applied'; end if;
   v_entries:=v_entries+1; v_total:=v_total+v_entry.total_incentive;
 end loop;
 if v_entries>0 then
   insert into public.payroll_audit_log(payroll_run_id,action,new_values,changed_by)
   values(p_run_id,'item_updated',jsonb_build_object('source','film_incentives','entry_count',v_entries,'employee_rows',v_people,'total_incentive',v_total),p_actor);
 end if;
 return jsonb_build_object('entries_applied',v_entries,'employee_rows_updated',v_people,'total_incentive',v_total);
end; $$;
revoke all on function public.pns_apply_incentives_to_payroll(uuid,uuid) from public,anon,authenticated;
grant execute on function public.pns_apply_incentives_to_payroll(uuid,uuid) to service_role;
