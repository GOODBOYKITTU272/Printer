-- Security hardening for Supabase Security Advisor checks:
-- 1. Pin search_path on public.claim_next_print_job and restrict EXECUTE to service_role.
-- 2. Add explicit deny policies for anon/authenticated on all RLS-enabled tables
--    (service_role bypasses RLS; all app access runs server-side with service_role).

create or replace function public.claim_next_print_job(online_printers text[] default array['hp_m208dw', 'epson_l8050'])
returns setof public.print_jobs
language sql
set search_path = ''
as $$
  with next_job as (
    select id
    from public.print_jobs
    where status = 'queued'
      and target_printer = any(online_printers)
    order by created_at asc
    limit 1
    for update skip locked
  )
  update public.print_jobs p
  set
    status = 'printing',
    claimed_at = pg_catalog.now()
  from next_job
  where p.id = next_job.id
  returning p.*;
$$;

revoke all on function public.claim_next_print_job(text[]) from public, anon, authenticated;
grant execute on function public.claim_next_print_job(text[]) to service_role;

drop policy if exists "deny_non_service_access" on public.print_jobs;
create policy "deny_non_service_access"
  on public.print_jobs
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "deny_non_service_access" on public.otp_challenges;
create policy "deny_non_service_access"
  on public.otp_challenges
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "deny_non_service_access" on public.agent_state;
create policy "deny_non_service_access"
  on public.agent_state
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "deny_non_service_access" on public.employees_cache;
create policy "deny_non_service_access"
  on public.employees_cache
  for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "deny_non_service_access" on public.employees;
create policy "deny_non_service_access"
  on public.employees
  for all
  to anon, authenticated
  using (false)
  with check (false);
