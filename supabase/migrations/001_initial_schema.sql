-- ApplyWizz QR Print — Supabase Initial Schema Migration
-- See docs/BACKEND_SCHEMA.md for documentation.

create extension if not exists "pgcrypto";

-- 1. Print Jobs Table
create table if not exists public.print_jobs (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text unique,
  employee_email text not null,
  employee_id text,
  employee_name text,
  file_name text not null,
  storage_path text,
  file_mime text not null check (
    file_mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
  ),
  file_size_bytes integer not null check (file_size_bytes > 0 and file_size_bytes <= 26214400),
  source_page_count integer not null check (source_page_count >= 1 and source_page_count <= 100),
  page_range text not null default 'all',
  selected_page_count integer not null check (selected_page_count >= 1),
  copies integer not null default 1 check (copies >= 1 and copies <= 20),
  total_print_pages integer not null check (total_print_pages >= 1),
  color_mode text not null check (color_mode in ('bw', 'color')),
  sides text not null check (sides in ('single', 'double')),
  target_printer text not null check (target_printer in ('hp_m208dw', 'epson_l8050')),
  requires_approval boolean not null default false,
  approved_by text,
  approved_at timestamptz,
  rejection_reason text,
  status text not null check (
    status in (
      'draft',
      'pending_approval',
      'queued',
      'printing',
      'completed',
      'failed',
      'rejected',
      'expired'
    )
  ),
  windows_job_id text,
  confirmed_pages integer,
  error_message text,
  logged_to_sheet boolean not null default false,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  completed_at timestamptz,
  expires_at timestamptz not null,
  constraint chk_epson_single_sided
    check (target_printer <> 'epson_l8050' or sides = 'single')
);

-- 2. OTP Challenges Table
create table if not exists public.otp_challenges (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  otp_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

-- 3. Agent & System State Table
create table if not exists public.agent_state (
  agent_id text primary key,
  pc_name text,
  last_seen_at timestamptz not null default now(),
  hp_status jsonb not null default '{}'::jsonb,
  epson_status jsonb not null default '{}'::jsonb,
  bw_fallback_to_epson boolean not null default false,
  approval_page_threshold integer not null default 10,
  updated_at timestamptz not null default now()
);

-- 4. Cached Google Sheet Employees Table
create table if not exists public.employees_cache (
  email text primary key,
  name text,
  employee_id text,
  active boolean not null default false,
  synced_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_print_jobs_status_created
  on public.print_jobs (status, created_at asc);

create index if not exists idx_print_jobs_expires_at
  on public.print_jobs (expires_at)
  where storage_path is not null;

create index if not exists idx_print_jobs_email_created
  on public.print_jobs (employee_email, created_at desc);

create index if not exists idx_otp_challenges_email_created
  on public.otp_challenges (email, created_at desc);

-- Atomic Job Claim RPC (only claims jobs whose target printer is currently online)
create or replace function public.claim_next_print_job(online_printers text[] default array['hp_m208dw', 'epson_l8050'])
returns setof public.print_jobs
language sql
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
    claimed_at = now()
  from next_job
  where p.id = next_job.id
  returning p.*;
$$;

-- Enable Row Level Security (all access goes through Next.js Service Role)
alter table public.print_jobs enable row level security;
alter table public.otp_challenges enable row level security;
alter table public.agent_state enable row level security;
alter table public.employees_cache enable row level security;

-- Create private storage bucket (idempotent)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'print-jobs',
  'print-jobs',
  false,
  26214400,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;
