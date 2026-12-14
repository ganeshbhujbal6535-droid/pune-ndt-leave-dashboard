-- Team incentives: support any team size and atomic batch approval.
alter table public.incentive_entries
  add column if not exists incentive_batch_id uuid;

create index if not exists incentive_entries_batch_idx
  on public.incentive_entries (incentive_batch_id)
  where incentive_batch_id is not null;

create or replace function public.approve_incentive_batch(
  p_batch_id uuid,
  p_approved_by uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
  v_updated integer;
begin
  if p_batch_id is null or p_approved_by is null then
    raise exception 'Batch and approver are required.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_batch_id::text, 0));

  select count(*) into v_count
  from public.incentive_entries
  where incentive_batch_id = p_batch_id;

  if v_count < 1 then
    raise exception 'Incentive batch not found.';
  end if;

  if exists (
    select 1 from public.incentive_entries
    where incentive_batch_id = p_batch_id
      and approval_status <> 'Draft'
  ) then
    raise exception 'All entries in this batch must be Draft before approval.';
  end if;

  update public.incentive_entries
  set approval_status = 'Approved',
      approved_by = p_approved_by,
      approved_at = now()
  where incentive_batch_id = p_batch_id
    and approval_status = 'Draft';

  get diagnostics v_updated = row_count;

  if v_updated <> v_count then
    raise exception 'Batch approval was incomplete; transaction rolled back.';
  end if;

  return jsonb_build_object('success', true, 'approved_count', v_updated);
end;
$$;

revoke all on function public.approve_incentive_batch(uuid, uuid) from public;
grant execute on function public.approve_incentive_batch(uuid, uuid) to service_role;
