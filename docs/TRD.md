# Technical Requirements Document (TRD)
## ApplyWizz QR Print — Cloud Portal + Windows Print Agent

**Version:** 1.0  
**Related Document:** [PRD.md](./PRD.md)  
**Target Workspace:** `/Users/ramakrishnachanda/Desktop/qr`

---

## 1. System Architecture & Network Topology

```text
[Employee Mobile Browser (4G/5G or Any Wi-Fi)]
        │
        │  HTTPS (Mobile Web App, Signed Storage Upload, Status Poll)
        ▼
┌──────────────────────────────────────────────────────────┐
│ Cloud Portal (Next.js App Router on Vercel)              │
│  ├─ Auth & OTP Engine (jose 30d JWT + Resend/SMTP)       │
│  ├─ Google Sheets Sync (Employees Cache + PrintLogs)     │
│  ├─ Approval Gate (> 10 total pages -> pending_approval) │
│  └─ Supabase (Postgres State DB + Private File Bucket)   │
└──────────────────────────────────────────────────────────┘
        ▲
        │  Outbound HTTPS Poll (every 1.5s) + Heartbeat (10s)
        │  Auth: Bearer AGENT_API_KEY (Zero router ports opened)
        │
┌──────────────────────────────────────────────────────────┐
│ Office Windows PC (Connected to ITS Network + Internet)  │
│  ├─ Windows Print Agent (Python Service via NSSM/Task)   │
│  ├─ Pre-Processor (pypdf page slicer + Pillow A4 PDF)    │
│  ├─ Silent Print Engine (SumatraPDF CLI)                 │
│  └─ Health & Job Watcher (TCP 9100/631 + SNMP + Win32)   │
└──────────────────────────────────────────────────────────┘
        │                                  │
        ├──(ITS Ethernet / Wi-Fi IP)──▶    │
        │  HP LaserJet M208dw              │
        │  (B&W + Auto Duplex + SNMP/IPP)  │
        │                                  │
        └──────────────────(ITS Wi-Fi IP)──┴──▶ Epson EcoTank L8050
                                                (Color, Single-sided only)
```

### Key Architectural Principles
1. **Outbound-Only Agent Connectivity:** The Windows PC initiates all HTTPS requests to the Cloud Portal; no inbound ports, static public IP, or port forwarding on the `ITS` router are needed.
2. **Atomic Job Claiming:** Postgres row-level atomic updates guarantee a job can never be claimed or printed by two workers simultaneously.
3. **Never Auto-Reprint Blindly on Crash:** If the Windows agent loses power mid-print (`printing` state exceeds lease timeout), the job transitions to `failed` (`Agent disconnected mid-print`) rather than reprinting automatically.
4. **Local Page Slicing:** Page ranges (e.g., `1-3, 5`) are sliced locally by `pypdf` into a fresh PDF before calling the printer driver, eliminating driver-specific page-range bugs.

---

## 2. Technology Stack

| Component | Technology | Purpose |
| :--- | :--- | :--- |
| **Cloud Web App & API** | Next.js 15 (App Router, TypeScript), Tailwind CSS | Mobile UI (Screens 1 & 2), Admin `/admin`, QR `/admin/poster`, REST APIs |
| **Database & File Storage** | Supabase (PostgreSQL + Private Storage Bucket) | Job state machine, OTP records, agent heartbeats, temporary PDF/image storage |
| **PDF Inspection (Web)** | `pdf-lib` | Client + server validation of PDF integrity, encryption check, and page count |
| **Google Sheets SDK** | `googleapis` (Google Service Account) | Reading `Employees` tab & appending `PrintLogs` tab |
| **Email Delivery** | `resend` (or `nodemailer` SMTP fallback) | Sending 6-digit employee OTPs & optional Admin approval alerts |
| **Session Security** | `jose` (HS256 signed JWT in HTTP-only cookie) | 30-day remembered phone session + Admin session |
| **QR Code Generation** | `qrcode` | Printable ApplyWizz QR poster |
| **Windows Print Agent** | Python 3.11+ (`requests`, `pypdf`, `Pillow`, `pysnmp`) | Polling, image-to-PDF, page slicing, TCP/SNMP/Spooler health checks |
| **Windows PDF Spooler CLI** | `SumatraPDF.exe` + PowerShell (`Get-Printer`, `Get-PrintJob`) | Reliable silent printing with copies/duplex flags + spooler job tracking |

