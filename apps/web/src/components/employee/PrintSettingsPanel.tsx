"use client";

import React from "react";
import {
  Check,
  Droplet,
  Minus,
  Plus,
  SlidersHorizontal,
} from "lucide-react";
import { Card, SegmentedToggle } from "@/components/ui/Primitives";
import { AdvancedPrintSettings } from "@/components/employee/AdvancedPrintSettings";
import { PRINTER_CAPABILITIES } from "@/lib/printer-capabilities";
import type {
  ColorMode,
  DuplexEdge,
  MarginsMode,
  OrientationMode,
  PageSelectionMode,
  PagesPerSheet,
  PdfInspectionSummary,
  PrinterId,
  ScaleMode,
  SidesMode,
} from "@/types/print";

interface PrintSettingsPanelProps {
  fileMime: string;
  sourcePageCount: number;
  inspection: PdfInspectionSummary | null;
  targetPrinter: PrinterId;
  colorMode: ColorMode;
  onColorChange: (v: ColorMode) => void;
  sides: SidesMode;
  onSidesChange: (v: SidesMode) => void;
  duplexEdge: DuplexEdge;
  onDuplexEdgeChange: (v: DuplexEdge) => void;
  orientation: OrientationMode;
  onOrientationChange: (v: OrientationMode) => void;
  copies: number;
  onCopiesChange: (v: number) => void;
  collate: boolean;
  onCollateChange: (v: boolean) => void;
  pageSelectionMode: PageSelectionMode;
  onPageSelectionModeChange: (v: PageSelectionMode) => void;
  customRange: string;
  onCustomRangeChange: (v: string) => void;
  rangeError?: string;
  rangeOk: boolean;
  activePreviewSourcePage: number;
  maxCopies: number;
  hpOnline: boolean;
  epsonOnline: boolean;
  agentOnline: boolean;
  hasSystemStatus: boolean;
  sidesLockedToSingle: boolean;
  advancedOpen: boolean;
  onToggleAdvanced: () => void;
  pagesPerSheet: PagesPerSheet;
  onPagesPerSheetChange: (v: PagesPerSheet) => void;
  margins: MarginsMode;
  onMarginsChange: (v: MarginsMode) => void;
  scaleMode: ScaleMode;
  onScaleModeChange: (v: ScaleMode) => void;
  scalePercent: number;
  onScalePercentChange: (v: number) => void;
  reverseOrder: boolean;
  onReverseOrderChange: (v: boolean) => void;
  onApplyPreset: (preset: "everyday" | "presentation" | "handout" | "exact") => void;
  onApplyAdvisorRecommendation: () => void;
  physicalSheets: number;
  paperSavedSheets: number;
}

