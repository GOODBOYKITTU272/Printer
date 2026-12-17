# Real Test Queries & E2E Verification Suite (`TEST_QUERIES.md`)

All real SQL queries, local/cloud HTTP E2E queries, and `ITS-WIFI` (`172.16.0.0/22`) hardware queries for **ApplyWizz QR Print**.

---

## 1. Automated E2E Test Suite Command
Runs all 15 real end-to-end scenarios against a live Next.js server (`http://127.0.0.1:3099`) backed by SQLite (`apps/web/.local-data/applywizz_print.sqlite`), local signed file storage, `email_outbox.json`, and `employees.csv`:

```bash
cd /Users/ramakrishnachanda/Desktop/qr/apps/web
npm run build
npm run test:e2e
```

---

## 2. Database Verification Queries (SQLite Local & PostgreSQL Supabase)

### 2.1 Inspect All Print Jobs & Approval Routing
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
  target_printer,
  requires_approval,
  status,
  created_at,
  completed_at
FROM print_jobs
ORDER BY created_at DESC
LIMIT 25;
```

### 2.2 Check Jobs Waiting for Admin Approval (`> 10` Pages)
```sql
SELECT
  id,
  employee_email,
  file_name,
  total_print_pages,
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

### 2.4 Verify Zero File Retention After Completion / Rejection (Must Return 0 Rows)
```sql
SELECT id, file_name, status, storage_path
FROM print_jobs
WHERE status IN ('completed', 'rejected', 'expired')
  AND storage_path IS NOT NULL;
```

### 2.5 Check Live Windows Print Agent Heartbeat & Printer Telemetry
```sql
SELECT
  agent_id,
  pc_name,
  last_seen_at,
  bw_fallback_to_epson,
  approval_page_threshold,
  hp_status,
  epson_status
FROM agent_state;
```

### 2.6 Check Active Employees Cache & Recent OTP Rate Limits
```sql
SELECT email, name, employee_id, active, synced_at
FROM employees_cache
ORDER BY email;

SELECT email, attempts, expires_at, used_at, created_at
FROM otp_challenges
ORDER BY created_at DESC
LIMIT 20;
```

### 2.7 Test Atomic Job Claim RPC (PostgreSQL / Supabase)
```sql
SELECT * FROM public.claim_next_print_job();
```

---

## 3. Real End-to-End HTTP `curl` Test Queries (`http://localhost:3000`)

### 3.1 Simulate Office Windows Agent Heartbeat
```bash
curl -s -X POST http://localhost:3000/api/agent/heartbeat \
  -H "Authorization: Bearer local-dev-agent-key-applywizz" \
  -H "Content-Type: application/json" \
  -d '{
    "agentId": "office-its-win01",
    "pcName": "APPLYWIZZ-PRINT-PC",
    "hp": { "online": true, "status": "normal", "detail": "Ready", "pageCount": 1200 },
    "epson": { "online": true, "status": "normal", "detail": "Ready", "pageCount": null }
  }'
```

### 3.2 Check Live System & Printer Status
```bash
curl -s http://localhost:3000/api/system/status | jq .
```

### 3.3 Request OTP (`@applywizz.ai`) & Read Local OTP (Local Mode Only)
```bash
curl -s -X POST http://localhost:3000/api/auth/send-otp \
  -H "Content-Type: application/json" \
  -d '{"email":"alex@applywizz.ai"}'

curl -s http://localhost:3000/api/dev/last-otp
```

### 3.4 Verify OTP & Save 30-Day Cookie (`emp_cookies.txt`)
```bash
curl -s -c emp_cookies.txt -X POST http://localhost:3000/api/auth/verify-otp \
  -H "Content-Type: application/json" \
  -d '{"email":"alex@applywizz.ai","otp":"<6_DIGIT_OTP>"}'
```

