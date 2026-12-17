# System Architecture (ARCHITECTURE.md)

## 1. System Overview
**ApplyWizz QR Print** bridges employees' mobile phones (on any internet connection) with ApplyWizz's physical printers on the internal `ITS` office network using a **Cloud Portal + Outbound Local Windows Agent** pattern.

```text
Employee Phone (4G/5G or any Wi-Fi)
        │  HTTPS
        ▼
Next.js Cloud Portal (Vercel)
  ├── Supabase PostgreSQL (Jobs, OTPs, Heartbeats, Employee Cache)
  ├── Supabase Private Storage (Temporary PDFs/Images — auto-deleted)
  ├── Google Sheets API (Employees Allowlist + PrintLogs Audit)
  └── Resend / SMTP (6-Digit @applywizz.ai Email OTP + Admin Alerts)
        ▲
        │  Outbound HTTPS (1.5s Poll + 10s Heartbeat, Bearer AGENT_API_KEY)
        │
Windows Print Agent (Python Service on Office Windows PC, ITS LAN)
  ├── Pre-Processor (Image -> A4 PDF, PDF Page Range Slicer)
  ├── Print Dispatcher (SumatraPDF CLI + Win32 Spooler Watcher)
  └── Health Probe (TCP 9100/631 + SNMP + PowerShell Get-Printer)
        │                                 │
        ├──(ITS LAN Static IP)──▶         │
        │  HP LaserJet M208dw             │
        │  (B&W + Auto Duplex)            │
        │                                 │
        └──────────────(ITS Wi-Fi IP)─────┴──▶ Epson EcoTank L8050
                                               (Color, Single-Sided Only)
```

---

## 2. Tech Stack
- **Frontend & API Backend:** Next.js 15 (App Router, TypeScript, Tailwind CSS) deployed on **Vercel**.
- **Database & Temporary File Storage:** **Supabase** (PostgreSQL + Private Storage Bucket `print-jobs`).
- **Identity & Audit Source:** **Google Sheets API** via private Google Service Account (`Employees` tab + `PrintLogs` tab).
- **Authentication:** Custom 6-digit Email OTP (`@applywizz.ai`) + `jose` signed HTTP-only JWT cookie (`30 days` for employees; separate session for `/admin`).
- **Email Transport:** **Resend** (primary) with Nodemailer SMTP option.
- **PDF Inspection (Web):** `pdf-lib` (checks corruption, encryption, page count).
- **Local Office Agent:** **Python 3.11+** on Windows (`requests`, `pypdf`, `Pillow`, `pysnmp`) + **SumatraPDF** silent CLI + **NSSM / Windows Task Scheduler**.

---

## 3. Project Structure
```text
/
├── AGENTS.md                     # AI coding agent rules & invariants
├── docs/
│   ├── PRD.md                    # Product requirements & user flows
│   ├── DESIGN_SYSTEM.md          # UI tokens, mobile layout & component rules
│   ├── ARCHITECTURE.md           # System overview, data flow & deployment
│   └── TRD.md                    # Deep DB schema, API specs & agent internals
├── apps/
│   └── web/                      # Next.js 15 Cloud Portal
│       ├── src/
│       │   ├── app/
│       │   │   ├── page.tsx      # 2-Screen Employee Mobile Flow (Screen 1 & 2)
│       │   │   ├── admin/        # Admin Dashboard + /admin/poster QR generator
│       │   │   └── api/          # REST APIs (/auth, /uploads, /jobs, /admin, /agent, /cron)
│       │   ├── components/       # UI primitives, Screen1, Screen2, AdminQueue, QRPoster
│       │   ├── lib/              # Validation, page-range parser, JWT, Sheets, Supabase, Email
│       │   └── types/            # Shared TypeScript interfaces
│       └── package.json
├── windows-agent/                # Python Local Print Agent (runs on Office Windows PC)
│   ├── agent.py                  # Main heartbeat + poll loop + PID lockfile
│   ├── config.py                 # Env & printer mapping config
│   ├── preprocessor.py           # Image->A4 PDF & pypdf page-range slicer
│   ├── printer_health.py         # TCP 9100/631 + SNMP + Get-Printer probing
│   ├── dispatcher.py             # SumatraPDF CLI + Spooler Job ID watcher + SNMP delta
│   ├── requirements.txt
│   └── install-service.ps1       # Windows Task/NSSM setup helper
└── supabase/
    └── migrations/               # SQL schema for print_jobs, otp_challenges, agent_state
```

