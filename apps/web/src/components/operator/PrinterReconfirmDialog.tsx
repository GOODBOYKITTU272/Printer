"use client";

import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, X } from "lucide-react";
import { Button, StatusBadge } from "@/components/ui/Primitives";
import { PRINTER_LABELS } from "@/lib/constants";
import { explainPrinterStatus } from "@/lib/format";
import type { PrinterId, SystemStatusResponse } from "@/types/print";

interface PrinterReconfirmDialogProps {
  printerId: PrinterId;
  systemStatus: SystemStatusResponse | null;
  onClose: () => void;
  onRecheckLive: () => Promise<SystemStatusResponse | null>;
  onConfirmDiscrepancy: (note: string) => Promise<void>;
}

export function PrinterReconfirmDialog({
  printerId,
  systemStatus,
  onClose,
  onRecheckLive,
  onConfirmDiscrepancy,
}: PrinterReconfirmDialogProps) {
  const [powerChecked, setPowerChecked] = useState(false);
  const [networkChecked, setNetworkChecked] = useState(false);
  const [trayClearChecked, setTrayClearChecked] = useState(false);
  const [note, setNote] = useState("");
  const [rechecking, setRechecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const printerLabel = PRINTER_LABELS[printerId];
  const agentOnline = Boolean(systemStatus?.agentOnline);
  const health =
    printerId === "hp_m208dw" ? systemStatus?.hp : systemStatus?.epson;
  const isNowOnline = Boolean(agentOnline && health?.online);
  const diagnosis = explainPrinterStatus(printerLabel, health, agentOnline);

  const allConfirmed = powerChecked && networkChecked && trayClearChecked;

  async function handleRecheck() {
    setRechecking(true);
    try {
      await onRecheckLive();
    } finally {
      setRechecking(false);
    }
  }

  async function handleConfirm() {
    if (!allConfirmed || submitting) return;
    setSubmitting(true);
    try {
      await onConfirmDiscrepancy(note.trim());
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reconfirm-dialog-title"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white border border-[#CBD5E1] shadow-xl overflow-hidden">
        <div className="bg-[#0B1D33] text-white px-5 py-4 flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wide bg-amber-500 text-slate-950">
              <AlertTriangle className="w-3.5 h-3.5" />
              Reconfirmation Required
            </span>
            <h2
              id="reconfirm-dialog-title"
              className="text-base font-bold mt-2 leading-snug"
            >
              You said {printerLabel} is ON, but Portal still sees it Offline
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reconfirmation dialog"
            className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs text-[#334155]">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[#0F172A]">
                Why ApplyWizz Snap says Offline (Plain English)
              </span>
              <StatusBadge tone={isNowOnline ? "success" : "error"}>
                {isNowOnline ? "Back Ready" : "Still Offline"}
              </StatusBadge>
            </div>
            <p className="text-sm font-semibold text-[#0F172A]">
              {diagnosis.summary}
            </p>
            <p className="text-[#475569] leading-relaxed">
              {diagnosis.actionHint}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-[#64748B]">
                Live signal: {diagnosis.technicalReason}
              </span>
              <button
                type="button"
                onClick={() => void handleRecheck()}
                disabled={rechecking}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-slate-50 font-semibold text-[#0F172A] cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${rechecking ? "animate-spin" : ""}`}
                />
                {rechecking ? "Testing PC connection..." : "Re-Test Live Connection"}
              </button>
            </div>
          </div>

          {isNowOnline ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 flex items-center gap-2.5 text-emerald-900 font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>
                {printerLabel} just came back Online! No escalation needed.
              </span>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="font-bold text-[#0F172A]">
                Please verify all 3 physical checks at {printerLabel} before confirming:
              </div>

              <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-[#E2E8F0] hover:bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={powerChecked}
                  onChange={(e) => setPowerChecked(e.target.checked)}
                  className="mt-0.5 rounded"
                />
                <span>
                  <strong className="text-[#0F172A]">Power LED is steady ON</strong>{" "}
                  (not unplugged, switched off, or blinking amber/red).
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-[#E2E8F0] hover:bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={networkChecked}
                  onChange={(e) => setNetworkChecked(e.target.checked)}
                  className="mt-0.5 rounded"
                />
                <span>
                  <strong className="text-[#0F172A]">
                    Wi-Fi / network light is steady connected
                  </strong>{" "}
                  (on ITS office network, not blinking disconnected).
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-2.5 rounded-lg border border-[#E2E8F0] hover:bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={trayClearChecked}
                  onChange={(e) => setTrayClearChecked(e.target.checked)}
                  className="mt-0.5 rounded"
                />
                <span>
                  <strong className="text-[#0F172A]">
                    Paper tray full &amp; no jam / open cover
                  </strong>{" "}
                  (no error icon flashing on the printer screen).
                </span>
              </label>

              <div>
                <label className="block font-semibold text-[#475569] mb-1">
                  Optional note for Manisha / IT
                </label>
                <input
                  type="text"
                  maxLength={180}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Checked Epson — green Wi-Fi steady, restarted once"
                  className="w-full min-h-[38px] px-3 rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A]"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <Button type="button" variant="secondary" onClick={onClose}>
              {isNowOnline ? "Done — Close" : "Cancel"}
            </Button>
            {!isNowOnline && (
              <Button
                type="button"
                variant="danger"
                disabled={!allConfirmed || submitting}
                onClick={() => void handleConfirm()}
              >
                {submitting
                  ? "Escalating mismatch..."
                  : "Confirm: Physically ON — Escalate to Manisha & IT"}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
