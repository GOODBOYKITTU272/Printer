# Backend Schema & Auth Architecture (`BACKEND_SCHEMA.md`)

**Database:** PostgreSQL (Supabase)  
**Storage:** Supabase Private Storage Bucket (`print-jobs`)  
**External Source of Truth:** Google Sheets (`Employees` & `PrintLogs`)

---

## 1. PostgreSQL Schema & Migrations

```sql
-- Enable UUID extension
create extension if not exists "pgcrypto";

-- 1. Print Jobs Table
create table public.print_jobs (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text unique,
  employee_email text not null,
  employee_id text,
  employee_name text,
  file_name text not null,
  storage_path text, -- Nulled immediately after Storage object deletion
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
  expires_at timestamptz not null
);

-- Hardware invariant at DB level: Epson L8050 never receives duplex jobs
alter table public.print_jobs
  add constraint chk_epson_single_sided
  check (target_printer <> 'epson_l8050' or sides = 'single');

-- 2. OTP Challenges Table
create table public.otp_challenges (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  otp_hash text not null,
  attempts integer not null default 0,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);

-- 3. Agent & System State Table
create table public.agent_state (
  agent_id text primary key,
  pc_name text,
  last_seen_at timestamptz not null default now(),
  hp_status jsonb not null default '{}'::jsonb,
  epson_status jsonb not null default '{}'::jsonb,
  bw_fallback_to_epson boolean not null default false,
  approval_page_threshold integer not null default 10,
  updated_at timestamptz not null default now()
);

-- 4. Cached Google Sheet Employees Table (Fast Lookup + Outage Fallback)
create table public.employees_cache (
  email text primary key,
  name text,
  employee_id text,
  active boolean not null default false,
  synced_at timestamptz not null default now()
);
```

---

## 2. Indexes

```sql
-- Fast agent polling for oldest queued job
create index idx_print_jobs_status_created
  on public.print_jobs (status, created_at asc);

-- Fast admin filtering & cleanup cron
create index idx_print_jobs_expires_at
  on public.print_jobs (expires_at)
  where storage_path is not null;

-- Employee job lookup
create index idx_print_jobs_email_created
  on public.print_jobs (employee_email, created_at desc);

-- OTP rate limiting & validation lookup
create index idx_otp_challenges_email_created
  on public.otp_challenges (email, created_at desc);
```

---

## 3. Atomic Claim Helper (PostgreSQL RPC)
Prevents race conditions if multiple polls overlap:

```sql
create or replace function public.claim_next_print_job()
returns setof public.print_jobs
language sql
as $$
  with next_job as (
    select id
    from public.print_jobs
    where status = 'queued'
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
```

---

## 4. Auth Model, Roles & Row Level Security (RLS)

### Access Architecture
All database and storage operations are executed through **Next.js Route Handlers** using the **Supabase Service Role** (`SUPABASE_SERVICE_ROLE_KEY`), never directly from browser clients.

```sql
-- Enable RLS on all tables and deny public anon access by default
alter table public.print_jobs enable row level security;
alter table public.otp_challenges enable row level security;
alter table public.agent_state enable row level security;
alter table public.employees_cache enable row level security;
```
*(No `anon` or `authenticated` client policies are added — 100% of reads/writes pass through validated Next.js API routes.)*

### Application Roles & Credentials
| Role | Mechanism | Scope |
| :--- | :--- | :--- |
| **Employee** | Signed 30-day HTTP-only JWT cookie (`aw_emp_session`) + live Google Sheet `Active = TRUE` check | Can prepare drafts, create jobs for their own `@applywizz.ai` email, and poll only their own `job_id`. |
| **Office Admin** | Signed HTTP-only JWT cookie (`aw_admin_session`) via `ADMIN_PASSWORD` | Can view all jobs, approve/reject `pending_approval` jobs, view QR poster, toggle Epson B&W fallback. |
| **Windows Agent** | Static Bearer secret (`Authorization: Bearer <AGENT_API_KEY>`) | Can send heartbeats, atomically claim `queued` jobs, download signed job file, report `completed`/`failed`. |
| **Cron Sweeper** | `Authorization: Bearer <CRON_SECRET>` | Can expire stale `draft`/`pending_approval` rows and purge orphaned Storage objects. |

---

## 5. File Storage Structure
- **Bucket Name:** `print-jobs` (**Private** — public access disabled).
- **Object Path Format:** `jobs/{YYYY-MM-DD}/{draft_or_job_id}/{sanitized_filename}`
- **Lifecycle:**
  1. Employee uploads via short-lived signed upload URL (`120s` TTL).
  2. Windows Agent downloads via short-lived signed download URL (`120s` TTL).
  3. Immediately deleted when job hits `completed` or `rejected`.
  4. Swept by `/api/cron/cleanup` if `expires_at < now()`.

---

## 6. API Endpoints Summary

| Endpoint | Method | Caller | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/system/status` | `GET` | Employee | Live PC + HP M208dw + Epson L8050 health & threshold (`10`) |
| `/api/uploads/prepare` | `POST` | Employee | Validate PDF/Image metadata & return signed upload URL |
| `/api/auth/session` | `GET` | Employee | Verify 30-day cookie + live Sheet `Active = TRUE` |
| `/api/auth/send-otp` | `POST` | Employee | Validate `@applywizz.ai` + Sheet `Active = TRUE`, email 6-digit OTP |
| `/api/auth/verify-otp` | `POST` | Employee | Verify OTP & set 30-day `aw_emp_session` cookie |
| `/api/jobs` | `POST` | Employee | Create print job (`queued` if `<= 10` pages, `pending_approval` if `> 10`) |
| `/api/jobs/[id]` | `GET` | Employee | Poll live print status (scoped to session email) |
| `/api/admin/login` | `POST` | Admin | Verify `ADMIN_PASSWORD` & issue `aw_admin_session` |
| `/api/admin/dashboard` | `GET` | Admin | Pending approvals, recent jobs, live hardware state |
| `/api/admin/jobs/[id]/approve` | `POST` | Admin | Move `pending_approval` → `queued` |
| `/api/admin/jobs/[id]/reject` | `POST` | Admin | Move `pending_approval` → `rejected`, delete file, log to Sheet |
| `/api/admin/settings` | `POST` | Admin | Toggle `bw_fallback_to_epson` |
| `/api/agent/heartbeat` | `POST` | Win Agent | Update PC/HP/Epson status & fail timed-out `printing` jobs (`> 120s`) |
| `/api/agent/claim` | `POST` | Win Agent | Claim next `queued` job atomically & return signed download URL |
| `/api/agent/jobs/[id]/complete` | `POST` | Win Agent | Mark `completed`/`failed`, delete Storage file, append `PrintLogs` |
| `/api/cron/cleanup` | `POST` | Vercel Cron | Purge expired drafts/jobs & orphaned storage objects |
