# Real Test Queries & End-to-End Verification Suite (`TEST_QUERIES.md`)

Complete SQL, HTTP `curl`, automated test commands, and `ITS-WIFI` (`172.16.0.0/22`) Windows Print Agent verification queries for **ApplyWizz Snap** (`https://snap.applywizz.ai`).

---

## 1. Automated Test Suite Commands (Run Locally Before Every Push)

### 1.1 Web Typecheck, Lint, 25 Unit Tests, Production Build & 28 E2E Tests
```bash
cd /Users/ramakrishnachanda/Desktop/qr/apps/web

npm run typecheck    # Strict TypeScript compiler check
npm run lint         # ESLint + React 19 hooks verification
npm test             # 25 unit tests across 10 suites (greetings, page-range, permissions/analytics, print-layout, reliability/email)
npm run build        # Full Next.js 16 Turbopack production build
npm run test:e2e     # 28 real HTTP/SQLite/Storage end-to-end tests on http://127.0.0.1:3099
```

### 1.2 Start Local Manual Preview Server (`http://127.0.0.1:3098`)
```bash
cd /Users/ramakrishnachanda/Desktop/qr/apps/web
LOCAL_MODE=true NEXT_PUBLIC_APP_URL=http://127.0.0.1:3098 APP_PUBLIC_URL=http://127.0.0.1:3098 npx next start -p 3098 -H 127.0.0.1
```

### 1.3 Windows Print Agent Python Verification (Run on Office PC `DESKTOP-3MHL200`)
```powershell
cd C:\ApplyWizzPrint\windows-agent
.\.venv\Scripts\pytest -q
.\.venv\Scripts\python agent.py --check-printers
```

---

## 2. Database Verification Queries (SQLite Local & PostgreSQL Supabase)

### 2.1 Inspect Print Jobs, Advanced `Ctrl+P` Settings & Retries
```sql
SELECT
  id,
  employee_email,
  file_name,
  selected_page_count,
  copies,
  total_print_pages,
  color_mode,
  sides,
  orientation,
  pages_per_sheet,
  scale_mode,
  margins,
  target_printer,
  requires_approval,
  decision_type,
  approved_by,
  sheet_count,
  estimated_cost_paise,
  status,
  created_at,
  completed_at,
  expires_at
FROM print_jobs
ORDER BY created_at DESC
LIMIT 25;
```

### 2.2 Check Tiered Approval Queue (`11–30` Pages vs `> 30` Pages)
```sql
SELECT
  id,
  employee_email,
  file_name,
  total_print_pages,
  CASE
    WHEN total_print_pages <= 30 THEN 'Operator (Ranjith/Raju) + Manisha + Leadership'
    ELSE 'Manisha / Leadership Only (>30p)'
  END AS eligible_approver,
  target_printer,
  created_at
FROM print_jobs
WHERE status = 'pending_approval'
ORDER BY created_at ASC;
```

### 2.3 Verify Epson L8050 Single-Sided Hardware Invariant (Must Return 0 Rows)
```sql
SELECT id, file_name, sides, target_printer
FROM print_jobs
WHERE target_printer = 'epson_l8050'
  AND sides <> 'single';
```

### 2.4 Verify Privacy Retention Rules (Completed/Rejected Purged Immediately; Failed Kept Max 15m)
```sql
-- Completed, rejected, cancelled, and expired jobs MUST have storage_path = NULL (0 rows expected):
SELECT id, file_name, status, decision_type, storage_path
FROM print_jobs
WHERE status IN ('completed', 'rejected', 'expired')
  AND storage_path IS NOT NULL;

-- Failed jobs retaining a file must only stay within the 15-minute retry window:
SELECT id, file_name, status, error_message, storage_path, completed_at, expires_at
FROM print_jobs
WHERE status = 'failed'
  AND storage_path IS NOT NULL
ORDER BY completed_at DESC;
```

### 2.5 Check Windows Print Agent Heartbeat, Quarantine (`needs_attention`) & Settings
```sql
SELECT
  agent_id,
  pc_name,
  last_seen_at,
  bw_fallback_to_epson,
  approval_page_threshold,
  hp_status,
  epson_status,
  updated_at
FROM agent_state;
```

### 2.6 Check Role Hierarchy & Shift Assignments (`employees`)
```sql
SELECT
  email,
  name,
  employee_id,
  role,
  designation,
  department,
  shift,
  reports_to,
  active
FROM employees
ORDER BY
  CASE role
    WHEN 'super_admin' THEN 1
    WHEN 'operations_admin' THEN 2
    WHEN 'operator' THEN 3
    ELSE 4
  END,
  email;
```

