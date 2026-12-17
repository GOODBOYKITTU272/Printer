-- Migration 006: Employee hierarchy, designations, shifts, and reporting lines

alter table public.employees
  add column if not exists designation text not null default 'Employee',
  add column if not exists department text not null default 'General',
  add column if not exists shift text,
  add column if not exists reports_to text;

alter table public.employees
  drop constraint if exists employees_role_check;

update public.employees
set role = 'super_admin'
where role = 'admin'
  and email in ('shyam@applywizz.ai', 'jagan@applywizz.ai', 'ramakrishna@applywizz.ai');

update public.employees
set role = 'operations_admin'
where role = 'admin'
  and email = 'manishareddy@applywizz.ai';

update public.employees
set role = 'user'
where role not in ('super_admin', 'operations_admin', 'operator', 'user');

alter table public.employees
  add constraint employees_role_check
  check (role in ('super_admin', 'operations_admin', 'operator', 'user'));

alter table public.employees
  drop constraint if exists employees_shift_check;

alter table public.employees
  add constraint employees_shift_check
  check (shift is null or shift in ('morning', 'night'));

insert into public.employees (email, name, employee_id, active, role, designation, department, shift, reports_to)
values
  ('shyam@applywizz.ai', 'Shyam', 'AW-001', true, 'super_admin', 'CEO', 'Leadership', null, null),
  ('jagan@applywizz.ai', 'Jagan', 'AW-002', true, 'super_admin', 'CBO', 'Leadership', null, null),
  ('ramakrishna@applywizz.ai', 'Rama Krishna', 'AW-003', true, 'super_admin', 'COO', 'Leadership', null, null),
  ('manishareddy@applywizz.ai', 'Manisha', 'AW-004', true, 'operations_admin', 'HR Coordinator', 'Operations', null, null),
  ('ranjithkumar@applywizz.ai', 'Ranjith Kumar', 'AW-005', true, 'operator', 'Morning Office Assistant', 'Office Operations', 'morning', 'manishareddy@applywizz.ai'),
  ('raju.devulapally@applywizz.ai', 'Raju Devulapally', 'AW-006', true, 'operator', 'Night Office Assistant', 'Office Operations', 'night', 'manishareddy@applywizz.ai')
on conflict (email) do update set
  active = true,
  role = excluded.role,
  designation = excluded.designation,
  department = excluded.department,
  shift = excluded.shift,
  reports_to = excluded.reports_to,
  updated_at = now();
