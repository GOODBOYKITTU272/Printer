"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  FileText,
  Maximize2,
  Printer,
} from "lucide-react";
import { renderPdfPageToDataUrl } from "@/lib/pdf-preview";
import {
  A4_HEIGHT_MM,
  A4_PRINTABLE_MARGIN_MM,
  A4_WIDTH_MM,
  buildSheetSideGroups,
  marginMmForMode,
} from "@/lib/print-layout";
import type {
  ColorMode,
  DuplexEdge,
  MarginsMode,
  OrientationMode,
  PagesPerSheet,
  PdfInspectionSummary,
  PrinterId,
  ScaleMode,
  SidesMode,
} from "@/types/print";

interface PrintPreviewPaneProps {
  fileName: string;
  fileMime: string;
  sourcePageCount: number;
  includedPages: number[];
  pdfBuffer: ArrayBuffer | null;
  fallbackThumbnail: string | null;
  inspection: PdfInspectionSummary | null;
  targetPrinter: PrinterId;
  colorMode: ColorMode;
  orientation: OrientationMode;
  sides: SidesMode;
  duplexEdge: DuplexEdge;
  pagesPerSheet: PagesPerSheet;
  margins: MarginsMode;
  scaleMode: ScaleMode;
  scalePercent: number;
  reverseOrder: boolean;
  activePreviewSourcePage: number;
  onActiveSourcePageChange?: (pageNum: number) => void;
  onOpenFullPreview?: () => void;
}

