# App Flow — Complete Product Journeys & Edge Workflows (`APP_FLOW.md`)

**Product:** Apply Wizz Print (`@applywizz.ai`)  
**Entry Point:** QR Poster beside printers (`/` or `/history`)

---

## 1. Routes Map

| Route | Purpose | Auth |
| :--- | :--- | :--- |
| `/` | **Employee Flow:** Screen 1 (Scan → Health + Upload + Options) → Screen 2 (Email OTP → Live Queue & ETA → **Print Done** screen) | Lazy OTP on Screen 2 (30-day session) |
| `/history` | **My Prints:** View all past **In Progress**, **Waiting Approval**, **Delivered ✓**, and **Undelivered / Failed ✕** jobs | `@applywizz.ai` Email + OTP session |
| `/admin/login` | Admin passcode login | Public |
| `/admin` | Pending `> 10` page approvals, Live HP/Epson/PC health, 40-job queue depth, Epson fallback toggle | `aw_admin_session` |
| `/admin/poster` | Branded `#0B1D33` + `#29FE29` + `#2C76FF` A4 Apply Wizz QR Poster | `aw_admin_session` |

---

## 2. Critical Real-World Workflows

### Workflow A: What Happens When a Printer Is OFF? (Known at Point of Scan!)
1. **Detected Immediately at Scan (`/`):** Screen 1 loads `/api/system/status` within 200ms and shows exact status **before** the employee uploads anything.
2. **Banner + Two Actionable Choices (Never a Dead End):**
   - **If HP M208dw is OFF (or Epson L8050 is OFF):**
     - Clear `#FF5C5C` alert right at the top: *"HP LaserJet M208dw is currently OFF. Turn it on to print right away — or submit anyway and we'll email you once it prints."*
     - **Option 1 (Turn it ON):** Screen polls every 5s; the moment they switch the printer on, the badge flips green to `Ready` automatically.
     - **Option 2 (Queue & Email Me When Printed):** Employee can still upload, verify `@applywizz.ai`, and submit into a **`waiting_printer`** / **`queued`** state (`2-hour` hold). As soon as IT/staff turns the printer ON, the Windows agent prints it automatically and emails *"Thanks, your print is ready!"*.
     - **Option 3 (B&W Fallback):** If HP is OFF and Epson is ON (and Admin enabled fallback), Screen 1 offers single-sided B&W via Epson.

### Workflow B: 40-Job Surge — Queue Position, ETA & Email Notification
1. Suppose **40 jobs** (`~120 pages`) are currently ahead in the queue.
2. On Screen 2 (immediately after tapping **Print Now**):
   - System calculates `jobsAhead`, `pagesAhead`, and realistic printer throughput:
     - **HP LaserJet M208dw:** `~28 ppm` (`~2.2s/page` + 4s job overhead)
     - **Epson EcoTank L8050:** `~8 ipm` (`~7.5s/page` + 5s job overhead)
   - Screen 2 displays:
     - **Queue Position:** `#41 in queue (40 jobs / 118 pages ahead)`
     - **Estimated Wait Time:** `~4 min 35 sec` (live countdown/updates every 3s)
     - **Reassurance Message:** *"Feel free to head back to your desk — we'll email **alex@applywizz.ai** the moment your print finishes."*
3. **When Print Finishes ("Print Done" Screen + Email):**
   - Windows agent confirms spooler/SNMP completion → Backend deletes file → Sends **"Thanks, your print is ready at HP LaserJet M208dw!"** email → Screen 2 transitions to the **Print Done** screen with exact pickup printer (`HP M208dw` vs `Epson L8050`), pages printed, and timestamp.

### Workflow C: "My Prints" Persistent History (`/history`)
1. Top-right header on `/` shows **`My Prints`** (with an active dot/count if any job is queued/printing/pending).
2. If employee already has the 30-day Email OTP cookie: opens `/history` immediately showing their jobs grouped cleanly:
   - **Active (`Queued`, `Printing`, `Waiting Approval`, `Waiting for Printer`):** shows live queue `#` & ETA.
   - **Delivered (`Completed ✓`):** shows file name, pages, printer (`HP M208dw` / `Epson L8050`), completion time.
   - **Undelivered (`Failed`, `Declined`, `Expired ✕`):** shows exact reason (`Paper Out`, `Printer Offline > 2h`, `Declined by Admin`) — **never stores document content**.
3. If employee is on a new phone/browser: `/history` prompts for `@applywizz.ai` + 6-digit OTP to unlock their history.