export function PrintSettingsPanel({
  fileMime,
  sourcePageCount,
  inspection,
  targetPrinter,
  colorMode,
  onColorChange,
  sides,
  onSidesChange,
  duplexEdge,
  onDuplexEdgeChange,
  orientation,
  onOrientationChange,
  copies,
  onCopiesChange,
  collate,
  onCollateChange,
  pageSelectionMode,
  onPageSelectionModeChange,
  customRange,
  onCustomRangeChange,
  rangeError,
  rangeOk,
  activePreviewSourcePage,
  maxCopies,
  hpOnline,
  epsonOnline,
  agentOnline,
  hasSystemStatus,
  sidesLockedToSingle,
  advancedOpen,
  onToggleAdvanced,
  pagesPerSheet,
  onPagesPerSheetChange,
  margins,
  onMarginsChange,
  scaleMode,
  onScaleModeChange,
  scalePercent,
  onScalePercentChange,
  reverseOrder,
  onReverseOrderChange,
  onApplyPreset,
  onApplyAdvisorRecommendation,
  physicalSheets,
  paperSavedSheets,
}: PrintSettingsPanelProps) {
  const cap = PRINTER_CAPABILITIES[targetPrinter];

  const advisorDiffers =
    inspection &&
    (orientation !== inspection.detectedOrientation ||
      (inspection.paperCategory !== "A4" && scaleMode === "actual") ||
      (orientation === "landscape" &&
        sides === "double" &&
        duplexEdge !== "short"));

  return (
    <div className="space-y-3.5">
      {/* PDF Page Layout Check */}
      {inspection && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 space-y-1.5 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <SlidersHorizontal className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="font-semibold text-[#0F172A]">
                  Detected: {inspection.summaryText}
                </div>
                <div className="text-xs text-[#475569] mt-0.5">
                  {inspection.paperCategory !== "A4"
                    ? `Source is ${inspection.paperCategory}, tray holds A4 — Fit to printable area avoids edge cutoff.`
                    : inspection.mixedOrientations
                      ? "PDF mixes Portrait and Landscape pages — Fit to printable area auto-scales wide pages."
                      : "Matches office A4 tray. Fit protects margins; use 100% actual size for exact templates."}
                </div>
              </div>
            </div>
            {advisorDiffers && (
              <button
                type="button"
                onClick={onApplyAdvisorRecommendation}
                className="px-2.5 py-1 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium shrink-0 cursor-pointer"
              >
                Auto-fix
              </button>
            )}
          </div>
        </div>
      )}

      {/* Print Color Mode & Destination */}
      <section aria-label="Color mode">
        <h2 className="text-xs font-semibold text-[#475569] mb-2">
          Print mode &amp; printer
        </h2>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onColorChange("bw")}
            className={`relative rounded-xl border p-3 text-left transition-colors duration-150 cursor-pointer ${
              colorMode === "bw"
                ? "border-[#2563EB] bg-blue-50/40"
                : "border-[#E2E8F0] bg-white hover:border-[#CBD5E1]"
            }`}
          >
            {colorMode === "bw" && (
              <span className="absolute top-2.5 right-2.5 w-4 h-4 rounded-full bg-[#2563EB] text-white flex items-center justify-center">
                <Check className="w-2.5 h-2.5" />
              </span>
            )}
            <Droplet className="w-4 h-4 text-[#0F172A] mb-1.5" />
            <div className="text-sm font-semibold text-[#0F172A]">
              Black &amp; White
            </div>
            <div
              className={`text-[11px] mt-0.5 font-medium ${
                !hasSystemStatus
                  ? "text-[#64748B]"
                  : agentOnline && hpOnline
                    ? "text-[#16A34A]"
                    : "text-[#B91C1C]"
              }`}
            >
              HP M208dw •{" "}
              {!hasSystemStatus
                ? "..."
                : agentOnline && hpOnline
                  ? "Ready"
                  : "Off"}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onColorChange("color")}
            className={`relative rounded-xl border p-3 text-left transition-colors duration-150 cursor-pointer ${
              colorMode === "color"
                ? "border-[#2563EB] bg-blue-50/40"
                : "border-[#E2E8F0] bg-white hover:border-[#CBD5E1]"
            }`}
          >
            {colorMode === "color" && (
              <span className="absolute top-2.5 right-2.5 w-4 h-4 rounded-full bg-[#2563EB] text-white flex items-center justify-center">
                <Check className="w-2.5 h-2.5" />
              </span>
            )}
            <Droplet className="w-4 h-4 text-[#2563EB] mb-1.5" />
            <div className="text-sm font-semibold text-[#0F172A]">Color</div>
            <div
              className={`text-[11px] mt-0.5 font-medium ${
                !hasSystemStatus
                  ? "text-[#64748B]"
                  : agentOnline && epsonOnline
                    ? "text-[#16A34A]"
                    : "text-[#B91C1C]"
              }`}
            >
              Epson L8050 •{" "}
              {!hasSystemStatus
                ? "..."
                : agentOnline && epsonOnline
                  ? "Ready"
                  : "Off"}
            </div>
          </button>
        </div>
        <p className="text-[11px] text-[#64748B] mt-1.5 px-1">
          {cap.hardwareNote}
        </p>
      </section>

      {/* Core Print Controls */}
      <Card className="space-y-4">
        {/* Orientation */}
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-semibold text-[#1E1E1E]">Layout</span>
          <SegmentedToggle
            value={orientation}
            onChange={(v) => onOrientationChange(v as OrientationMode)}
            options={[
              { value: "portrait", label: "Portrait" },
              { value: "landscape", label: "Landscape" },
            ]}
          />
        </div>

        {/* Sides + Duplex Binding */}
        <div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-[#1E1E1E]">
              2-Sided
            </span>
            <SegmentedToggle
              disabled={sidesLockedToSingle}
              value={sidesLockedToSingle ? "single" : sides}
              onChange={(v) => onSidesChange(v as SidesMode)}
              options={[
                { value: "single", label: "Single" },
                { value: "double", label: "Double-sided" },
              ]}
            />
          </div>
          {sidesLockedToSingle && (
            <p className="text-[11px] text-[#64748B] mt-1.5">
              Epson L8050 supports single-sided printing only.
            </p>
          )}
          {!sidesLockedToSingle && sides === "double" && (
            <div className="mt-2.5 pt-2.5 border-t border-[#F1F5F9] flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-[#475569]">
                Flip edge
              </span>
              <SegmentedToggle
                value={duplexEdge}
                onChange={(v) => onDuplexEdgeChange(v as DuplexEdge)}
                options={[
                  { value: "long", label: "Long edge" },
                  { value: "short", label: "Short edge" },
                ]}
              />
            </div>
          )}
        </div>

        {/* Copies + Collate */}
        <div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-[#1E1E1E]">Copies</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Decrease copies"
                onClick={() => onCopiesChange(Math.max(1, copies - 1))}
                className="w-10 h-10 rounded-full border border-[#CBD5E1] bg-white flex items-center justify-center hover:bg-[#F5F5F5] cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-8 text-center font-bold text-base">
                {copies}
              </span>
              <button
                type="button"
                aria-label="Increase copies"
                onClick={() => onCopiesChange(Math.min(maxCopies, copies + 1))}
                className="w-10 h-10 rounded-full border border-[#CBD5E1] bg-white flex items-center justify-center hover:bg-[#F5F5F5] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>
          {copies > 1 && (
            <label className="mt-2 flex items-center justify-between gap-2 text-xs text-[#475569] cursor-pointer">
              <span className="font-medium">
                Collate copies (1,2,3 then 1,2,3)
              </span>
              <input
                type="checkbox"
                checked={collate}
                onChange={(e) => onCollateChange(e.target.checked)}
                className="w-4 h-4 accent-[#2C76FF]"
              />
            </label>
          )}
        </div>

        {/* Page Selection (All / Odd / Even / Current / Custom) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold text-[#1E1E1E]">Pages</span>
            <select
              aria-label="Page selection"
              value={pageSelectionMode}
              onChange={(e) =>
                onPageSelectionModeChange(e.target.value as PageSelectionMode)
              }
              disabled={fileMime !== "application/pdf"}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#CBD5E1] bg-white text-sm font-semibold text-[#1E1E1E] focus:outline-none focus:border-[#2C76FF] disabled:opacity-60"
            >
              <option value="all">
                All ({sourcePageCount || 1})
              </option>
              {sourcePageCount > 1 && (
                <>
                  <option value="current">
                    Current page (p.{activePreviewSourcePage})
                  </option>
                  <option value="odd">Odd pages only (1, 3, 5...)</option>
                  <option value="even">Even pages only (2, 4, 6...)</option>
                  <option value="custom">Custom range (e.g. 1-3, 5)</option>
                </>
              )}
            </select>
          </div>

          {pageSelectionMode === "custom" && (
            <div>
              <input
                type="text"
                value={customRange}
                onChange={(e) => onCustomRangeChange(e.target.value)}
                placeholder="e.g. 1-3, 5"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] text-sm font-medium focus:outline-none focus:border-[#2C76FF]"
              />
              {!rangeOk && rangeError && (
                <p className="text-xs text-[#B91C1C] mt-1 font-medium">
                  {rangeError}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Live Physical Paper Consumption Strip */}
        <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[#475569]">Physical paper</span>
          <div className="flex items-center gap-2">
            <span className="font-bold text-[#0B1D33]">
              {physicalSheets} A4 {physicalSheets === 1 ? "sheet" : "sheets"}
            </span>
            {paperSavedSheets > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[11px] font-bold">
                Saved {paperSavedSheets}
              </span>
            )}
          </div>
        </div>
      </Card>

      {/* Collapsible Advanced Windows Print Options */}
      <AdvancedPrintSettings
        open={advancedOpen}
        onToggleOpen={onToggleAdvanced}
        pagesPerSheet={pagesPerSheet}
        onPagesPerSheetChange={onPagesPerSheetChange}
        margins={margins}
        onMarginsChange={onMarginsChange}
        scaleMode={scaleMode}
        onScaleModeChange={onScaleModeChange}
        scalePercent={scalePercent}
        onScalePercentChange={onScalePercentChange}
        reverseOrder={reverseOrder}
        onReverseOrderChange={onReverseOrderChange}
        onApplyPreset={onApplyPreset}
      />
    </div>
  );
}
