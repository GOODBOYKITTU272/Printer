# Implementation Plan — v2 Product Upgrade (`IMPLEMENTATION_PLAN.md`)

All core infrastructure (SQLite/Supabase, `LOCAL_MODE`, APIs, Windows Agent, 11 E2E tests) is built and passing. Next upgrade aligns the product 100% with **Apply Wizz Brand Guidelines** and the **25-Year Product Designer workflows**:

---

## Upgrade Phase A: Apply Wizz Official Brand System & Logo
- [ ] Replace generic styling in `layout.tsx`, `globals.css`, and `Primitives.tsx` with Apply Wizz tokens (`Noto Sans` + `Inter`, `#0B1D33`, `#1E1E1E`, `#2C76FF`, `#29FE29`, `#F5F5F5`, `#EFFBFF`, `#FFDE59`, `#FF5C5C`).
- [ ] Add reusable `ApplyWizzLogo` SVG component (matching the exact `AW` rounded-square icon from the Brand Guidelines PDF) + `icon.svg` favicon (`32×32`).
- [ ] Brand `/admin/poster` with `#0B1D33` Navy header, `AW` logo, and Apply Wizz tagline.

## Upgrade Phase B: Queue Position, ETA Wait-Time & Offline-Queue Workflow
- [ ] Add `getQueueStatsForJob(job)` helper computing `queuePosition`, `jobsAhead`, `pagesAhead`, and `etaSeconds` (`HP M208dw ~28 ppm`, `Epson L8050 ~8 ipm`).
- [ ] Update `POST /api/jobs` and Screen 1 so if a printer is currently **OFF** (and employee wants to wait), they can optionally submit with `queueIfOffline: true` (held `2 hours`, printed automatically once printer turns ON) OR wait on Screen 1 as status auto-refreshes every 5s.
- [ ] Enhance `GET /api/jobs/[id]` to return live `{ queuePosition, jobsAhead, pagesAhead, etaSeconds }`.

## Upgrade Phase C: Completion / Failure Email Notifications
- [ ] Add `sendPrintReadyEmail(job)` (`"Thanks, your print is ready for pickup at HP LaserJet M208dw!"`) and `sendPrintIssueEmail(job)` (declined by Admin / failed / expired) in `src/lib/email.ts`.
- [ ] Trigger automatically inside `/api/agent/jobs/[id]/complete` and `/api/admin/jobs/[id]/reject`, plus record outbox entries in `.local-data/email_outbox.json` in `LOCAL_MODE` so E2E tests verify real email notifications!

## Upgrade Phase D: "Print Done" Screen & Persistent "My Prints" History (`/history`)
- [ ] Upgrade Screen 2 to include live **Queue Position + ETA countdown** during 40-job rushes and a dedicated **Print Done** celebration state showing pickup printer, pages, time, and email confirmation.
- [ ] Add `GET /api/my-prints` (authenticated by `@applywizz.ai` 30-day session cookie) returning the employee's `inProgress`, `delivered`, and `undelivered` jobs (with live ETA for queued jobs).
- [ ] Build `/history` page (**My Prints**) with Email + OTP login if unauthenticated, status tabs (`All`, `In Progress`, `Delivered`, `Undelivered`), and quick navigation back to `/` (`New Print`).

## Upgrade Phase E: Expand Real E2E Tests & Save All New Queries
- [ ] Add E2E tests covering: 40-job queue ETA calculation, `"Print Ready"` email delivery, offline-printer `"Queue Anyway"` flow, and `/api/my-prints` Delivered vs Undelivered history filtering.
- [ ] Update `docs/TEST_QUERIES.md` and run full `typecheck`, `lint`, `unit tests`, `next build`, and `npm run test:e2e`.
