# ApplyWizz Snap — Master Pre-Push Test Case Scenarios

> **Mandatory Workflow Rule:** Before any code is committed or pushed to GitHub/Vercel, every scenario affected by a change MUST be listed here, automated checks must pass locally, and the owner (`Ramakrishna`) must verify the local build before pushing.

---

## 0. Mandatory Pre-Push Local Gate

Run all checks locally (`LOCAL_MODE=true`) after final edits:

```bash
# Web Portal Checks
cd /Users/ramakrishnachanda/Desktop/qr/apps/web
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e

# Windows Print Agent Checks (on Office Windows PC DESKTOP-3MHL200)
cd C:\ApplyWizzPrint\windows-agent
.\.venv\Scripts\pytest -q
```

---

## 1. Responsive Landing Studio & Multi-Viewport UI Scenarios (`TC-01` – `TC-04`)

| ID | Scenario | Device / Viewport | Expected Behavior | Verification |
|---|---|---|---|---|
| **TC-01** | Hero Studio Laptop First Load | Desktop `1280×800` | Opens full-width Deep Navy `#071221` 7/5 split workspace (NOT centered `max-w-md` phone box); left pane plays `/snap-intro.mp4` (`155 KB`, HTTP 200) above Drag & Drop upload box; right pane shows live `HP LaserJet M208dw` & `Epson EcoTank L8050` status cards + Ctrl+P Readiness; no white `Continue` footer strip before upload. | Automated E2E #21 + Local Chromium |
| **TC-02** | Hero Studio Mobile & Tablet | Phone `390×844` / Tablet `820×1024` | Clean responsive vertical stack; video scales cleanly; `Browse Files` reachable under thumb; zero horizontal scroll (`scrollWidth <= innerWidth`). | Local Chromium |
| **TC-03** | HTML5 Drag & Drop Upload | Desktop `1280×800` | Dropping a `.pdf` or `.png` onto the dropzone immediately inspects dimensions and transitions into the `max-w-5xl` split Print Dialog. | `HeroLandingStage.tsx` |
| **TC-04** | Step 2 & History Laptop Layout | Desktop `1280×800` | `VerifyPrintScreen` opens as `max-w-5xl` `5/7` Summary + OTP grid; `/history` uses `max-w-5xl` 2-column grid on desktop (`1` column on phone). | Automated E2E #21 + Local Chromium |

---

## 2. File Format, PDF Inspection & Real-World Document Scenarios (`TC-05` – `TC-11`)

| ID | Scenario | Input / File Type | Expected Behavior | Verification |
|---|---|---|---|---|
| **TC-05** | Standard A4 PDF (`<= 10p`) | `BR_POA format...pdf` (`210×297 mm`, 1p) | Advisor shows `A4 Portrait (210 × 297 mm)`; switching to `100% Actual size` does **NOT** trigger false edge-clipping warnings. | Unit (`print-layout.test.ts`) |
| **TC-06** | Large A4 PDF (`> 10p`) | `ApplyWizard_NFC_Partner_Review.pdf` (16p) | Regular employee & Operator see `Admin approval required (16 pages)`; Super Admin & Ops Admin print directly. | Unit + E2E #7, #16, #18 |
| **TC-07** | US Letter PDF on A4 Tray | `OPV Categories.pdf` (`215.9×279.4 mm`) | Advisor detects `Letter Portrait (216 × 279 mm)`, defaults to `Fit to Printable Area`, and warns if switched to `100% Actual size`. | Unit (`print-layout.test.ts`) |
| **TC-08** | Oversized Mobile Scanner PDF | `Scanned copy_261216_183734.pdf` (`381×508 mm`, 3p) | Advisor detects `Custom Portrait (381 × 508 mm)`, scales inside A4 cleanly via `Fit`, warns if switched to `100% Actual size`. | Unit + `pdfjs-dist` check |
| **TC-09** | Landscape / Mixed / Rotated PDF | Rotated `/Rotate: 90` Letter or 16:9 Slides | Auto-selects `Landscape`, flags mixed orientations if both Portrait & Landscape pages exist, recommends `Short edge` for 2-sided HP jobs. | Unit (`print-layout.test.ts`) |
| **TC-10** | Image With Unicode / Spaces | `Don’t reset. Rise. Staircase of progress.png` (`1.79 MB`) | Accepted cleanly (`image/png`), image orientation probed, storage path sanitized safely (`Don_t_reset._Rise._Staircase_of_progress.png`). | Automated E2E #22 |
| **TC-11** | Unsupported / Encrypted / >25MB Files | `.xlsx`, `.html`, `.zip`, password-locked PDF, >25 MB file | Client shows clear message (e.g. export Excel/Word as PDF first); Server `/api/uploads/prepare` & `/api/jobs` reject `400` and purge invalid drafts. | Automated E2E #9, #22 |

