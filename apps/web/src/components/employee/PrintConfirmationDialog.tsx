"use client";

import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/Primitives";
import { Dialog } from "@/components/ui/Dialog";
import { PRINTER_LABELS } from "@/lib/constants";
import { formatCount } from "@/lib/format";
import { calculatePhysicalSheets } from "@/lib/print-cost";
import type { PreparedDraftState } from "@/components/employee/UploadConfigScreen";
import type { EmployeeSessionInfo } from "@/types/print";

interface PrintConfirmationDialogProps {
  open: boolean;
  onClose: () => void;
  draft: PreparedDraftState;
  session: EmployeeSessionInfo;
  submitting: boolean;
  onConfirm: (requestReason?: string) => void;
}

export function PrintConfirmationDialog({
  open,
  onClose,
  draft,
  session,
  submitting,
  onConfirm,
}: PrintConfirmationDialogProps) {
  const [reason, setReason] = useState("");
  const needsApproval = draft.requiresApproval && !session.unlimitedPrinting;
  const printerName = PRINTER_LABELS[draft.targetPrinter];
  const physicalSheets = calculatePhysicalSheets({
    selectedPageCount: draft.selectedPageCount,
    copies: draft.copies,
    sides: draft.sides,
    pagesPerSheet: draft.pagesPerSheet,
  });
  const etaSeconds = Math.max(8, draft.totalPrintPages * 3);
  const scaleLabel =
    draft.scaleMode === "actual"
      ? "100% Actual size"
      : draft.scaleMode === "custom"
        ? `Custom (${draft.scalePercent}%)`
        : draft.scaleMode === "shrink"
          ? "Shrink oversized"
          : "Fit to printable area";

  const rows: Array<[string, string]> = [
    ["Document", draft.fileName],
    ["Printer", printerName],
    ["Status", "Online & Ready"],
    ["Print mode", draft.colorMode === "color" ? "Color" : "Black & White"],
    ["Paper size", "A4 (210 × 297 mm)"],
    [
      "Orientation",
      draft.orientation === "landscape" ? "Landscape" : "Portrait",
    ],
    ["Scale", scaleLabel],
    [
      "Pages per sheet",
      draft.pagesPerSheet === 1 ? "1 page/side" : `${draft.pagesPerSheet} pages/side`,
    ],
    [
      "Sides",
      draft.sides === "double"
        ? `Double-sided (${draft.duplexEdge === "short" ? "Short edge" : "Long edge"})`
        : "Single-sided",
    ],
    [
      "Pages",
      draft.normalizedRange === "all"
        ? `All (${draft.sourcePageCount})`
        : draft.normalizedRange,
    ],
    [
      "Copies",
      draft.copies > 1
        ? `${draft.copies} (${draft.collate ? "Collated" : "Uncollated"})`
        : "1",
    ],
    ["Total output", formatCount(draft.totalPrintPages, "page")],
    ["Estimated sheets", formatCount(physicalSheets, "A4 sheet")],
    ["Estimated wait", `~${etaSeconds} seconds`],
  ];
  if (draft.reverseOrder) {
    rows.push(["Page order", "Reverse (back to front)"]);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={needsApproval ? "Admin approval required" : "Ready to print?"}
      subtitle="ApplyWizz Snap • Confirm final print summary"
    >
      <div className="space-y-4">
        {session.unlimitedPrinting && draft.requiresApproval && (
          <div className="rounded-lg bg-blue-50/70 border border-blue-200 p-3 flex items-center gap-2.5 text-xs text-[#0F172A]">
            <CheckCircle2 className="w-4 h-4 text-[#2563EB] shrink-0" />
            <span>
              Your account (<strong>{session.designation || "Admin"}</strong>)
              has <strong>approval-free printing access</strong>.
            </span>
          </div>
        )}

        {needsApproval && (
          <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 flex items-start gap-2.5 text-xs text-amber-950">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <div>
              You are requesting <strong className="tabular-nums">{formatCount(draft.totalPrintPages, "page")}</strong>.
              Your request will be sent to an ApplyWizz administrator for
              approval (valid 24 hours).
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] divide-y divide-[#E2E8F0]">
          {rows.map(([label, value]) => (
            <div
              key={label}
              className="px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
            >
              <span className="font-semibold text-[#64748B]">{label}</span>
              <span className="font-bold text-[#1E1E1E] text-right truncate max-w-[60%]">
                {value}
              </span>
            </div>
          ))}
        </div>

        {needsApproval && (
          <div className="space-y-1.5">
            <label
              htmlFor="approval-reason"
              className="block text-xs font-semibold text-[#475569]"
            >
              Reason for printing (optional)
            </label>
            <input
              id="approval-reason"
              type="text"
              maxLength={240}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Candidate interview forms"
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] text-sm focus:outline-none focus:border-[#2C76FF]"
            />
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <Button
            type="button"
            variant="secondary"
            disabled={submitting}
            onClick={onClose}
          >
            Edit Settings
          </Button>
          <Button
            type="button"
            disabled={submitting}
            onClick={() => onConfirm(reason.trim() || undefined)}
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Submitting...
              </>
            ) : needsApproval ? (
              "Request Approval"
            ) : (
              <>
                <Printer className="w-4 h-4" />
                Confirm &amp; Print
              </>
            )}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
