"use client";

import React, { useState } from "react";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Primitives";
import { PRINTER_LABELS } from "@/lib/constants";
import { calculatePhysicalSheets } from "@/lib/print-cost";
import type { PrintJobRecord } from "@/types/print";

const REJECTION_REASONS = [
  "Duplicate request",
  "Personal document",
  "Excessive page count",
  "Color printing restricted",
  "Incorrect print settings",
  "Other",
] as const;

interface ApprovalDialogProps {
  job: PrintJobRecord | null;
  mode: "approve" | "reject" | null;
  busy: boolean;
  onClose: () => void;
  onConfirmApprove: (jobId: string) => Promise<void>;
  onConfirmReject: (jobId: string, reason: string) => Promise<void>;
}

export function ApprovalDialog({
  job,
  mode,
  busy,
  onClose,
  onConfirmApprove,
  onConfirmReject,
}: ApprovalDialogProps) {
  const [selectedReason, setSelectedReason] = useState<string>(
    REJECTION_REASONS[0]
  );
  const [remarks, setRemarks] = useState("");

  if (!job || !mode) return null;

  const sheets =
    job.sheet_count ??
    calculatePhysicalSheets({
      selectedPageCount: job.selected_page_count,
      copies: job.copies,
      sides: job.sides,
    });

  const finalReason =
    selectedReason === "Other"
      ? remarks.trim() || "Declined by Office Admin"
      : remarks.trim()
        ? `${selectedReason} — ${remarks.trim()}`
        : selectedReason;

  return (
    <Dialog
      open={true}
      onClose={onClose}
      title={mode === "approve" ? "Approve print request?" : "Decline print request?"}
      subtitle={`${job.employee_email} • ${job.file_name}`}
    >
      {mode === "approve" ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] divide-y divide-[#E2E8F0] text-xs">
            {[
              ["Employee", job.employee_name || job.employee_email],
              ["File", job.file_name],
              ["Printer", PRINTER_LABELS[job.target_printer]],
              ["Pages", `${job.selected_page_count} × ${job.copies} copies`],
              ["Total output", `${job.total_print_pages} pages`],
              ["Estimated sheets", `${sheets} sheets`],
              ...(job.request_reason
                ? [["Employee reason", job.request_reason] as [string, string]]
                : []),
            ].map(([label, val]) => (
              <div
                key={label}
                className="px-3.5 py-2 flex items-center justify-between gap-2"
              >
                <span className="font-semibold text-[#64748B]">{label}</span>
                <span className="font-bold text-[#1E1E1E] text-right truncate max-w-[62%]">
                  {val}
                </span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="green"
              disabled={busy}
              onClick={() => void onConfirmApprove(job.id)}
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              Approve {job.total_print_pages} Pages
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="text-xs font-bold text-[#475569]">
              Select a reason:
            </div>
            <div className="space-y-1.5">
              {REJECTION_REASONS.map((r) => (
                <label
                  key={r}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                    selectedReason === r
                      ? "border-[#2C76FF] bg-[#EFFBFF] text-[#0B1D33]"
                      : "border-[#E2E8F0] bg-white text-[#475569]"
                  }`}
                >
                  <input
                    type="radio"
                    name="reject-reason"
                    checked={selectedReason === r}
                    onChange={() => setSelectedReason(r)}
                    className="accent-[#2C76FF]"
                  />
                  {r}
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="reject-remarks"
              className="block text-xs font-semibold text-[#475569]"
            >
              Additional remarks (optional)
            </label>
            <input
              id="reject-remarks"
              type="text"
              maxLength={180}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Optional note sent to employee"
              className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={onClose}
            >
              Go Back
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={busy}
              onClick={() => void onConfirmReject(job.id, finalReason)}
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <XCircle className="w-4 h-4" />
              )}
              Decline Request
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
}