---

## 3. Windows `Ctrl+P` Print Settings & Hardware Pipeline (`TC-12` – `TC-17`)

| ID | Scenario | Settings Tested | Expected Behavior | Verification |
|---|---|---|---|---|
| **TC-12** | Scaling Modes + Paper Flag | `fit`, `actual` (`noscale`), `shrink`, `custom %` | Always emits `paper=A4`; pre-imposed jobs use Python A4 imposition + `noscale,paper=A4`. | `dispatcher.py` + `page_layout.py` |
| **TC-13** | N-up Pages Per Sheet | `pagesPerSheet: 1 | 2 | 4` | Preview shows `Side X / Y` grid (`p.1..p.4`); sheet count calculates `ceil(ceil(pages/nup)/duplex)`; approval still counts `selectedPages * copies`. | Unit (`print-layout.test.ts`) + E2E #20 |
| **TC-14** | Page Selection Modes | `all`, `odd`, `even`, `current`, `1-3, 5` | Web + API + Windows agent agree on exact page list; 1-page doc rejects `even` cleanly. | Unit + `preprocessor.py` |
| **TC-15** | Duplex Binding Edge | `long` vs `short` on HP M208dw | Landscape duplex defaults to `short` (`duplexshort`); Portrait duplex defaults to `long` (`duplexlong`). | E2E #20 + `dispatcher.py` |
| **TC-16** | Reverse Order & Uncollated Copies | `reverseOrder: true`, `collate: false` | Groups reversed pages before N-up slot placement; expands uncollated multi-copies deterministically. | E2E #20 + `test_preprocessor.py` |
| **TC-17** | Epson L8050 Duplex Invariant | Any Color job or B&W Epson fallback | UI disables 2-sided; backend + agent force `sides = "single"` (`simplex`), never popping Windows manual-flip modal. | E2E #6 + `test_preprocessor.py` |

---

## 4. Roles, Auth, Operations, Analytics & Storage Safety (`TC-18` – `TC-24`)

| ID | Scenario | Covered Flow | Expected Behavior | Verification |
|---|---|---|---|---|
| **TC-18** | ApplyWizz Email + Active Sheet Gate | Non-`@applywizz.ai`, `active=false`, live revocation | Blocked at OTP send and re-checked on job submit even with existing 30-day cookie. | Automated E2E #3, #10 |
| **TC-19** | 4-Tier Role Hierarchy | `super_admin` (Shyam/Jagan/Rama Krishna), `operations_admin` (Manisha), `operator` (Ranjith/Raju), `user` | Leadership & Ops Admin bypass `> 10` page approval; Operators & Users require approval `> 10` pages; Ops Admin cannot edit global policy or promote to `super_admin`; Operators cannot view `/api/admin/analytics`. | Unit + E2E #16, #17, #18 |
| **TC-20** | Operator Daily Operations | Morning/Night shift checklist + printer issue log | Operators submit checklists & report toner/paper/jam issues; visible immediately on `/admin/operations`. | Automated E2E #18, #19 |
| **TC-21** | Admin Analytics & Audit Logs | Approve / Reject / Policy update / Cost rates | Analytics KPIs aggregate sheets, cost (paise), top consumers; every admin action writes to `admin_audit_logs`. | Unit + E2E #19 |
| **TC-22** | Offline Printer Queue-Anyway | Printer/PC offline + `queueIfOffline: true` | Holds job cleanly up to 2h; claims automatically once heartbeat reports printer back online. | Automated E2E #12 |
| **TC-23** | Queue ETA & Print-Done Email Alerts | Multi-job queue `#3` + completion / failure | Calculates accurate queue position & pages ahead; sends IST time-based email (`print_ready` / `print_issue`). | Unit + E2E #13, #14 |
| **TC-24** | Zero Retention & Atomic Claim | Job completed / rejected / corrupt / cron expired | Immediately wipes uploaded bytes from storage & temp dir (`storage_path = null`); idempotency prevents duplicate print. | Automated E2E #5, #8, #9, #11 |

---

## 5. Sprint 2: Tiered Approvals, Paper-Out Shift Alerts, `/operator` & CI (`TC-25` – `TC-32`)