### 2.7 Check Open & Resolved Printer Hardware Issues (`printer_issues`) + Shift Handovers
```sql
SELECT
  id,
  printer_id,
  issue_type,
  description,
  reported_by,
  status,
  resolved_by,
  created_at,
  resolved_at
FROM printer_issues
ORDER BY created_at DESC
LIMIT 25;

SELECT
  id,
  shift_date,
  shift_name,
  operator_email,
  hp_checked,
  epson_checked,
  paper_refilled,
  toner_checked,
  handover_notes,
  submitted_at
FROM shift_checklists
ORDER BY submitted_at DESC
LIMIT 14;
```

### 2.8 Check Admin Audit Trail & Per-Page Cost Settings
```sql
SELECT bw_cost_paise, color_cost_paise, paper_sheet_paise, updated_by, updated_at
FROM print_settings;

SELECT actor_email, actor_role, action, target_type, target_id, details, created_at
FROM admin_audit_logs
ORDER BY created_at DESC
LIMIT 30;
```

### 2.9 Check OTP Challenges & Test Atomic Job Claim RPC (PostgreSQL / Supabase Only)
```sql
SELECT email, attempts, expires_at, used_at, created_at
FROM otp_challenges
ORDER BY created_at DESC
LIMIT 20;

-- PostgreSQL / Supabase RPC check:
SELECT * FROM public.claim_next_print_job();
```

---

## 3. Real End-to-End HTTP `curl` Verification Queries (`http://127.0.0.1:3098`)

> Replace `http://127.0.0.1:3098` with `http://127.0.0.1:3099` during E2E or `https://snap.applywizz.ai` for production read checks (never push dummy jobs to production unless testing live!).

### 3.1 Simulate Healthy Hardware & Paper-Out Transition Heartbeats
```bash
# 1. Both printers online & ready:
curl -s -X POST http://127.0.0.1:3098/api/agent/heartbeat \
  -H "Authorization: Bearer local-dev-agent-key-applywizz" \
  -H "Content-Type: application/json" \
  -d '{
    "agentId": "office-its-win01",
    "pcName": "DESKTOP-3MHL200",
    "hp": { "online": true, "status": "131072", "detail": "Ready (Toner/Ink Low)", "paperOut": false, "jammed": false, "tonerLow": true, "pageCount": 15669 },
    "epson": { "online": true, "status": "0", "detail": "Ready", "paperOut": false, "jammed": false, "pageCount": null }
  }'

# 2. Simulate Epson Paper Out (auto-creates printer_issue + sends alert email to Manisha & active shift operator):
curl -s -X POST http://127.0.0.1:3098/api/agent/heartbeat \
  -H "Authorization: Bearer local-dev-agent-key-applywizz" \
  -H "Content-Type: application/json" \
  -d '{
    "agentId": "office-its-win01",
    "pcName": "DESKTOP-3MHL200",
    "hp": { "online": true, "status": "0", "detail": "Ready", "paperOut": false, "jammed": false },
    "epson": { "online": false, "status": "16", "detail": "Out of paper — refill A4 tray", "paperOut": true, "jammed": false }
  }'

# 3. Verify landing page status endpoint reflects NEEDS ATTENTION / paperOut:
curl -s http://127.0.0.1:3098/api/system/status | jq .
```

### 3.2 Request OTP (`@applywizz.ai`) & Verify 30-Day Employee Cookie
```bash
curl -s -X POST http://127.0.0.1:3098/api/auth/send-otp \
  -H "Content-Type: application/json" \
  -d '{"email":"ramakrishna@applywizz.ai"}'

# Read OTP in local test mode:
curl -s "http://127.0.0.1:3098/api/dev/last-otp?email=ramakrishna@applywizz.ai"

# Verify & persist session cookie:
curl -s -c emp_cookies.txt -X POST http://127.0.0.1:3098/api/auth/verify-otp \
  -H "Content-Type: application/json" \
  -d '{"email":"ramakrishna@applywizz.ai","otp":"<6_DIGIT_OTP>"}'
```

### 3.3 Prepare Upload, Submit Color A4 Fit Job & Track Live Status
```bash
curl -s -X POST http://127.0.0.1:3098/api/uploads/prepare \
  -H "Content-Type: application/json" \
  -d '{"fileName":"poster.png","fileMime":"image/png","fileSizeBytes":512000,"sourcePageCount":1}'

curl -s -X PUT "<SIGNED_URL>" -H "Content-Type: image/png" --data-binary @poster.png

curl -s -b emp_cookies.txt -X POST http://127.0.0.1:3098/api/jobs \
  -H "Content-Type: application/json" \
  -d '{
    "draftId": "<DRAFT_ID>",
    "idempotencyKey": "poster-a4-fit-001",
    "colorMode": "color",
    "sides": "single",
    "orientation": "portrait",
    "pagesPerSheet": 1,
    "margins": "default",
    "scaleMode": "fit",
    "scalePercent": 100,
    "copies": 1,
    "pageRange": "all"
  }' | jq .
```

