-- Restrict SECURITY DEFINER incentive batch approval to the trusted service role.
revoke all on function public.approve_incentive_batch(uuid, uuid) from public, anon, authenticated;
grant execute on function public.approve_incentive_batch(uuid, uuid) to service_role;