---

## 4. Core Data Flows

### Flow A: Employee Upload & Print (`<= 10 Pages`)
1. Employee scans QR → loads `/` → fetches `GET /api/system/status` (PC + HP + Epson health).
2. Employee picks PDF/Image → client & `POST /api/uploads/prepare` verify size (`<= 25 MB`), type, and unencrypted PDF page count → uploads directly to private Supabase Storage.
3. Employee picks B&W (`HP M208dw`) or Color (`Epson L8050` — duplex locked off), sides, copies, page range → taps `Continue →` (Screen 2).
4. If no valid 30-day session cookie: employee enters `@applywizz.ai` email → `Send OTP` → `Verify OTP` sets `aw_emp_session`.
5. Employee taps `Print` → `POST /api/jobs` re-checks `Active = TRUE` in Google Sheet cache, checks `total_print_pages <= 10`, and writes `status = 'queued'`.
6. Windows Agent claims job via `POST /api/agent/claim` (atomic Postgres lock), downloads file via 120s signed URL, slices page range locally, prints via SumatraPDF, watches Windows spooler + SNMP page count, reports `completed` via `POST /api/agent/jobs/[id]/complete`.
7. Cloud immediately deletes the Supabase Storage object and appends a row to Google Sheets `PrintLogs`.

### Flow B: Admin Approval (`> 10 Pages`)
1. Same steps 1–4, except `selected_pages * copies > 10`.
2. `POST /api/jobs` sets `status = 'pending_approval'` and sends an alert to Admin.
3. Employee's Screen 2 polls `GET /api/jobs/[id]` and shows `Waiting for Admin Approval (X pages)`.
4. Admin opens `/admin` → clicks **Approve** (`queued` → agent prints immediately) or **Reject** (`rejected` → file deleted immediately + logged).

---

## 5. Database & Storage
- **Supabase PostgreSQL:** Stores `print_jobs`, `otp_challenges`, `agent_state`, and `employees_cache` (row-level locked claiming prevents duplicate prints).
- **Supabase Private Storage (`print-jobs`):** Never publicly accessible; accessed only via short-lived signed URLs for upload/download and purged immediately post-print (plus a 15-min draft / 24h unapproved cleanup cron).

---

## 6. External Services
- **Google Sheets API:** Single source of truth for employee access (`Employees` tab) and audit trail (`PrintLogs` tab). Cached for 60s with stale fallback so a Google API blip never blocks urgent printing; `PrintLogs` retries asynchronously if a write fails.
- **Resend / SMTP:** Sends 6-digit OTPs and optional Admin approval notifications.
- **Vercel Cron:** Runs `/api/cron/cleanup` periodically to sweep abandoned drafts and expired jobs.

---

## 7. Deployment
- **Cloud Portal:** Deployed to **Vercel** (`print.applywizz.ai` or Vercel domain) connected to **Supabase**.
- **Office Windows PC:** Connected to `ITS` network + Internet, Sleep disabled, `HP M208dw` & `Epson L8050` bound to **Static/Reserved IPs** on the `ITS` router via Windows Standard TCP/IP Ports, running `windows-agent/agent.py` as an auto-starting background service.

---

## 8. Scalability & Reliability Notes
- **Horizontal / Multi-Printer Expansion:** Adding a 3rd printer or another floor later only requires adding a printer key to `target_printer` and registering an additional `agent_id`.
- **Resilience:** Heartbeat monitoring detects Windows PC or printer downtime within ~25 seconds; atomic DB locks + PID lockfile prevent split-brain duplicate prints; SNMP + Spooler job tracking catches mid-print paper jams and out-of-paper stalls.
- **Future AI Hooks:** Cloud-first job metadata & page inspection architecture allows adding AI features later (e.g., auto-summarization before printing, smart duplex/B&W cost suggestions, or Slack/Teams print bots) without changing the Windows agent contract.