---

## 3. Data Model (Supabase PostgreSQL)

### 3.1 `print_jobs`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `uuid` (PK) | Default `gen_random_uuid()` |
| `idempotency_key` | `text` (UNIQUE) | Prevents duplicate jobs on double-tap / network retry |
| `employee_email` | `text` | Verified `@applywizz.ai` email |
| `employee_id` | `text` | From Google Sheet `Employees` |
| `employee_name` | `text` | From Google Sheet `Employees` |
| `file_name` | `text` | Original filename |
| `storage_path` | `text` | Path in private Supabase `print-jobs` bucket (nulled after delete) |
| `file_mime` | `text` | `application/pdf`, `image/jpeg`, `image/png`, `image/webp` |
| `file_size_bytes` | `integer` | Enforced `<= 26214400` (25 MB) |
| `source_page_count` | `integer` | Parsed page count (1 for images) |
| `page_range` | `text` | `"all"` or normalized string e.g. `"1-3,5"` |
| `selected_page_count` | `integer` | Count of pages resolved from `page_range` |
| `copies` | `integer` | `1..20` |
| `total_print_pages` | `integer` | `selected_page_count * copies` (drives `> 10` approval rule) |
| `color_mode` | `text` | `'bw'` \| `'color'` |
| `sides` | `text` | `'single'` \| `'double'` (forced `'single'` when `'color'`) |
| `target_printer` | `text` | `'hp_m208dw'` \| `'epson_l8050'` |
| `requires_approval` | `boolean` | `true` when `total_print_pages > 10` |
| `approved_by` | `text` | Admin identifier (nullable) |
| `approved_at` | `timestamptz` | Nullable |
| `rejection_reason` | `text` | Nullable |
| `status` | `text` | `'draft'` \| `'pending_approval'` \| `'queued'` \| `'printing'` \| `'completed'` \| `'failed'` \| `'rejected'` \| `'expired'` |
| `windows_job_id` | `text` | Spooler job ID reported by agent |
| `confirmed_pages` | `integer` | Page delta from SNMP (when available) |
| `error_message` | `text` | Actionable failure details |
| `logged_to_sheet` | `boolean` | Ensures `PrintLogs` idempotency |
| `created_at` | `timestamptz` | Default `now()` |
| `claimed_at` | `timestamptz` | Set atomically when agent claims job |
| `completed_at` | `timestamptz` | Set when finished/failed |
| `expires_at` | `timestamptz` | Cleanup TTL |

### 3.2 `otp_challenges`
- `id` (`uuid` PK), `email` (`text`), `otp_hash` (`text`), `attempts` (`int`), `expires_at` (`timestamptz`), `used_at` (`timestamptz`), `created_at` (`timestamptz`).

### 3.3 `agent_state`
- `agent_id` (`text` PK, e.g., `'office-its-win01'`), `pc_name` (`text`), `last_seen_at` (`timestamptz`), `hp_status` (`jsonb`), `epson_status` (`jsonb`), `bw_fallback_to_epson` (`boolean`), `approval_page_threshold` (`int` default `10`).

### 3.4 `employees_cache`
- `email` (`text` PK), `name` (`text`), `employee_id` (`text`), `active` (`boolean`), `synced_at` (`timestamptz`).

---

## 4. State Machine

```text
  [draft] ──(submit, <= 10 pages)──▶ [queued] ──(agent claim)──▶ [printing] ──▶ [completed] + delete file
     │                                  ▲                             │
     │                                  │ (admin approve)             └──▶ [failed]
     └──(submit, > 10 pages)──▶ [pending_approval] ──(admin reject)──▶ [rejected] + delete file
                                        │
                                        └──(24h timeout)──▶ [expired] + delete file
```

---

## 5. API Specification

