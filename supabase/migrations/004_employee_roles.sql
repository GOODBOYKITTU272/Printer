-- Add role column to employees ('admin' for 4 office admins, 'user' for remaining employees)
alter table public.employees
  add column if not exists role text not null default 'user'
  check (role in ('admin', 'user'));
