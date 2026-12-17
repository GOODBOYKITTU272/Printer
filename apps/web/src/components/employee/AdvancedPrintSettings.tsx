"use client";

import React from "react";
import { ChevronDown, ChevronUp, SlidersHorizontal } from "lucide-react";
import { SegmentedToggle } from "@/components/ui/Primitives";
import type {
  MarginsMode,
  PagesPerSheet,
  ScaleMode,
} from "@/types/print";

interface AdvancedPrintSettingsProps {
  open: boolean;
  onToggleOpen: () => void;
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
}

export function AdvancedPrintSettings({
  open,
  onToggleOpen,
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
}: AdvancedPrintSettingsProps) {
  return (
    <div className="rounded-2xl border border-[#E2E8F0] bg-white overflow-hidden">
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={open}
        className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[#F8FAFC] cursor-pointer transition"
      >
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-[#2C76FF]" />
          <span className="text-xs font-bold uppercase tracking-wider text-[#334155]">
            More settings (Paper, Scale, N-up)
          </span>
        </div>
        <div className="flex items-center gap-2 text-[11px] font-semibold text-[#64748B]">
          <span>
            A4 • {pagesPerSheet}/sheet •{" "}
            {scaleMode === "actual"
              ? "100%"
              : scaleMode === "custom"
                ? `${scalePercent}%`
                : scaleMode === "shrink"
                  ? "Shrink"
                  : "Fit"}
          </span>
          {open ? (
            <ChevronUp className="w-4 h-4 text-[#64748B]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#64748B]" />
          )}
        </div>
      </button>

      {open && (
        <div className="px-4 pb-4 pt-2 border-t border-[#E2E8F0] space-y-4">
          {/* Quick Office Presets */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Quick Office Presets
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onApplyPreset("everyday")}
                className="px-2.5 py-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#2C76FF] text-[11px] font-semibold text-[#1E1E1E] text-left cursor-pointer"
              >
                Everyday A4 (B&amp;W Duplex)
              </button>
              <button
                type="button"
                onClick={() => onApplyPreset("exact")}
                className="px-2.5 py-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#2C76FF] text-[11px] font-semibold text-[#1E1E1E] text-left cursor-pointer"
              >
                Exact 1:1 Form (100% Scale)
              </button>
              <button
                type="button"
                onClick={() => onApplyPreset("presentation")}
                className="px-2.5 py-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#2C76FF] text-[11px] font-semibold text-[#1E1E1E] text-left cursor-pointer"
              >
                Slides (2 pages/sheet)
              </button>
              <button
                type="button"
                onClick={() => onApplyPreset("handout")}
                className="px-2.5 py-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#2C76FF] text-[11px] font-semibold text-[#1E1E1E] text-left cursor-pointer"
              >
                Handout (4/sheet Duplex)
              </button>
            </div>
          </div>

          {/* Paper Size (Physical Tray Locked to A4) */}
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-[#1E1E1E]">
                Paper size
              </div>
              <div className="text-[11px] text-[#64748B]">
                Both HP &amp; Epson trays loaded with A4
              </div>
            </div>
            <span className="px-3 py-1.5 rounded-xl bg-[#F1F5F9] border border-[#E2E8F0] text-xs font-bold text-[#0B1D33] shrink-0">
              A4 (210 × 297 mm)
            </span>
          </div>

          {/* Pages per sheet */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[#1E1E1E]">
                Pages per sheet
              </span>
              <span className="text-[11px] font-semibold text-[#2C76FF]">
                Save up to 75% paper
              </span>
            </div>
            <SegmentedToggle
              value={String(pagesPerSheet)}
              onChange={(v) =>
                onPagesPerSheetChange((Number(v) as PagesPerSheet) || 1)
              }
              options={[
                { value: "1", label: "1" },
                { value: "2", label: "2 / sheet" },
                { value: "4", label: "4 / sheet" },
              ]}
            />
          </div>

          {/* Scale */}
          <div className="space-y-2">
            <span className="block text-sm font-semibold text-[#1E1E1E]">
              Scale
            </span>
            <select
              aria-label="Print scale mode"
              value={scaleMode}
              onChange={(e) => onScaleModeChange(e.target.value as ScaleMode)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#CBD5E1] bg-white text-sm font-semibold text-[#1E1E1E] focus:outline-none focus:border-[#2C76FF]"
            >
              <option value="fit">
                Fit to printable area (Recommended — prevents edge cutoff)
              </option>
              <option value="actual">
                100% Actual size (Exact 1:1 — best for official A4 forms)
              </option>
              <option value="shrink">
                Shrink oversized pages only (Keeps small docs crisp)
              </option>
              <option value="custom">Custom % scale</option>
            </select>

            {scaleMode === "custom" && (
              <div className="flex items-center gap-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2">
                <input
                  type="range"
                  min={50}
                  max={200}
                  step={5}
                  value={scalePercent}
                  aria-label="Custom scale percentage"
                  onChange={(e) =>
                    onScalePercentChange(Number(e.target.value) || 100)
                  }
                  className="flex-1 accent-[#2C76FF]"
                />
                <input
                  type="number"
                  min={50}
                  max={200}
                  value={scalePercent}
                  aria-label="Custom scale input"
                  onChange={(e) => {
                    const n = Math.min(
                      200,
                      Math.max(50, Number(e.target.value) || 100)
                    );
                    onScalePercentChange(n);
                  }}
                  className="w-16 px-2 py-1 rounded-lg border border-[#CBD5E1] bg-white text-sm font-bold text-center"
                />
                <span className="text-xs font-bold text-[#475569]">%</span>
              </div>
            )}
          </div>

          {/* Margins */}
          <div className="space-y-1.5">
            <span className="block text-sm font-semibold text-[#1E1E1E]">
              Margins
            </span>
            <SegmentedToggle
              value={margins}
              onChange={(v) => onMarginsChange(v as MarginsMode)}
              options={[
                { value: "default", label: "Default" },
                { value: "minimum", label: "Minimum" },
                { value: "none", label: "None" },
              ]}
            />
          </div>

          {/* Reverse page order */}
          <label className="flex items-center justify-between gap-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] px-3 py-2.5 cursor-pointer">
            <div>
              <div className="text-xs font-bold text-[#1E1E1E]">
                Reverse page order
              </div>
              <div className="text-[11px] text-[#64748B]">
                Print last-to-first so finished stack lands face-up in order
              </div>
            </div>
            <input
              type="checkbox"
              checked={reverseOrder}
              onChange={(e) => onReverseOrderChange(e.target.checked)}
              className="w-4 h-4 accent-[#2C76FF]"
            />
          </label>
        </div>
      )}
    </div>
  );
}
