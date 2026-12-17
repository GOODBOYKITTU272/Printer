# Product Requirements Document (`PRD.md`) — Apply Wizz Print

**Brand:** Apply Wizz (`Your Career Partner`) • **Domain:** `@applywizz.ai`  
**Printers:** HP LaserJet M208dw (B&W + Auto Duplex) & Epson EcoTank L8050 (Color, Single-Sided Only)

---

## 1. Product Overview & Vision
**Apply Wizz Print** turns the office printers on `ITS-WIFI` into a zero-friction, Xerox-shop-grade self-service print station. Employees scan a QR poster from any network, upload PDFs/images, verify their `@applywizz.ai` email once every 30 days, get real-time queue wait times (`ETA`), walk away while 40 jobs clear, receive an email **"Thanks, your print is ready!"**, and track every **Delivered / Undelivered / In-Progress** print in **My Prints**.

---

## 2. User Stories (25-Year Product Designer View)

### Employee Stories
- **US-1 (Instant Scan Diagnosis):** *As an employee scanning the QR code, I want to know immediately on Screen 1 if the HP or Epson printer is OFF or out of paper so I don't waste time uploading first.*
- **US-2 (Queue & Notify When Printer Is Off):** *As an employee arriving when a printer is turned off, I want the choice to turn it on or still submit my job and receive an email as soon as it prints.*
- **US-3 (Wait Time During Rush Hour):** *As an employee submitting during a 40-job backlog, I want to see my queue position (`#41`) and estimated wait time (`~5 mins`) so I can go back to my desk instead of crowding the printer.*
- **US-4 (Print Done Email + Screen):** *As an employee back at my desk, I want an email ("Thanks, your print is ready at HP M208dw!") and a clear Print Done confirmation screen when my pages come out.*
- **US-5 (My Prints History):** *As an employee staying logged in with my `@applywizz.ai` Email + OTP, I want a My Prints view showing my in-progress, delivered, and undelivered prints so I always know what printed and what failed.*
- **US-6 (Zero Driver / Zero Wi-Fi Hassle):** *As an employee on 4G/5G or guest Wi-Fi, I want to print B&W (double-sided) or Color (single-sided) in under 20 seconds.*

### Office Admin Stories
- **US-7 (`> 10` Page Cost Control):** *As an Admin, I want any print job exceeding 10 total output pages (`selected_pages × copies > 10`) to pause for my approval on `/admin`.*
- **US-8 (Zero-Maintenance Access List):** *As an Admin, I want to control employee access from one Google Sheet (`Employees` tab) and see every print outcome in `PrintLogs`.*

---

## 3. Core Features (v2 Complete Product Scope)
1. **Official Apply Wizz Brand UI:** `AW` rounded-square logo, `#0B1D33` Navy, `#1E1E1E` Jet Black, `#2C76FF` Bright Blue, `#29FE29` Fluorescent Green, `#FFDE59` Yellow, `#FF5C5C` Coral Red, `Noto Sans` + `Inter`.
2. **Pre-Scan Printer Health + "Queue Anyway" Option:** Immediate status on Screen 1; allows queuing up to 2 hours when printer is OFF with automatic print + email notification once powered on.
3. **2-Screen Employee Flow + Print Done Screen:**
   - **Screen 1:** Health Banner, PDF/Image Upload & Encryption Check, HP B&W vs Epson Color (Single-sided locked), Copies, Page Range, `> 10` Page Notice.
   - **Screen 2:** `@applywizz.ai` Email + OTP (30-day session) → **Live Queue Position & ETA** → **Print Done** screen.
4. **Completion & Exception Emails:**
   - `"Thanks, your print is ready at <Printer>!"` on completion.
   - Clear email notice if Admin declines or if printer stays offline/jammed.
5. **Persistent "My Prints" History (`/history`):** Shows In-Progress, Pending Approval, Delivered, and Undelivered jobs for the verified `@applywizz.ai` user.
6. **Hardware-Exact Agent (`windows-agent`):** HP M208dw (duplex + SNMP/Spooler) and Epson L8050 (forced simplex), running on the `ITS-WIFI` (`172.16.0.0/22`) Windows PC.
7. **Zero Document Retention:** Files purged immediately after `completed`, `rejected`, or `expired`.

---

## 4. Real-World Challenges & Mitigations
| Challenge | Product Solution |
| :--- | :--- |
| **40-job morning rush** | Real-time `queuePosition`, `pagesAhead`, and printer-speed-calibrated `etaSeconds` + completion email so nobody stands waiting blindly. |
| **Printer turned OFF overnight** | Shown right on Screen 1 at QR scan; employees can power it on (auto-detects in 5–10s) OR queue with 2h hold & email alert. |
| **Paper jam on job #15 of 40** | Windows Spooler watcher flags exact job #15 as `failed` (`Paper Out / Jam`), emails employee, and surfaces alert in `/admin` & `/history` so jobs don't silently vanish. |
| **Epson L8050 manual duplex popup** | Hardware invariant locks Color jobs to `single`-sided in UI, API, DB check constraint, and SumatraPDF CLI. |
| **Employee walks away & forgets if it printed** | Completion email + `/history` (`My Prints`) shows exact Delivered/Undelivered status anytime via Email+OTP session. |