### 5.1 Employee & Public Endpoints
- **`GET /api/system/status`**
  - Returns agent online boolean (`last_seen_at > now() - 25s`), `hp_m208dw` & `epson_l8050` health summaries, `approval_page_threshold` (`10`), and `bw_fallback_to_epson`.
- **`GET /api/auth/session`**
  - Checks HTTP-only cookie `aw_emp_session`; re-validates `Active = TRUE` in `employees_cache` (refreshing Google Sheets if stale > 60s). Returns `{ authenticated, email, name, employeeId }`.
- **`POST /api/auth/send-otp`**
  - Body: `{ email }`. Validates `@applywizz.ai` suffix + `Active = TRUE` in Google Sheet; rate-limits (`1 / 30s`, `5 / hour`); generates 6-digit OTP, stores SHA-256 hash, emails OTP.
- **`POST /api/auth/verify-otp`**
  - Body: `{ email, otp }`. Checks hash, expiry (`5m`), and attempts (`<= 5`). Issues 30-day signed HTTP-only cookie `aw_emp_session`.
- **`POST /api/uploads/prepare`**
  - Body: `{ fileName, fileMime, fileSizeBytes, sourcePageCount }` (or multipart upload <= 25 MB). Validates type/size/unencrypted PDF, inserts `draft` row, returns `{ draftId, uploadUrl }`.
- **`POST /api/jobs`**
  - Requires valid `aw_emp_session` + live `Active = TRUE` check.
  - Body: `{ draftId, idempotencyKey, colorMode, sides, copies, pageRange }`.
  - Server-side enforces:
    - If `colorMode === 'color'`, force `sides = 'single'` and `target_printer = 'epson_l8050'`.
    - If `colorMode === 'bw'`, `target_printer = 'hp_m208dw'` (or `'epson_l8050'` only if HP offline + fallback enabled, with `sides = 'single'`).
    - Parses & validates `pageRange` against `source_page_count`.
    - Computes `total_print_pages = selected_page_count * copies`.
    - Sets `requires_approval = total_print_pages > 10` → `status = 'pending_approval'` else `'queued'`.
    - If `pending_approval`, triggers non-blocking Admin notification.
- **`GET /api/jobs/[id]`**
  - Returns sanitized live status for the employee who submitted the job (`status`, `requires_approval`, `target_printer`, `total_print_pages`, `error_message`).

### 5.2 Admin Endpoints (`/api/admin/*`, guarded by `aw_admin_session`)
- **`POST /api/admin/login`** / **`POST /api/admin/logout`**
- **`GET /api/admin/dashboard`** — Pending approvals (`status = 'pending_approval'`), recent 50 jobs, live agent/printer state.
- **`POST /api/admin/jobs/[id]/approve`** — Atomically updates `status` from `'pending_approval'` to `'queued'`, records `approved_by` + `approved_at`.
- **`POST /api/admin/jobs/[id]/reject`** — Updates to `'rejected'`, deletes file from Supabase Storage, appends `PrintLogs` row (`REJECTED`).
- **`POST /api/admin/settings`** — Updates `bw_fallback_to_epson` and `approval_page_threshold`.

### 5.3 Windows Agent Endpoints (`/api/agent/*`, guarded by `Bearer AGENT_API_KEY`)
- **`POST /api/agent/heartbeat`** — Reports `pc_name`, `hp_status`, `epson_status`; also checks for timed-out `printing` jobs (`> 120s`) and marks them `failed`.
- **`POST /api/agent/claim`** — Atomically claims one `'queued'` job (`UPDATE ... WHERE id = (SELECT id FROM print_jobs WHERE status='queued' ORDER BY created_at ASC LIMIT 1 FOR UPDATE SKIP LOCKED)`) and returns a short-lived (120s) signed download URL + job metadata.
- **`POST /api/agent/jobs/[id]/complete`** — Body: `{ status: 'completed' | 'failed', windowsJobId, confirmedPages, errorMessage }`. Deletes Storage file immediately on `completed`, appends row to Google Sheets `PrintLogs` (with retry queue if Sheets temporarily fails).

