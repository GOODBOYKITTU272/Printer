"use client";

import React, { useState } from "react";
import { AlertTriangle, Check, Printer, Upload } from "lucide-react";
import { MAX_FILE_MB } from "@/lib/constants";
import type { ColorMode, SystemStatusResponse } from "@/types/print";

interface HeroLandingStageProps {
  systemStatus: SystemStatusResponse | null;
  agentOnline: boolean;
  hpOnline: boolean;
  epsonOnline: boolean;
  hpQueueCount: number;
  epsonQueueCount: number;
  colorMode: ColorMode;
  onSelectColorMode: (mode: ColorMode) => void;
  targetPrinterOffline: boolean;
  queueIfOffline: boolean;
  onQueueIfOfflineChange: (checked: boolean) => void;
  inspecting: boolean;
  fileError: string | null;
  onOpenFilePicker: () => void;
  onDropFile: (file: File | undefined) => void;
}

export function HeroLandingStage({
  systemStatus,
  agentOnline,
  hpOnline,
  epsonOnline,
  hpQueueCount,
  epsonQueueCount,
  colorMode,
  onSelectColorMode,
  targetPrinterOffline,
  queueIfOffline,
  onQueueIfOfflineChange,
  inspecting,
  fileError,
  onOpenFilePicker,
  onDropFile,
}: HeroLandingStageProps) {
  const [dragging, setDragging] = useState(false);

  const printersReady =
    Boolean(systemStatus) && agentOnline && (hpOnline || epsonOnline);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
      {/* Left 7 Columns: Print Studio Walkthrough + Upload Zone */}
      <section
        aria-label="Document upload"
        className="min-w-0 lg:col-span-7 rounded-xl bg-white border border-[#E2E8F0] overflow-hidden"
      >
        <div className="px-3.5 sm:px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0 text-[#0F172A] font-medium">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                !systemStatus
                  ? "bg-slate-400"
                  : printersReady
                    ? "bg-emerald-600"
                    : "bg-red-600"
              }`}
            />
            <span className="truncate">
              {!systemStatus
                ? "Checking printers on ITS-WIFI..."
                : printersReady
                  ? "Printers ready on ITS-WIFI"
                  : !agentOnline
                    ? "Office print station offline"
                    : "Printer requires attention"}
            </span>
          </div>
          <span className="px-2 py-0.5 rounded-md bg-white border border-[#E2E8F0] text-xs text-[#475569] font-medium shrink-0">
            A4 tray
          </span>
        </div>

        <div className="bg-[#061325] px-3 sm:px-4 pt-3 sm:pt-4 pb-2 border-b border-[#E2E8F0]">
          <video
            src="/snap-intro.mp4"
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            aria-label="ApplyWizz Snap — Scan. Print. Collect."
            className="w-full max-w-[540px] mx-auto rounded-lg block"
          />
        </div>

        <div className="p-4 sm:p-5 space-y-3">
          <div
            role="button"
            tabIndex={0}
            onClick={onOpenFilePicker}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onOpenFilePicker();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              onDropFile(e.dataTransfer.files?.[0]);
            }}
            className={`rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors duration-150 cursor-pointer ${
              dragging
                ? "border-[#2563EB] bg-blue-50/60"
                : "border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#2563EB] hover:bg-blue-50/30"
            }`}
          >
            <div className="mx-auto w-10 h-10 rounded-lg bg-blue-50 border border-blue-200 text-[#2563EB] flex items-center justify-center mb-2.5">
              <Upload className="w-4 h-4" />
            </div>
            <div className="text-sm font-semibold text-[#0F172A]">
              {inspecting
                ? "Reading page dimensions and orientation..."
                : "Drop a document here to print"}
            </div>
            <div className="text-xs text-[#64748B] mt-1 tabular-nums">
              PDF, JPG, PNG, WEBP up to {MAX_FILE_MB} MB (100 pages max)
            </div>
            <div className="mt-3.5">
              <span className="inline-flex items-center px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-medium text-white transition-colors duration-150">
                Choose file
              </span>
            </div>
          </div>

          {fileError && (
            <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">
              {fileError}
            </p>
          )}
        </div>
      </section>

      {/* Right 5 Columns: Office Printer Directory & Tray Defaults */}
      <aside className="min-w-0 lg:col-span-5 space-y-4">
        <div className="rounded-xl bg-white border border-[#E2E8F0] p-4 space-y-3">
          <div className="flex items-center justify-between pb-2.5 border-b border-[#E2E8F0]">
            <span className="text-xs font-semibold text-[#475569]">
              Office printers
            </span>
            <span className="text-xs px-2 py-0.5 rounded-md bg-slate-100 text-[#475569] border border-[#E2E8F0] font-mono">
              ITS-WIFI
            </span>
          </div>

          <button
            type="button"
            onClick={() => onSelectColorMode("bw")}
            className={`w-full p-3 rounded-lg text-left flex items-start gap-3 transition-colors duration-150 cursor-pointer ${
              colorMode === "bw"
                ? "bg-blue-50/50 border border-[#2563EB]"
                : "bg-white border border-[#E2E8F0] hover:border-[#CBD5E1]"
            }`}
          >
            <div className="w-8 h-8 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#0F172A] shrink-0">
              <Printer className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#0F172A] truncate">
                  HP LaserJet M208dw
                </span>
                <span
                  className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                    !systemStatus
                      ? "bg-slate-100 text-slate-600 border-slate-200"
                      : agentOnline && hpOnline
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : agentOnline &&
                            (systemStatus.hp.status === "needs_attention" ||
                              systemStatus.hp.paperOut ||
                              systemStatus.hp.jammed)
                          ? "bg-amber-50 text-amber-800 border-amber-200"
                          : "bg-red-50 text-red-700 border-red-200"
                  }`}
                >
                  {!systemStatus
                    ? "Checking"
                    : agentOnline && hpOnline
                      ? "Ready"
                      : agentOnline &&
                          (systemStatus.hp.status === "needs_attention" ||
                            systemStatus.hp.paperOut ||
                            systemStatus.hp.jammed)
                        ? "Needs attention"
                        : "Offline"}
                </span>
              </div>
              <div className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                {agentOnline &&
                systemStatus &&
                !hpOnline &&
                (systemStatus.hp.status === "needs_attention" ||
                  systemStatus.hp.paperOut ||
                  systemStatus.hp.jammed)
                  ? systemStatus.hp.detail
                  : `Black & white • Auto 2-sided • A4${hpQueueCount > 0 ? ` • ${hpQueueCount} queued` : ""}`}
              </div>
            </div>
            {colorMode === "bw" && (
              <Check className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectColorMode("color")}
            className={`w-full p-3 rounded-lg text-left flex items-start gap-3 transition-colors duration-150 cursor-pointer ${
              colorMode === "color"
                ? "bg-blue-50/50 border border-[#2563EB]"
                : "bg-white border border-[#E2E8F0] hover:border-[#CBD5E1]"
            }`}
          >
            <div className="w-8 h-8 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#2563EB] shrink-0">
              <Printer className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#0F172A] truncate">
                  Epson EcoTank L8050
                </span>
                <span
                  className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                    !systemStatus
                      ? "bg-slate-100 text-slate-600 border-slate-200"
                      : agentOnline && epsonOnline
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : agentOnline &&
                            (systemStatus.epson.status === "needs_attention" ||
                              systemStatus.epson.paperOut ||
                              systemStatus.epson.jammed)
                          ? "bg-amber-50 text-amber-800 border-amber-200"
                          : "bg-red-50 text-red-700 border-red-200"
                  }`}
                >
                  {!systemStatus
                    ? "Checking"
                    : agentOnline && epsonOnline
                      ? "Ready"
                      : agentOnline &&
                          (systemStatus.epson.status === "needs_attention" ||
                            systemStatus.epson.paperOut ||
                            systemStatus.epson.jammed)
                        ? "Needs attention"
                        : "Offline"}
                </span>
              </div>
              <div className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                {agentOnline &&
                systemStatus &&
                !epsonOnline &&
                (systemStatus.epson.status === "needs_attention" ||
                  systemStatus.epson.paperOut ||
                  systemStatus.epson.jammed)
                  ? systemStatus.epson.detail
                  : `Color • Single-sided • A4${epsonQueueCount > 0 ? ` • ${epsonQueueCount} queued` : ""}`}
              </div>
            </div>
            {colorMode === "color" && (
              <Check className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
            )}
          </button>

          {targetPrinterOffline && (
            <div className="rounded-lg bg-red-50 border border-red-200 p-3 space-y-2 text-xs text-red-900">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>
                  {!agentOnline
                    ? "Office print station is currently offline. Turn it on or queue your print for later."
                    : "Selected printer needs attention or is offline. Enable queue hold to print once available."}
                </span>
              </div>
              <label className="flex items-center gap-2 bg-white border border-red-200 rounded-md px-2.5 py-2 cursor-pointer text-[#0F172A]">
                <input
                  type="checkbox"
                  checked={queueIfOffline}
                  onChange={(e) => onQueueIfOfflineChange(e.target.checked)}
                  className="w-4 h-4 accent-[#2563EB]"
                />
                <span>Hold in queue and email when ready (2h limit)</span>
              </label>
            </div>
          )}
        </div>

        <div className="rounded-xl bg-white border border-[#E2E8F0] p-4">
          <div className="flex items-center justify-between pb-2.5 mb-2 border-b border-[#E2E8F0]">
            <span className="text-xs font-semibold text-[#475569]">
              Print defaults &amp; tray
            </span>
            <span className="text-xs text-[#64748B]">Configurable after upload</span>
          </div>
          <div className="divide-y divide-[#F1F5F9] text-xs tabular-nums">
            <div className="py-2 flex justify-between gap-2 text-[#64748B]">
              <span>Paper size</span>
              <span className="font-medium text-[#0F172A]">A4 (210 × 297 mm)</span>
            </div>
            <div className="py-2 flex justify-between gap-2 text-[#64748B]">
              <span>Scale</span>
              <span className="font-medium text-[#0F172A]">
                Fit to page, 100%, or Custom
              </span>
            </div>
            <div className="py-2 flex justify-between gap-2 text-[#64748B]">
              <span>Pages per sheet</span>
              <span className="font-medium text-[#0F172A]">1, 2, or 4 per side</span>
            </div>
            <div className="py-2 flex justify-between gap-2 text-[#64748B]">
              <span>Document privacy</span>
              <span className="font-medium text-[#0F172A]">
                Deleted immediately after print
              </span>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