| ID | Scenario | Rules / Role | Expected Behavior | Verification |
|---|---|---|---|---|
| **TC-25** | Tiered Approval Boundaries (`1–10`, `11–30`, `> 30`) | Employee (`1–10` instant), Operator (`<= 30` approver), Manisha/Leadership (unlimited) | `1–10p` queues automatically; `11–30p` allows Ranjith/Raju OR Manisha/Leadership to approve/reject; `> 30p` blocks Operator with `403` and only allows Manisha/Leadership. | Unit (`permissions-analytics.test.ts`) + E2E #23 |
| **TC-26** | Tiered Alert Emails & Leadership Quiet | `11–30p` vs `> 30p` | `11–30p` emails `manishareddy@applywizz.ai` + active shift operator (`09:00–17:00` Ranjith / `20:00–05:00` Raju IST); `> 30p` emails **only** `manishareddy@applywizz.ai`. Leadership receives zero alert spam. | Unit + E2E #23 |
| **TC-27** | Idle Paper Out / Low Toner Numeric Codes | Windows `PrinterStatus` bitmasks (`16=PaperOut`, `8=Jam`, `131072=TonerLow`) + SNMP MIB | Windows agent decodes numeric codes & SNMP error flags cleanly even while idle (`paperOut: true`, `jammed: true`, `tonerLow: true`). | Python (`test_printer_health.py`) |
| **TC-28** | Paper-Out Shift Notification & No-Spam Guard | Heartbeat `paperOut: false -> true` | Auto-creates one open `paper_out` issue and emails active shift operator + `manishareddy@applywizz.ai`; repeat 10s heartbeats do not duplicate issues or emails. | Automated E2E #24 |
| **TC-29** | `/operator` Cross-Shift Handover & Resolve | Morning (`Ranjith`) ↔ Night (`Raju`) | Night shift reads Morning handover checklist; `/operator/queue` shows waiting print counts + `11–30p` approvals; operator resolves issue (`PATCH`) & escalates to Manisha. | Automated E2E #25 |
| **TC-30** | Employee Pending-Job Cancel | Regular employee cancelling own `pending_approval` job | `POST /api/jobs/[id]/cancel` sets `decision_type = 'cancelled'`, `status = 'rejected'`, clears storage, prevents printing. | Automated E2E #26 |
| **TC-31** | Windows Agent Boot Recovery | Office PC restarts while a job stayed stuck in `printing` | On startup before claiming new jobs, agent resets or fails interrupted `printing` jobs cleanly rather than stranding queue. | `agent.py` startup reconciliation |
| **TC-32** | GitHub Actions CI Pipeline | `.github/workflows/ci.yml` | Runs Web (`typecheck`, `lint`, `test`, `build`, `test:e2e`) + Python (`pytest`) automatically on every push & PR to `main`. | `.github/workflows/ci.yml` |

---

## 6. Reliability, Full-Page Image Fit, Quarantine & Retry UX (`TC-33` – `TC-40`)

| ID | Scenario | Covered Flow | Expected Behavior | Verification |
|---|---|---|---|---|
| **TC-33** | Image Full-Page A4 Scaling (`fit`) | `864×1152` PNG poster uploaded with default `Fit to Printable Area` | `convert_image_to_a4_pdf` scales UP via `ImageOps.contain` so embedded bitmap fills A4 printable area (`width >= 2100 px`, `height >= 2800 px` at 300 DPI) matching live CSS preview instead of printing at 35% size. | Python (`test_preprocessor.py`) |
| **TC-34** | Image Shrink-Only & Custom Margins | `864×1152` PNG under `shrink`, `4000×6000` under `shrink`, `2-up` with `minimum` margins | `shrink` preserves small image dimensions without stretching while shrinking oversized images; `2-up` saves clean edge-to-edge intermediate without double margins. | Python (`test_preprocessor.py`) |
| **TC-35** | Cover-Open & Fast-Fail Handshake | SNMP cover/door open bit `0x04` + unresponsive spooler >25s | Agent flags `cover_open` / `online=False`; `dispatcher.py` fast-fails unresponsive hardware at `25s` instead of hanging `90–178s`. | Python (`test_printer_health.py`) |
| **TC-36** | Timeout Auto-Quarantine & Recovery | Job fails with hardware timeout on Epson L8050 | `agent_state` marks Epson `status: "needs_attention"` (`online: false`), surfaces `Needs Attention` banner on `/`, alerts Manisha/shift operator once, and clears automatically when healthy heartbeat returns. | Automated E2E #27 |
| **TC-37** | Option A 15-Min Retry & HP Fallback | Failed job with unexpired `storage_path` | Failed job keeps file for `15 minutes` (auto-purged on expiry); `POST /api/jobs/[id]/retry` re-queues on Epson or falls back to `hp_m208dw` B&W moving `storage_path` safely (preventing duplicate retries). | Automated E2E #28 |
| **TC-38** | Canonical Email URL & Dark-Mode Palette | Webhook from `.vercel.app` host triggers `print_issue` email | `getAppUrl(req)` prefers `NEXT_PUBLIC_APP_URL` (`https://snap.applywizz.ai/history`); failure email uses `#0B1220` header, `#DC2626` solid `NEEDS ATTENTION` badge, highlighted `Reason`, and matching 15-min retention copy. | Unit (`reliability-email.test.ts`) + E2E #27 |
| **TC-39** | Queue Elapsed Timer & Auto-Submit OTP | `VerifyPrintScreen` (`1280×800`) | Entering 6th OTP digit triggers verification automatically; `"printing"` replaces static ETA with elapsed wait guidance after `15s`; `Continue` footer never overlaps `More settings`. | `VerifyPrintScreen.tsx` + `UploadConfigScreen.tsx` |
| **TC-40** | Singular / Plural Copy Precision | `1` page / `1` sheet / desktop browser | Uses exact `"1 page"`, `"1 A4 sheet"`, and `"on this device"` across dialog, summary pills, email text, and `/history`. | Unit (`reliability-email.test.ts`) |

