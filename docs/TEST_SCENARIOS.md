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
