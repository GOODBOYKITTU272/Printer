# Agent Instructions (AGENTS.md)

## Project Context
**ApplyWizz QR Print** is a zero-Wi-Fi office QR printing platform for **ApplyWizz** (`@applywizz.ai`).
- **Cloud Portal:** Next.js 15 (App Router, TypeScript, Tailwind CSS) + Supabase (PostgreSQL + Private Storage) + Google Sheets API (`Employees` & `PrintLogs`) + Email OTP (`@applywizz.ai` with 30-day trusted device session).
- **Local Print Agent:** Python 3.11+ service running on the office Windows PC on the `ITS` network, dispatching jobs to **HP LaserJet M208dw** (B&W + Auto Duplex) and **Epson EcoTank L8050** (Color, Single-sided only).

---

## Before You Start
Read these living source-of-truth documents in order before writing or modifying code:
1. [docs/PRD.md](docs/PRD.md) — Product scope, `> 10 pages` admin approval rule, hardware routing, user stories.
2. [docs/TRD.md](docs/TRD.md) — Tech stack, API contracts, state machine, Windows Print Agent internals.
3. [docs/APP_FLOW.md](docs/APP_FLOW.md) — Every screen, click, auth path, edge/error/empty state, and redirect.
4. [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) — Colors, typography, spacing, components, mobile-first (`360px–430px`) precision rules.
5. [docs/BACKEND_SCHEMA.md](docs/BACKEND_SCHEMA.md) — PostgreSQL DDL, indexes, RLS rules, storage lifecycle, API map.
6. [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md) — Exact 8-phase build order and Done Criteria.
7. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — High-level system topology, folder layout, and deployment overview.
8. [docs/TEST_SCENARIOS.md](docs/TEST_SCENARIOS.md) — Mandatory Pre-Push test cases matrix (must stay updated and green before any push).

Inspect existing components, types, and utilities before creating new ones.

---

## General Rules
- **TypeScript strict mode** across the Next.js portal (`apps/web`); typed Python (`type hints` + clear docstrings) in `windows-agent/`.
- Reuse existing UI primitives (`Button`, `Card`, `SegmentedToggle`, `StatusBadge`) from `src/components/ui/` instead of duplicating Tailwind styles.
- Keep functions small, single-purpose, and modular; never duplicate validation logic between Screen 1/2 and API routes (share schemas/helpers in `src/lib/`).
- Ask before changing core architecture, adding heavy dependencies, or modifying the `> 10 pages` approval threshold or hardware printer routing rules.

---

## Hardware & Domain Invariants (Never Break)
1. **Epson EcoTank L8050 is Single-Sided Only:** Never pass duplex flags to the Epson L8050; force `sides = 'single'` in both the UI and server/agent for Color jobs (and any Epson fallback job) so Windows never opens a manual-flip modal dialog.
2. **HP LaserJet M208dw is B&W + Auto Duplex:** Route Black & White jobs to HP M208dw with `single` or `double` support.
3. **> 10 Pages Admin Approval:** Whenever `selected_page_count * copies > 10`, job status MUST enter `pending_approval` (never `queued`).
4. **ApplyWizz Email Gate:** Enforce `@applywizz.ai` domain AND live `Active = TRUE` in Google Sheets `Employees` tab (never trust a 30-day session cookie without re-checking active status at job submission).
5. **Zero File Retention:** Delete uploaded files from Supabase Storage and Windows `temp/` immediately upon `completed` or `rejected` status.

---

## Design Rules
- Follow [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) strictly.
- **Mobile-First Precision:** Employee routes (`/`) must fit cleanly on `360px–430px` viewports with zero horizontal overflow, `100dvh` + `env(safe-area-inset-bottom)` sticky bottom action bar, `>= 44px` touch targets, and `>= 16px` input font sizes (prevents iOS Safari zoom).
- **2-Screen Employee Flow:** Keep Screen 1 (Upload & Print Settings) and Screen 2 (Email OTP & Live Print Status) strictly separated and uncluttered.

---

## Security Rules
- Never expose `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, `AGENT_API_KEY`, `ADMIN_PASSWORD`, `RESEND_API_KEY`, or `GOOGLE_SERVICE_ACCOUNT_JSON` to client bundles or logs.
- Validate file MIME type, size (`<= 25 MB`), PDF encryption/corruption, and page ranges server-side (never rely only on client validation).
- Protect `/api/agent/*` with `Authorization: Bearer <AGENT_API_KEY>` and `/api/admin/*` with a signed HTTP-only Admin session cookie.
- Use atomic Postgres updates (`idempotency_key` + `FOR UPDATE SKIP LOCKED`) so jobs never double-print.

---

## Commands
### Cloud Portal (`apps/web`)
```bash
npm install
npm run dev
npm run lint
npm run typecheck
npm run build
npm test
```

### Windows Print Agent (`windows-agent`)
```bash
pip install -r requirements.txt
python agent.py --check-printers
python agent.py
pytest
```

---

## Boundaries
Do NOT do any of the following without explicit user approval:
- Remove or bypass the `> 10 pages` Admin Approval requirement.
- Add payment/billing flows.
- Enable automatic duplex on `Epson L8050`.
- Store uploaded employee documents permanently or log document contents.
- Push directly to production or run destructive DB migrations without reviewing.
- Commit or push new changes to GitHub before adding/updating test scenarios in [docs/TEST_SCENARIOS.md](docs/TEST_SCENARIOS.md), running all unit + E2E tests cleanly on local, and receiving owner sign-off after physical review.
