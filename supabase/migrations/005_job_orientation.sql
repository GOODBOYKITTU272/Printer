-- Add orientation ('portrait' | 'landscape') to print_jobs
alter table public.print_jobs
  add column if not exists orientation text not null default 'portrait'
  check (orientation in ('portrait', 'landscape'));
