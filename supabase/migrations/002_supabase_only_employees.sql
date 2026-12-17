-- Apply Wizz Print: Supabase-only Employees table (replaces Google Sheets)

create table if not exists public.employees (
  email text primary key,
  name text not null default '',
  employee_id text not null default '',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_employees_active
  on public.employees (active, email);

alter table public.employees enable row level security;

-- Migrate any cached rows if present
insert into public.employees (email, name, employee_id, active)
select email, coalesce(name, ''), coalesce(employee_id, ''), active
from public.employees_cache
on conflict (email) do nothing;