### 3.4 Test Failure Quarantine (`needs_attention`), Canonical Email Link & Option A 15-Min Retry
```bash
# 1. Agent claims job:
curl -s -X POST http://127.0.0.1:3098/api/agent/claim \
  -H "Authorization: Bearer local-dev-agent-key-applywizz" | jq .

# 2. Agent reports hardware timeout (even if Host header is old .vercel.app URL, email uses snap / APP_PUBLIC_URL):
curl -s -X POST http://127.0.0.1:3098/api/agent/jobs/<JOB_ID>/complete \
  -H "Authorization: Bearer local-dev-agent-key-applywizz" \
  -H "Host: printer-six-iota.vercel.app" \
  -H "Content-Type: application/json" \
  -d '{"status":"failed","errorMessage":"EPSONF02C57 (L8050 Series): Printer did not respond on ITS-WIFI within 25s (check power or sleep state)."}'

# 3. Confirm Epson is quarantined on /api/system/status:
curl -s http://127.0.0.1:3098/api/system/status | jq '.epson'

# 4. Inspect local outbox email CTA URL (must NOT contain printer-six-iota.vercel.app):
curl -s http://127.0.0.1:3098/api/dev/outbox | jq '.emails[0]'

# 5. Employee retries on HP B&W via 1-click fallback (expects HTTP 201 queued job; second retry returns 409):
curl -s -b emp_cookies.txt -X POST http://127.0.0.1:3098/api/jobs/<JOB_ID>/retry \
  -H "Content-Type: application/json" \
  -d '{"fallbackToHpBw":true}' | jq .
```

### 3.5 Test Tiered Operator (`11–30p`) vs Operations Admin (`> 30p`) Approvals & Employee Cancel
```bash
# Operator cookie approving 11-30p succeeds; >30p returns HTTP 403:
curl -s -b operator_cookies.txt -X POST http://127.0.0.1:3098/api/admin/jobs/<JOB_ID_15P>/approve | jq .
curl -s -b operator_cookies.txt -X POST http://127.0.0.1:3098/api/admin/jobs/<JOB_ID_40P>/approve

# Employee self-cancel on pending_approval job:
curl -s -b emp_cookies.txt -X POST http://127.0.0.1:3098/api/jobs/<PENDING_JOB_ID>/cancel | jq .
```

### 3.6 Check Persistent History & Analytics APIs
```bash
curl -s -b emp_cookies.txt http://127.0.0.1:3098/api/my-prints | jq '{inProgress: (.inProgress | length), delivered: (.delivered | length), undelivered: (.undelivered | length)}'
curl -s -b admin_cookies.txt "http://127.0.0.1:3098/api/admin/analytics?range=30d" | jq .
curl -s http://127.0.0.1:3098/api/dev/outbox | jq '.emails | length'
```

---

## 4. `ITS-WIFI` (`172.16.0.0/22`) Printer & Windows Spooler Hardware Queries

Verified office print environment on **`DESKTOP-3MHL200`**:
- **Wi-Fi / LAN Subnet:** `ITS-WIFI` (`172.16.0.0/22`, Gateway `172.16.3.254`)
- **HP LaserJet M208dw:** `NPI7BFAE4 (HP LaserJet M208dw)` — IP `172.16.1.120`
- **Epson EcoTank L8050:** `EPSONF02C57 (L8050 Series)` — IP `172.16.1.131`

### 4.1 Check Windows Printer Names, Bitmask Codes & LAN Ports
```powershell
Get-Printer | Select-Object Name, PortName, PrinterStatus, @{Name='Code';Expression={[int]$_.PrinterStatus}}, WorkOffline
Test-NetConnection -ComputerName 172.16.1.120 -Port 9100
Test-NetConnection -ComputerName 172.16.1.131 -Port 631
```

### 4.2 Inspect Active Windows Spooler Queue
```powershell
Get-PrintJob -PrinterName "NPI7BFAE4 (HP LaserJet M208dw)" | Select-Object Id, DocumentName, JobStatus
Get-PrintJob -PrinterName "EPSONF02C57 (L8050 Series)" | Select-Object Id, DocumentName, JobStatus
```

### 4.3 Run Hardware Probe & Image-to-A4 Fit Verification on Office PC
```powershell
cd C:\ApplyWizzPrint\windows-agent
.\.venv\Scripts\pytest -q
.\.venv\Scripts\python agent.py --check-printers
```