### 5.4 Maintenance Cron
- **`POST /api/cron/cleanup`** (authenticated via `CRON_SECRET`) — Purges `draft` > 15 min and `pending_approval`/`failed` > 24h along with their Storage objects.

---

## 6. Windows Print Agent Design (`windows-agent/`)

### 6.1 Directory Layout
- `agent.py` — Main loop (heartbeat thread + job poll/execute thread + PID lockfile).
- `config.py` — Loads `.env` (`PORTAL_URL`, `AGENT_API_KEY`, `HP_PRINTER_NAME`, `HP_IP`, `EPSON_PRINTER_NAME`, `EPSON_IP`, `SUMATRA_PATH`).
- `preprocessor.py` —
  - Images → EXIF auto-orient + fit onto A4 (`595×842 pt`) PDF via `Pillow`.
  - PDFs → Parse page range (`"1-3,5"`) and slice exact pages via `pypdf` into `temp/<job_id>_ready.pdf`.
- `printer_health.py` —
  - Probes each printer via:
    1. TCP connect (`9100` / `631`, 1.5s timeout) to `HP_IP` / `EPSON_IP`.
    2. PowerShell `Get-Printer -Name "<name>"` for `PrinterStatus` & `WorkOffline`.
    3. SNMP (`v1/v2c` `public` community, optional/graceful) for `prtMarkerLifeCount` (`1.3.6.1.2.1.43.10.2.1.4.1.1`) & `hrPrinterDetectedErrorState` (`1.3.6.1.2.1.25.3.5.1.2.1`) on **HP M208dw**.
- `dispatcher.py` —
  - Reads baseline SNMP page count on HP (if available).
  - Executes `SumatraPDF.exe`:
    - **HP LaserJet M208dw (`bw`):**
      `-print-to "<HP_PRINTER_NAME>" -print-settings "<copies>x,<duplexlong|simplex>,monochrome" -silent <ready_pdf>`
    - **Epson EcoTank L8050 (`color` or fallback `bw`):**
      `-print-to "<EPSON_PRINTER_NAME>" -print-settings "<copies>x,simplex,<color|monochrome>" -silent <ready_pdf>` *(never passes `duplex`, preventing manual-flip modal dialogs)*.
  - Polls `Get-PrintJob -PrinterName "<name>"` every 1s (up to 90s timeout) until job leaves spooler cleanly or enters `Error`/`PaperOut`/`Offline`.
  - Reads post-print SNMP page delta (if available) and reports result to `/api/agent/jobs/[id]/complete`.
  - Deletes `temp/<job_id>*` files unconditionally in `finally`.

---

## 7. ITS LAN & Windows PC Preparation Checklist
1. Assign **Static / Reserved DHCP IPs** on the `ITS` router for both:
   - `HP LaserJet M208dw` (Ethernet or Wi-Fi MAC)
   - `Epson EcoTank L8050` (Wi-Fi MAC)
2. Add both printers in Windows using **Standard TCP/IP Ports** pointing to those reserved IPs (avoid WSD ports).
3. Set Windows Power Plan to **Never Sleep / Never Hibernate** when plugged in.
4. Install Python 3.11+, SumatraPDF portable/installer, and register `agent.py` via **NSSM** (or Windows Task Scheduler at startup with auto-restart on failure).

---

## 8. Environment Variables Summary
- **Cloud Portal (`.env.local`):**
  `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, `AGENT_API_KEY`, `ADMIN_PASSWORD`, `ADMIN_ALERT_EMAIL`, `RESEND_API_KEY`, `EMAIL_FROM`, `GOOGLE_SHEETS_ID`, `GOOGLE_SERVICE_ACCOUNT_JSON`, `CRON_SECRET`, `MAX_FILE_MB=25`, `APPROVAL_PAGE_THRESHOLD=10`
- **Windows Agent (`.env`):**
  `PORTAL_URL`, `AGENT_API_KEY`, `AGENT_ID`, `HP_PRINTER_NAME`, `HP_IP`, `EPSON_PRINTER_NAME`, `EPSON_IP`, `SUMATRA_PATH`
