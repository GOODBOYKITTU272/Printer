-- Migration 007: Print decision tracking, sheets, cost estimates, and reporting indexes

alter table public.print_jobs
  add column if not exists request_reason text,
  add column if not exists decision_by text,
  add column if not exists decision_at timestamptz,
  add column if not exists decision_type text,
  add column if not exists sheet_count integer,
  add column if not exists estimated_cost_paise integer;

alter table public.print_jobs
  drop constraint if exists print_jobs_decision_type_check;

alter table public.print_jobs
  add constraint print_jobs_decision_type_check
  check (decision_type is null or decision_type in ('approved', 'rejected', 'cancelled'));

create index if not exists idx_print_jobs_completed_at
  on public.print_jobs (completed_at desc);

create index if not exists idx_print_jobs_status_completed
  on public.print_jobs (status, completed_at desc);

create index if not exists idx_print_jobs_employee_completed
  on public.print_jobs (employee_email, completed_at desc);

-- Prevent claiming expired jobs in claim_next_print_job
create or replace function public.claim_next_print_job(online_printers text[] default array['hp_m208dw', 'epson_l8050'])
returns setof public.print_jobs
language sql
set search_path = ''
as $$
  with next_job as (
    select id
    from public.print_jobs
    where status = 'queued'
      and expires_at > pg_catalog.now()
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
