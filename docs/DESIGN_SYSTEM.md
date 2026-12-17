# Design System (`DESIGN_SYSTEM.md`) — Apply Wizz Official Brand

Aligned with **Apply Wizz – Full Brand Guidelines (Version 1.0)** (`Your Career Partner`).

---

## 1. Brand Direction & Voice
- **Logo:** Rounded-square dark icon (`AW` in Bright Blue `#2C76FF` + Fluorescent Green `#29FE29`) + `APPLY WIZZ` wordmark (`Apply Wizz Print`). Maintain `>= 0.5x` icon width clear space; minimum icon-only size `24px`; favicon `32×32px`.
- **Voice & Tone:** Friendly, clear, supportive, never overpromising, professional with a youthful touch.
- **Visual Principle:** Maintain generous white space, one primary message per screen/step, rounded buttons/icons (no sharp corners), crisp contrast on both light (`#FFFFFF`/`#F5F5F5`) and dark Navy (`#0B1D33`) surfaces.

---

## 2. Official Color Tokens

| Token | Hex | Brand Role & Usage |
| :--- | :--- | :--- |
| `--brand-navy` | `#0B1D33` | Preferred dark header / QR poster hero / logo container |
| `--brand-black` | `#1E1E1E` | Primary headings, active text, button text on `#29FE29` |
| `--brand-deep-gray` | `#1A1A1A` | Dark UI cards / subtle black icon container |
| `--brand-blue` | `#2C76FF` | Primary CTA buttons on white backgrounds, active selections, links |
| `--brand-green` | `#29FE29` | Signature success accent, Print Done highlight, Ready indicators (pair with `#1E1E1E` text for contrast) |
| `--bg-canvas` | `#F5F5F5` | Soft Gray page canvas |
| `--bg-surface` | `#FFFFFF` | Cards, upload box, sticky bottom bar |
| `--bg-blue-tint` | `#EFFBFF` | Selected Print Mode card fill, info callouts, OTP badge |
| `--accent-yellow` | `#FFDE59` | Highlight / `> 10` pages Admin Approval notice / Queue wait notice (pair with `#1E1E1E` text) |
| `--accent-coral` | `#FF5C5C` | Warning / Alert / Printer Offline / Undelivered error |
| `--border-default` | `#E2E8F0` | Card & input borders |
| `--text-muted` | `#64748B` | Secondary helper captions |

*(Contrast Guardrail: Never put white text on `#29FE29` or `#FFDE59`; always use Jet Black `#1E1E1E` text on Fluorescent Green and Yellow surfaces. Use `#FFFFFF` text on `#2C76FF`, `#0B1D33`, `#1E1E1E`, and `#FF5C5C`.)*

---

## 3. Typography
- **Primary Font:** `Noto Sans` (headings & body copy)
- **Accent Font:** `Inter` (buttons, labels, badges, metadata) + `JetBrains Mono` (OTP boxes, job IDs, ETA timers)
- **Scale (Mobile-First):**
  - Hero / Poster Display: `32px–42px` (`Noto Sans` Bold/Medium)
  - Screen Title: `18px` (`Noto Sans` Bold)
  - Card Title / Option Label: `14px–16px` (`Noto Sans` / `Inter` Semibold)
  - Body Copy: `16px` (`Noto Sans` Regular — prevents iOS Safari zoom on inputs)
  - Meta / Captions: `13px` (`Inter` Regular/Light)

---

## 4. Spacing, Radius & Components
- **Spacing Scale (8px grid):** `8, 16, 24, 32, 48, 64` (mobile padding `16px`).
- **Corners:** Rounded everywhere (`rounded-2xl` `16px` cards, `rounded-xl` `12px` inputs/buttons, `rounded-full` pills). No sharp corners.
- **Top Header:** Navy `#0B1D33` or clean white bar with `AW` rounded-square SVG logo + `APPLY WIZZ` on top-left, live Printer/Queue status pill + `My Prints` history button on top-right.
- **Primary CTAs:**
  - Step navigation / Print submit: Bright Blue `#2C76FF` (`#FFFFFF` text) or Fluorescent Green `#29FE29` (`#1E1E1E` text) on white surfaces.
  - Approval warning banner: `#FFDE59` tint with `#1E1E1E` text.
  - Printer offline / failure alert: `#FF5C5C` tint/badge.
- **Sticky Bottom Action Bar:** `min-h-[48px]` full-width rounded CTA with `env(safe-area-inset-bottom)`.

---

## 5. Responsive & Accessibility Rules
- Mobile precision: `360px–430px` (`min-h-[100dvh]`, zero horizontal scroll).
- Touch targets: `>= 44×44px`.
- WCAG AA contrast across every `#2C76FF`, `#29FE29`, `#FFDE59`, `#FF5C5C`, `#0B1D33` pairing.