---

## 7. `unslop` Design & Copy Quality Gate (`TC-41` – `TC-45` — Implemented Locally)

| ID | Scenario | Target Area | Expected Standard (`heydamir/unslop`) | Verification |
|---|---|---|---|---|
| **TC-41** | Consistent Light Workbench Theme | `/` before vs after upload | No jarring dark `#071221` to `#F5F5F5` flash upon upload; unified off-white `#F8FAFC` / `#FFFFFF` paper aesthetic anchored by calm `#0B1D33` header. | Visual Chrome Review |
| **TC-42** | Palette & Restraint Audit | Global tokens & badges | Zero neon `#29FE29` or `#FFDE59` glows; single `#2563EB` ink-blue accent + earthy semantic green/amber/red tones (`emerald-700`, `amber-700`, `red-700`). | Visual + `rg` token audit |
| **TC-43** | Zero AI Copy / Emoji Hype | `greetings.ts`, `VerifyPrintScreen.tsx` | Zero hype exclamation marks, zero emojis (`☕/🍱/⚡/✨/🎉/🦉`), and `<Sparkles />` replaced by crisp `SlidersHorizontal` / `Scan` line icons. | Unit (`greetings.test.ts`) + `rg` |
| **TC-44** | Type & Radius Discipline | `layout.tsx`, `Primitives.tsx` | Single clean sans font (`Inter`) + `JetBrains Mono` with `tabular-nums` on counts/ETA/OTP; disciplined nested corners (`rounded-xl` → `rounded-lg` → `rounded-md`) replacing `rounded-full` pill soup. | Visual Desktop & Mobile |
| **TC-45** | Focus Hierarchy & Clean Motion | Primary CTA & transitions | One unmistakable primary action per screen; quiet ghost secondary buttons; `150ms` `transition-colors` only (zero `transition-all` bounce). | Visual Chrome Review |
| **TC-46** | Header Logo Contrast & Mobile No-Wrap | `<ApplyWizzLogo />`, Step 2 (`VerifyPrintScreen`), `/history`, `email-layout.ts` | `Aw` SVG tile has crisp `#132945` fill + `#284B7A` stroke on `#0B1D33`; web and email share `#34D399` emerald branding; `390px` phone headers show single-line `Back`, `ApplyWizz SNAP`, `My Prints`, `2/2` with zero truncation or wrapping. | Unit + Visual Mobile Review |
| **TC-47** | Plain-English Offline Explanation | `explainPrinterStatus`, `HeroLandingStage`, `AnalyticsWidgets` | Technical printer states (`Unreachable on ITS LAN`, `Work Offline`, `PaperOut`, `Print PC offline`) always display clear plain-English explanations directly on Landing and Admin/Operator cards. | Unit + Browser Check |
| **TC-48** | Idle Offline Shift Alert & Deep-Link | `POST /api/agent/heartbeat`, `sendPrinterAlertEmail`, `/admin/login?next=` | Printer transition from `online: true` to `online: false` opens an `offline` issue and emails the active IST shift assistant (`Ranjith` 9 AM–5 PM / `Raju` 8 PM–5 AM) + `Manisha` with deep-link directly to their account (`/operator?checkPrinter=...`, preserved across `/admin/login?next=...`). | `npm run test:e2e` |
| **TC-49** | Operator Mandatory Reconfirmation Dialog | `/operator` *"Printer Check & Feedback"* modal | Clicking `"Yes, it was OFF — I turned it ON"` resolves open offline issue and refreshes live status; clicking `"No — Printer is ON physically"` forces a mandatory 3-check Reconfirmation Dialog explaining the portal's plain-English diagnostic before escalating a discrepancy alert to Manisha. | `npm run test:e2e` + UI Check |
| **TC-50** | Windows `pytest.ini` Quick Discovery | `windows-agent/pytest.ini` | Running `pytest -q` inside `windows-agent` resolves `pythonpath = .` and `testpaths = tests` cleanly in `< 2s` without scanning `.venv` or raising `ModuleNotFoundError`. | `pytest -q` |
