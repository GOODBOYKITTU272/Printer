# ApplyWizz QR Print

Zero-Wi-Fi office QR printing system for **ApplyWizz** (`@applywizz.ai`) connecting employees' phones over the internet to your office **HP LaserJet M208dw** (B&W + Auto Duplex) and **Epson EcoTank L8050** (Color, Single-sided) on the `ITS` network.

---

## Documentation Suite
- [AGENTS.md](AGENTS.md) — Agent coding & security rules
- [docs/PRD.md](docs/PRD.md) — Product requirements & `> 10` page approval rule
- [docs/TRD.md](docs/TRD.md) — Technical spec & agent design
- [docs/APP_FLOW.md](docs/APP_FLOW.md) — 2-screen navigation & edge cases
- [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) — Mobile UI tokens & layout rules
- [docs/BACKEND_SCHEMA.md](docs/BACKEND_SCHEMA.md) — Postgres DDL, RLS & storage lifecycle
- [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md) — Phased build plan

---

## Setup Guide

### 1. Supabase (Database & Private Storage)
1. Create a Supabase project.
2. Run the SQL migration in [supabase/migrations/001_initial_schema.sql](supabase/migrations/001_initial_schema.sql) inside Supabase SQL Editor.
3. Copy your Project URL and `service_role` key.

### 2. Google Sheet (`Employees` + `PrintLogs`)
1. Create a Google Sheet with two tabs:
   - **`Employees`**: Columns `Email` | `Name` | `Employee_ID` | `Active` (`TRUE` / `FALSE`)
   - **`PrintLogs`**: Columns `Timestamp` | `Job_ID` | `Email` | `Employee_ID` | `File_Name` | `Selected_Pages` | `Copies` | `Total_Print_Pages` | `Color_Mode` | `Printer` | `Sides` | `Approval_Status` | `Approved_By` | `Print_Status`
2. Create a Google Cloud Service Account, enable Google Sheets API, download the JSON key, and **Share** the Google Sheet (Editor access) with the service account email.

### 3. Deploy Cloud Portal (`apps/web`) to Vercel
1. Set Root Directory in Vercel to `apps/web`.
2. Add all environment variables from [apps/web/.env.example](apps/web/.env.example).
3. Deploy!

### 4. Office Windows PC (`windows-agent`) on `ITS` Network
1. Assign **Static / Reserved DHCP IPs** on the `ITS` router to `HP LaserJet M208dw` and `Epson EcoTank L8050`.
2. Add both printers in Windows via **Standard TCP/IP Ports** (not WSD) and test printing from Windows.
3. Disable Sleep/Hibernate on the Windows PC.
4. Install **Python 3.11+** and **SumatraPDF**.
5. Inside `windows-agent\`:
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\pip install -r requirements.txt
   copy .env.example .env
   # Edit .env with PORTAL_URL, AGENT_API_KEY, printer names & IPs
   .\.venv\Scripts\python agent.py --check-printers
   ```
6. Register auto-start background service (Run PowerShell as Administrator):
   ```powershell
   .\install-service.ps1
   ```

### 5. Print QR Poster
1. Open `https://<your-domain>/admin` and log in with `ADMIN_PASSWORD`.
2. Open **QR Poster** (`/admin/poster`), print it, and stick it above the printers!
