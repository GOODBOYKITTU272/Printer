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

  const printersReady = Boolean(systemStatus) && agentOnline && (hpOnline || epsonOnline);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 7 Columns: Real Scan.Print.Collect Video + Drag & Drop Upload */}
      <section
        aria-label="Document upload"
        className="lg:col-span-7 rounded-2xl bg-[#0B1D33]/80 border border-[#1A355A] overflow-hidden shadow-xl"
      >
        <div className="px-4 py-3 bg-[#0B1D33] border-b border-[#1A355A] flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-200 font-medium">
            <span
              className={`w-2 h-2 rounded-full ${
                !systemStatus
                  ? "bg-slate-400"
                  : printersReady
                    ? "bg-[#29FE29]"
                    : "bg-[#FF5C5C]"
              }`}
            />
            {!systemStatus
              ? "Checking printers on ITS-WIFI..."
              : printersReady
                ? "Printers Ready on ITS-WIFI"
                : !agentOnline
                  ? "Office Print PC is offline"
                  : "Printer needs attention"}
          </div>
          <span className="px-2 py-0.5 rounded bg-[#112642] border border-[#1A355A] text-[11px] text-slate-300 font-medium">
            A4 Tray
          </span>
        </div>

        <div className="bg-[#061325] px-4 pt-4 pb-2 flex justify-center">
          <video
            src="/snap-intro.mp4"
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            aria-label="ApplyWizz Snap — Scan. Print. Collect."
            className="w-full max-w-[540px] rounded-xl block"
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
            className={`rounded-xl border-2 border-dashed px-4 py-6 text-center transition cursor-pointer ${
              dragging
                ? "border-[#2C76FF] bg-[#2C76FF]/15"
                : "border-[#1A355A] bg-[#0B1D33]/75 hover:border-[#2C76FF] hover:bg-[#112642]/70"
            }`}
          >
            <div className="mx-auto w-11 h-11 rounded-full bg-[#2C76FF]/15 border border-[#2C76FF]/35 text-[#2C76FF] flex items-center justify-center mb-2.5">
              <Upload className="w-5 h-5" />
            </div>
            <div className="text-sm font-bold text-white">
              {inspecting
                ? "Inspecting page size & orientation..."
                : "Drag & drop your document here"}
            </div>
            <div className="text-xs text-slate-400 mt-1">
              PDF, JPG, PNG, WEBP • Up to {MAX_FILE_MB} MB (100 pages max)
            </div>
            <div className="mt-3.5">
              <span className="inline-flex items-center px-4 py-2 rounded-lg bg-[#2C76FF] hover:bg-[#1F65E6] text-xs font-semibold text-white transition">
                Browse Files
              </span>
            </div>
          </div>

          {fileError && (
            <p className="text-xs font-semibold text-red-200 bg-[#FF5C5C]/20 border border-[#FF5C5C]/40 px-3 py-2 rounded-xl">
              {fileError}
            </p>
          )}
        </div>
      </section>

      {/* Right 5 Columns: Live Office Printers + Print Capabilities */}
      <aside className="lg:col-span-5 space-y-4">
        <div className="rounded-2xl bg-[#0B1D33] border border-[#1A355A] p-4 space-y-3">
          <div className="flex items-center justify-between pb-2.5 border-b border-[#1A355A]">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Office Printers
            </span>
            <span className="text-[11px] px-2 py-0.5 rounded bg-[#29FE29]/10 text-[#29FE29] border border-[#29FE29]/25 font-medium">
              ITS-WIFI
            </span>
          </div>

          <button
            type="button"
            onClick={() => onSelectColorMode("bw")}
            className={`w-full p-3 rounded-xl text-left flex items-start gap-3 transition cursor-pointer ${
              colorMode === "bw"
                ? "bg-[#2C76FF]/12 border-2 border-[#2C76FF]"
                : "bg-[#112642]/60 border border-[#1A355A] hover:border-[#2C76FF]/50"
            }`}
          >
            <div className="w-8 h-8 rounded-lg bg-[#112642] border border-[#1A355A] flex items-center justify-center text-slate-200 shrink-0">
              <Printer className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white truncate">
                  HP LaserJet M208dw
                </span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                    !systemStatus
                      ? "bg-slate-700 text-slate-300"
                      : agentOnline && hpOnline
                        ? "bg-[#29FE29]/15 text-[#29FE29]"
                        : "bg-[#FF5C5C]/20 text-red-300"
                  }`}
                >
                  {!systemStatus
                    ? "..."
                    : agentOnline && hpOnline
                      ? "READY"
                      : "OFF"}
                </span>
              </div>
              <div className="text-[11px] text-slate-300 mt-0.5">
                Black &amp; White • Auto 2-Sided • A4
                {hpQueueCount > 0 ? ` • ${hpQueueCount} in queue` : ""}
              </div>
            </div>
            {colorMode === "bw" && (
              <Check className="w-4 h-4 text-[#2C76FF] shrink-0 mt-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => onSelectColorMode("color")}
            className={`w-full p-3 rounded-xl text-left flex items-start gap-3 transition cursor-pointer ${
              colorMode === "color"
                ? "bg-[#2C76FF]/12 border-2 border-[#2C76FF]"
                : "bg-[#112642]/60 border border-[#1A355A] hover:border-[#2C76FF]/50"
            }`}
          >
            <div className="w-8 h-8 rounded-lg bg-[#112642] border border-[#1A355A] flex items-center justify-center text-emerald-400 shrink-0">
              <Printer className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-white truncate">
                  Epson EcoTank L8050
                </span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                    !systemStatus
                      ? "bg-slate-700 text-slate-300"
                      : agentOnline && epsonOnline
                        ? "bg-[#29FE29]/15 text-[#29FE29]"
                        : "bg-[#FF5C5C]/20 text-red-300"
                  }`}
                >
                  {!systemStatus
                    ? "..."
                    : agentOnline && epsonOnline
                      ? "READY"
                      : "OFF"}
                </span>
              </div>
              <div className="text-[11px] text-slate-300 mt-0.5">
                Color • Single-Sided Only • A4
                {epsonQueueCount > 0 ? ` • ${epsonQueueCount} in queue` : ""}
              </div>
            </div>
            {colorMode === "color" && (
              <Check className="w-4 h-4 text-[#2C76FF] shrink-0 mt-0.5" />
            )}
          </button>

          {targetPrinterOffline && (
            <div className="rounded-xl bg-[#FF5C5C]/15 border border-[#FF5C5C]/40 p-3 space-y-2 text-xs text-red-100">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-[#FF5C5C] shrink-0 mt-0.5" />
                <span>
                  {!agentOnline
                    ? "Office Print PC is currently OFF. Switch it on or queue for later."
                    : "Selected printer is currently OFF. Enable queue mode to print once it comes back online."}
                </span>
              </div>
              <label className="flex items-center gap-2 bg-[#071221] border border-[#1A355A] rounded-lg px-2.5 py-2 cursor-pointer text-slate-200">
                <input
                  type="checkbox"
                  checked={queueIfOffline}
                  onChange={(e) => onQueueIfOfflineChange(e.target.checked)}
                  className="w-4 h-4 accent-[#2C76FF]"
                />
                <span>Queue anyway &amp; email me when printed (2h hold)</span>
              </label>
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-[#0B1D33] border border-[#1A355A] p-4">
          <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-[#1A355A]">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Ctrl+P Precision Options
            </span>
            <span className="text-[11px] text-slate-400">
              Ready on upload
            </span>
          </div>
          <div className="divide-y divide-[#1A355A]/70 text-xs">
            <div className="py-2 flex justify-between gap-2 text-slate-300">
              <span>Paper Size</span>
              <span className="font-semibold text-white">A4 (210 × 297 mm)</span>
            </div>
            <div className="py-2 flex justify-between gap-2 text-slate-300">
              <span>Scale &amp; Fit</span>
              <span className="font-semibold text-white">
                Fit / 100% / Custom %
              </span>
            </div>
            <div className="py-2 flex justify-between gap-2 text-slate-300">
              <span>Pages per Sheet</span>
              <span className="font-semibold text-white">1, 2, or 4 / sheet</span>
            </div>
            <div className="py-2 flex justify-between gap-2 text-slate-300">
              <span>Range &amp; Security</span>
              <span className="font-semibold text-white">
                All, Odd, Even • Auto-delete
              </span>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