### 3.5 Prepare Signed Upload & Submit Print Job
```bash
curl -s -X POST http://localhost:3000/api/uploads/prepare \
  -H "Content-Type: application/json" \
  -d '{"fileName":"sample.pdf","fileMime":"application/pdf","fileSizeBytes":10240,"sourcePageCount":4}'

# Upload binary file to the returned signedUrl:
curl -s -X PUT "<SIGNED_URL>" -H "Content-Type: application/pdf" --data-binary @sample.pdf

# Submit print job:
curl -s -b emp_cookies.txt -X POST http://localhost:3000/api/jobs \
  -H "Content-Type: application/json" \
  -d '{
    "draftId": "<DRAFT_ID>",
    "idempotencyKey": "test-job-0001",
    "colorMode": "bw",
    "sides": "double",
    "copies": 1,
    "pageRange": "1-3"
  }'
```

### 3.6 Admin Login, Dashboard & Approve (`> 10` Pages)
```bash
curl -s -c admin_cookies.txt -X POST http://localhost:3000/api/admin/login \
  -H "Content-Type: application/json" \
  -d '{"password":"applywizz-admin-local"}'

curl -s -b admin_cookies.txt http://localhost:3000/api/admin/dashboard | jq .

curl -s -b admin_cookies.txt -X POST http://localhost:3000/api/admin/jobs/<JOB_ID>/approve
```

### 3.7 Agent Claim & Complete Print Job
```bash
curl -s -X POST http://localhost:3000/api/agent/claim \
  -H "Authorization: Bearer local-dev-agent-key-applywizz"

curl -s -X POST http://localhost:3000/api/agent/jobs/<JOB_ID>/complete \
  -H "Authorization: Bearer local-dev-agent-key-applywizz" \
  -H "Content-Type: application/json" \
  -d '{"status":"completed","windowsJobId":"101","confirmedPages":3}'
```

### 3.8 Trigger Expiry Cleanup Sweep
```bash
curl -s -X POST http://localhost:3000/api/cron/cleanup \
  -H "Authorization: Bearer local-dev-cron-secret"
```

### 3.9 Queue-Anyway While Printer Is Off + Check My Prints & Email Outbox
```bash
# Submit with queueIfOffline=true when HP M208dw is offline
curl -s -b emp_cookies.txt -X POST http://localhost:3000/api/jobs \
  -H "Content-Type: application/json" \
  -d '{
    "draftId": "<DRAFT_ID>",
    "idempotencyKey": "offline-queue-0001",
    "colorMode": "bw",
    "sides": "double",
    "copies": 1,
    "pageRange": "all",
    "queueIfOffline": true
  }'

# Check persistent My Prints history (In Progress, Delivered, Undelivered)
curl -s -b emp_cookies.txt http://localhost:3000/api/my-prints | jq .

# Inspect local email outbox (OTP, Print Ready, Print Issue, Admin Alerts)
curl -s http://localhost:3000/api/dev/outbox | jq .
```

---

## 4. `ITS-WIFI` (`172.16.0.0/22`) Printer & Windows Spooler Verification Queries

Observed office network details:
- **Wi-Fi SSID:** `ITS-WIFI`
- **Subnet:** `172.16.0.0/22` (Subnet Mask `255.255.252.0`)
- **Router / Gateway:** `172.16.3.254`

### 4.1 Discover Printer IPs & Ports on Windows (Run on Office PC)
```powershell
# List installed printers and their IP ports in Windows
Get-Printer | Select-Object Name, PortName, PrinterStatus, WorkOffline
Get-PrinterPort | Select-Object Name, PrinterHostAddress

# Test Raw 9100 & IPP 631 connectivity to HP M208dw and Epson L8050
Test-NetConnection -ComputerName <HP_IP> -Port 9100
Test-NetConnection -ComputerName <HP_IP> -Port 631
Test-NetConnection -ComputerName <EPSON_IP> -Port 9100
Test-NetConnection -ComputerName <EPSON_IP> -Port 631
```

### 4.2 Inspect Active Windows Print Queue
```powershell
Get-PrintJob -PrinterName "HP LaserJet M208dw" | Select-Object Id, DocumentName, JobStatus
Get-PrintJob -PrinterName "EPSON L8050 Series" | Select-Object Id, DocumentName, JobStatus
```

### 4.3 Run Windows Print Agent Hardware Probe
```powershell
cd windows-agent
.\.venv\Scripts\python agent.py --check-printers
```
