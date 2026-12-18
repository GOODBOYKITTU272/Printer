import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildAnalyticsSummary } from "../analytics.ts";
import {
  canApprovePageCount,
  canAssignRole,
  hasUnlimitedPrinting,
  normalizeRole,
} from "../permissions.ts";
import {
  calculateEstimatedCostPaise,
  calculatePhysicalSheets,
  formatRupeesFromPaise,
} from "../print-cost.ts";
import {
  getActiveShiftOperator,
  getReportingBounds,
} from "../reporting-period.ts";
import type { PrintJobRecord } from "../../types/print.ts";

describe("ApplyWizz Snap permissions & cost analytics", () => {
  it("enforces role permissions and unlimited printing exemptions", () => {
    assert.equal(hasUnlimitedPrinting("super_admin"), true);
    assert.equal(hasUnlimitedPrinting("operations_admin"), true);
    assert.equal(hasUnlimitedPrinting("operator"), false);
    assert.equal(hasUnlimitedPrinting("user"), false);
    assert.equal(normalizeRole("admin"), "super_admin");

    assert.equal(canAssignRole("super_admin", "super_admin"), true);
    assert.equal(canAssignRole("operations_admin", "super_admin"), false);
    assert.equal(canAssignRole("operations_admin", "operator"), true);
  });

  it("computes duplex physical sheets per copy and estimated cost in paise", () => {
    // 5 selected pages printed twice double-sided = ceil(5/2) * 2 = 6 sheets
    const sheets = calculatePhysicalSheets({
      selectedPageCount: 5,
      copies: 2,
      sides: "double",
    });
    assert.equal(sheets, 6);

    const cost = calculateEstimatedCostPaise({
      totalPrintPages: 10,
      sheetCount: sheets,
      colorMode: "bw",
    });
    assert.equal(cost, 10 * 75 + 6 * 40);
    assert.equal(formatRupeesFromPaise(cost), "₹9.90");
  });

  it("aggregates analytics summary across completed jobs", () => {
    const nowIso = new Date().toISOString();
    const baseJob: PrintJobRecord = {
      id: "j1",
      idempotency_key: null,
      employee_email: "ramakrishna@applywizz.ai",
      employee_id: "AW-003",
      employee_name: "Rama Krishna",
      file_name: "BoardDeck.pdf",
      storage_path: null,
      file_mime: "application/pdf",
      file_size_bytes: 1024,
      source_page_count: 6,
      page_range: "all",
      selected_page_count: 6,
      copies: 2,
      total_print_pages: 12,
      color_mode: "bw",
      sides: "double",
      orientation: "portrait",
      target_printer: "hp_m208dw",
      requires_approval: false,
      approved_by: null,
      approved_at: null,
      rejection_reason: null,
      status: "completed",
      windows_job_id: "1",
      confirmed_pages: 12,
      error_message: null,
      logged_to_sheet: true,
      created_at: nowIso,
      claimed_at: nowIso,
      completed_at: nowIso,
      expires_at: nowIso,
    };

    const bounds = getReportingBounds({ range: "all" });
    const summary = buildAnalyticsSummary({
      jobs: [baseJob],
      employees: [
        {
          email: "ramakrishna@applywizz.ai",
          name: "Rama Krishna",
          role: "super_admin",
          designation: "COO",
        },
      ],
      bounds,
    });

    assert.equal(summary.kpis.totalPages, 12);
    assert.equal(summary.kpis.sheetsUsed, 6);
    assert.equal(summary.kpis.paperSaved, 6);
    assert.equal(summary.kpis.activeEmployees, 1);
    assert.equal(summary.topConsumers[0]?.email, "ramakrishna@applywizz.ai");
  });

  it("enforces tiered approval limits (<=30 operator, >30 admin only) & IST shift schedule", () => {
    assert.equal(canApprovePageCount("operator", 11), true);
    assert.equal(canApprovePageCount("operator", 30), true);
    assert.equal(canApprovePageCount("operator", 31), false);
    assert.equal(canApprovePageCount("operations_admin", 80), true);
    assert.equal(canApprovePageCount("super_admin", 100), true);
    assert.equal(canApprovePageCount("user", 12), false);

    // Ranjith Morning Shift: 09:00 - 17:00 IST
    const morning = getActiveShiftOperator(new Date("2026-12-18T11:30:00+05:30"));
    assert.equal(morning.shift, "morning");
    assert.equal(morning.email, "ranjithkumar@applywizz.ai");

    // Raju Night Shift: 20:00 - 05:00 IST (tests both late night and after midnight)
    const nightLate = getActiveShiftOperator(new Date("2026-12-18T22:15:00+05:30"));
    assert.equal(nightLate.shift, "night");
    assert.equal(nightLate.email, "raju.devulapally@applywizz.ai");

    const nightEarly = getActiveShiftOperator(new Date("2026-12-18T02:30:00+05:30"));
    assert.equal(nightEarly.shift, "night");
    assert.equal(nightEarly.email, "raju.devulapally@applywizz.ai");

    // Gap hours: 17:00 - 19:59 IST and 05:00 - 08:59 IST
    const eveningGap = getActiveShiftOperator(new Date("2026-12-18T18:30:00+05:30"));
    assert.equal(eveningGap.shift, null);
    assert.equal(eveningGap.email, null);

    const dawnGap = getActiveShiftOperator(new Date("2026-12-18T07:15:00+05:30"));
    assert.equal(dawnGap.shift, null);
    assert.equal(dawnGap.email, null);
  });
});
