-- Migration 008: Office operations (shift checklists, printer issues, audit logs, cost settings)

create table if not exists public.shift_checklists (
  id uuid primary key default gen_random_uuid(),
  operator_email text not null references public.employees(email),
  shift_date date not null,
  shift text not null check (shift in ('morning', 'night')),
  hp_checked boolean not null default false,
  epson_checked boolean not null default false,
  paper_checked boolean not null default false,
  consumables_checked boolean not null default false,
  notes text not null default '',
  submitted_at timestamptz not null default now(),
  constraint uq_shift_checklist_operator_date_shift unique (operator_email, shift_date, shift)
);

create index if not exists idx_shift_checklists_date
  on public.shift_checklists (shift_date desc, shift);

create table if not exists public.printer_issues (
  id uuid primary key default gen_random_uuid(),
  reported_by text not null,
  printer_id text not null check (printer_id in ('hp_m208dw', 'epson_l8050', 'general')),
  issue_type text not null check (issue_type in ('paper_out', 'ink_low', 'toner_low', 'jam', 'offline', 'other')),
  description text not null,
  status text not null default 'open' check (status in ('open', 'acknowledged', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_by text,
  resolved_at timestamptz
);

create index if not exists idx_printer_issues_status_created
  on public.printer_issues (status, created_at desc);

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_email text not null,
  actor_role text not null,
  action text not null,
  target_type text not null,
  target_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_audit_logs_created
  on public.admin_audit_logs (created_at desc);

create table if not exists public.print_settings (
  id integer primary key default 1 check (id = 1),
  bw_cost_paise integer not null default 75,
  color_cost_paise integer not null default 350,
  paper_sheet_paise integer not null default 40,
  updated_by text,
  updated_at timestamptz not null default now()
);

insert into public.print_settings (id, bw_cost_paise, color_cost_paise, paper_sheet_paise)
values (1, 75, 350, 40)
on conflict (id) do nothing;

alter table public.shift_checklists enable row level security;
alter table public.printer_issues enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.print_settings enable row level security;

drop policy if exists "deny_non_service_access" on public.shift_checklists;
create policy "deny_non_service_access"
  on public.shift_checklists
  for all to anon, authenticated
  using (false) with check (false);

drop policy if exists "deny_non_service_access" on public.printer_issues;
create policy "deny_non_service_access"
  on public.printer_issues
  for all to anon, authenticated
  using (false) with check (false);

drop policy if exists "deny_non_service_access" on public.admin_audit_logs;
create policy "deny_non_service_access"
  on public.admin_audit_logs
  for all to anon, authenticated
  using (false) with check (false);

drop policy if exists "deny_non_service_access" on public.print_settings;
create policy "deny_non_service_access"
  on public.print_settings
  for all to anon, authenticated
  using (false) with check (false);