export function PrintPreviewPane({
  fileName,
  fileMime,
  includedPages,
  pdfBuffer,
  fallbackThumbnail,
  inspection,
  targetPrinter,
  colorMode,
  orientation,
  sides,
  duplexEdge,
  pagesPerSheet,
  margins,
  scaleMode,
  scalePercent,
  reverseOrder,
  activePreviewSourcePage,
  onActiveSourcePageChange,
  onOpenFullPreview,
}: PrintPreviewPaneProps) {
  const effectivePages = useMemo(
    () => (includedPages.length > 0 ? includedPages : [1]),
    [includedPages]
  );

  const sheetGroups = useMemo(
    () =>
      buildSheetSideGroups({
        pages: effectivePages,
        pagesPerSheet,
        reverseOrder,
      }),
    [effectivePages, pagesPerSheet, reverseOrder]
  );

  const [sheetIdx, setSheetIdx] = useState(0);
  const safeSheetIdx = Math.min(
    Math.max(0, sheetIdx),
    Math.max(0, sheetGroups.length - 1)
  );
  const activeGroup = sheetGroups[safeSheetIdx] ?? {
    sheetIndex: 1,
    sourcePages: [1],
  };

  // Cache rendered page thumbnails across sheet turns without synchronous setState in effects.
  const [renderedMap, setRenderedMap] = useState<Record<number, string>>({});
  const cacheBufferRef = useRef<ArrayBuffer | null>(null);
  const renderedRef = useRef<Record<number, string>>({});

  useEffect(() => {
    if (cacheBufferRef.current !== pdfBuffer) {
      cacheBufferRef.current = pdfBuffer;
      renderedRef.current = {};
    }
    if (fileMime !== "application/pdf" || !pdfBuffer) return;

    const needed = activeGroup.sourcePages.filter(
      (p) => !renderedRef.current[p]
    );
    if (needed.length === 0) return;

    let cancelled = false;
    (async () => {
      const updates: Record<number, string> = {};
      for (const pageNum of needed) {
        try {
          const url = await renderPdfPageToDataUrl(
            pdfBuffer,
            pageNum,
            pagesPerSheet === 1 ? 560 : 340
          );
          if (cancelled) return;
          updates[pageNum] = url;
        } catch {
          // Keep placeholder fallback
        }
      }
      if (!cancelled && Object.keys(updates).length > 0) {
        renderedRef.current = { ...renderedRef.current, ...updates };
        setRenderedMap((prev) => ({ ...prev, ...updates }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pdfBuffer, fileMime, activeGroup.sourcePages, pagesPerSheet]);

  const sheetWidthMm =
    orientation === "landscape" ? A4_HEIGHT_MM : A4_WIDTH_MM;
  const sheetHeightMm =
    orientation === "landscape" ? A4_WIDTH_MM : A4_HEIGHT_MM;

  const userMarginMm = marginMmForMode(margins);
  const safeMarginPctX = (A4_PRINTABLE_MARGIN_MM / sheetWidthMm) * 100;
  const safeMarginPctY = (A4_PRINTABLE_MARGIN_MM / sheetHeightMm) * 100;
  const paddingPctX = (userMarginMm / sheetWidthMm) * 100;
  const paddingPctY = (userMarginMm / sheetHeightMm) * 100;

  const gridClass =
    pagesPerSheet === 4
      ? "grid-cols-2 grid-rows-2 gap-1.5"
      : pagesPerSheet === 2
        ? orientation === "landscape"
          ? "grid-cols-2 grid-rows-1 gap-1.5"
          : "grid-cols-1 grid-rows-2 gap-1.5"
        : "grid-cols-1 grid-rows-1";

  // Approximate visual scaling behavior on the simulated A4 paper
  const visualZoom = useMemo(() => {
    if (scaleMode === "custom") {
      return Math.min(1.35, Math.max(0.5, scalePercent / 100));
    }
    if (scaleMode === "actual" && inspection && pagesPerSheet === 1) {
      const ratioW = inspection.widthMm / Math.max(1, sheetWidthMm - userMarginMm * 2);
      const ratioH = inspection.heightMm / Math.max(1, sheetHeightMm - userMarginMm * 2);
      return Math.min(1.35, Math.max(ratioW, ratioH, 0.85));
    }
    return 1;
  }, [
    scaleMode,
    scalePercent,
    inspection,
    pagesPerSheet,
    sheetWidthMm,
    sheetHeightMm,
    userMarginMm,
  ]);

  const showsActualClipWarning =
    scaleMode === "actual" &&
    Boolean(inspection?.overflowsA4PrintableArea || margins === "none");

  const printerLabel =
    targetPrinter === "epson_l8050"
      ? "Epson EcoTank L8050"
      : "HP LaserJet M208dw";

  return (
    <div className="rounded-2xl border border-[#CBD5E1] bg-[#E8EEF5] overflow-hidden flex flex-col">
      {/* Preview Top Bar */}
      <div className="px-3.5 py-2.5 bg-white border-b border-[#E2E8F0] flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Printer className="w-3.5 h-3.5 text-[#2C76FF] shrink-0" />
          <span className="font-bold text-[#0B1D33] truncate">
            A4 Sheet Preview
          </span>
          <span className="hidden sm:inline text-[#64748B] truncate">
            • {printerLabel}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="px-2 py-0.5 rounded-full bg-[#F1F5F9] text-[11px] font-semibold text-[#334155]">
            A4 {orientation === "landscape" ? "Landscape" : "Portrait"}
          </span>
          {onOpenFullPreview && (
            <button
              type="button"
              onClick={onOpenFullPreview}
              title="Open full screen preview"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-[#2563EB] text-xs font-medium cursor-pointer transition-colors duration-150"
            >
              <Maximize2 className="w-3 h-3" />
              <span className="hidden sm:inline">Zoom</span>
            </button>
          )}
        </div>
      </div>

      {/* Warning banner when Actual 100% or Zero Margin could clip */}
      {showsActualClipWarning && (
        <div className="px-3.5 py-2 bg-amber-50 border-b border-amber-200 flex items-center gap-2 text-xs font-medium text-amber-900">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
          <span>
            100% Actual Size / Zero Margin touches printer edge — edges within
            4.5 mm may clip on {printerLabel}.
          </span>
        </div>
      )}

      {/* Physical Paper Canvas */}
      <div className="p-4 sm:p-5 flex items-center justify-center min-h-[270px] lg:min-h-[430px] bg-[#F1F5F9]">
        <div
          className="relative bg-white shadow-xs border border-[#CBD5E1] transition-all duration-150 overflow-hidden"
          style={{
            aspectRatio: `${sheetWidthMm} / ${sheetHeightMm}`,
            width:
              orientation === "landscape"
                ? "min(100%, 440px)"
                : "min(78%, 310px)",
          }}
        >
          {/* Hardware Printable Safe Boundary Guide (~4.5mm) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute border border-dashed border-[#94A3B8]/45"
            style={{
              left: `${safeMarginPctX}%`,
              right: `${safeMarginPctX}%`,
              top: `${safeMarginPctY}%`,
              bottom: `${safeMarginPctY}%`,
            }}
          />

          {/* User Margin & N-up Slot Grid */}
          <div
            className={`w-full h-full grid ${gridClass}`}
            style={{
              padding: `${paddingPctY}% ${paddingPctX}%`,
            }}
          >
            {activeGroup.sourcePages.map((pageNum, idx) => {
              const srcUrl =
                fileMime === "application/pdf"
                  ? renderedMap[pageNum] ||
                    (pageNum === 1 ? fallbackThumbnail : null)
                  : fallbackThumbnail;
              const isCurrentMarker = pageNum === activePreviewSourcePage;

              return (
                <div
                  key={`${pageNum}-${idx}`}
                  onClick={() => onActiveSourcePageChange?.(pageNum)}
                  title={`Source page ${pageNum}`}
                  className={`relative w-full h-full overflow-hidden flex items-center justify-center bg-[#FAFAFA] rounded-[2px] ${
                    pagesPerSheet > 1
                      ? "border border-[#E2E8F0] cursor-pointer"
                      : ""
                  } ${
                    pagesPerSheet > 1 && isCurrentMarker
                      ? "ring-1 ring-[#2C76FF]"
                      : ""
                  }`}
                >
                  {srcUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={srcUrl}
                      alt={`${fileName} page ${pageNum}`}
                      className={`${
                        scaleMode === "shrink"
                          ? "max-w-full max-h-full"
                          : "w-full h-full"
                      } object-contain transition-transform duration-150 ${
                        colorMode === "bw" ? "grayscale contrast-110" : ""
                      }`}
                      style={{
                        transform: `scale(${visualZoom})`,
                      }}
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-1 text-[#94A3B8] text-[11px]">
                      <FileText className="w-5 h-5" />
                      <span>Page {pageNum}</span>
                    </div>
                  )}

                  {pagesPerSheet > 1 && (
                    <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-[#0B1D33]/75 text-white text-[9px] font-bold">
                      p.{pageNum}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Sheet Navigation & Summary Bar */}
      <div className="px-3.5 py-2.5 bg-white border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safeSheetIdx <= 0}
            onClick={() => {
              const next = Math.max(0, safeSheetIdx - 1);
              setSheetIdx(next);
              const firstInGroup = sheetGroups[next]?.sourcePages[0];
              if (firstInGroup) onActiveSourcePageChange?.(firstInGroup);
            }}
            aria-label="Previous sheet side"
            className="w-7 h-7 rounded-lg border border-[#E2E8F0] flex items-center justify-center text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="font-bold text-[#1E1E1E] px-1">
            Side {safeSheetIdx + 1} / {Math.max(1, sheetGroups.length)}
          </span>
          <button
            type="button"
            disabled={safeSheetIdx >= sheetGroups.length - 1}
            onClick={() => {
              const next = Math.min(sheetGroups.length - 1, safeSheetIdx + 1);
              setSheetIdx(next);
              const firstInGroup = sheetGroups[next]?.sourcePages[0];
              if (firstInGroup) onActiveSourcePageChange?.(firstInGroup);
            }}
            aria-label="Next sheet side"
            className="w-7 h-7 rounded-lg border border-[#E2E8F0] flex items-center justify-center text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="text-[11px] font-medium text-[#475569]">
          Showing page{activeGroup.sourcePages.length > 1 ? "s" : ""}{" "}
          <strong className="text-[#0B1D33]">
            {activeGroup.sourcePages.join(", ")}
          </strong>
          {sides === "double"
            ? ` • ${duplexEdge === "short" ? "Short-edge" : "Long-edge"} duplex`
            : " • 1-sided"}
        </div>
      </div>
    </div>
  );
}
