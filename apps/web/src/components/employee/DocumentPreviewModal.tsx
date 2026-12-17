"use client";

import React, { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { StatusBadge } from "@/components/ui/Primitives";
import { renderPdfPageToDataUrl } from "@/lib/pdf-preview";
import { calculatePhysicalSheets } from "@/lib/print-cost";
import type { ColorMode, OrientationMode, SidesMode } from "@/types/print";

interface DocumentPreviewModalProps {
  onClose: () => void;
  fileName: string;
  fileMime: string;
  totalPages: number;
  colorMode: ColorMode;
  orientation: OrientationMode;
  sides: SidesMode;
  copies: number;
  includedPages: number[];
  pdfBuffer: ArrayBuffer | null;
  fallbackThumbnail: string | null;
}

export function DocumentPreviewModal({
  onClose,
  fileName,
  fileMime,
  totalPages,
  colorMode,
  orientation,
  sides,
  copies,
  includedPages,
  pdfBuffer,
  fallbackThumbnail,
}: DocumentPreviewModalProps) {
  const initialPage = includedPages.length > 0 ? includedPages[0] : 1;
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [zoom, setZoom] = useState(1);
  const [renderedState, setRenderedState] = useState<{
    page: number;
    url: string | null;
    error: boolean;
  } | null>(null);

  const isPdf = fileMime === "application/pdf" && Boolean(pdfBuffer);

  useEffect(() => {
    if (!isPdf || !pdfBuffer) return;

    let cancelled = false;
    renderPdfPageToDataUrl(pdfBuffer, currentPage, 720)
      .then((url) => {
        if (!cancelled) setRenderedState({ page: currentPage, url, error: false });
      })
      .catch(() => {
        if (!cancelled) {
          setRenderedState({ page: currentPage, url: null, error: true });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isPdf, currentPage, pdfBuffer]);

  const rendering = isPdf && renderedState?.page !== currentPage;
  const renderFailed = isPdf && renderedState?.page === currentPage && renderedState.error;
  const displayUrl = isPdf
    ? renderedState?.page === currentPage
      ? renderedState.url
      : null
    : fallbackThumbnail;

  const isIncluded = includedPages.includes(currentPage);
  const selectedCount = includedPages.length || totalPages;
  const totalPrintPages = selectedCount * copies;
  const physicalSheets = calculatePhysicalSheets({
    selectedPageCount: selectedCount,
    copies,
    sides,
  });

  return (
    <Dialog
      open={true}
      onClose={onClose}
      title="ApplyWizz Snap · Document Preview"
      subtitle={`${fileName} • ${colorMode === "bw" ? "Black & White" : "Color"} • ${orientation === "landscape" ? "Landscape" : "Portrait"}`}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StatusBadge tone={isIncluded ? "success" : "warning"}>
            {isIncluded ? "Included in Print ✓" : "Skipped by Page Range"}
          </StatusBadge>
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Zoom out"
              disabled={zoom <= 0.75}
              onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))}
              className="px-2 py-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs font-bold tabular-nums w-10 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              aria-label="Zoom in"
              disabled={zoom >= 1.75}
              onClick={() => setZoom((z) => Math.min(1.75, +(z + 0.25).toFixed(2)))}
              className="px-2 py-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="w-full rounded-2xl border border-[#E2E8F0] bg-[#F1F5F9] p-3 min-h-[220px] max-h-[46dvh] overflow-auto flex items-center justify-center">
          {rendering ? (
            <div className="flex flex-col items-center gap-2 text-xs text-[#64748B]">
              <Loader2 className="w-6 h-6 animate-spin text-[#2C76FF]" />
              Rendering page {currentPage}...
            </div>
          ) : renderFailed || !displayUrl ? (
            <div className="text-center text-xs text-[#B91C1C] font-medium p-4">
              Could not render page {currentPage}. Try another page or close preview.
            </div>
          ) : (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={displayUrl}
              alt={`Page ${currentPage} preview`}
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: "center center",
              }}
              className={`max-h-[40dvh] w-auto rounded-xl border border-[#E2E8F0] bg-white shadow-sm transition-transform ${
                colorMode === "bw" ? "grayscale contrast-110" : ""
              } ${!isIncluded ? "opacity-45" : ""}`}
            />
          )}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-full border border-[#E2E8F0] bg-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              Prev
            </button>
            <span className="text-xs font-bold text-[#1E1E1E]">
              Page {currentPage} of {totalPages}
            </span>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-full border border-[#E2E8F0] bg-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-center text-xs">
          <div>
            <div className="text-[#64748B]">Mode</div>
            <div className="font-bold text-[#1E1E1E]">
              {sides === "double" ? "Double" : "Single"} • {copies}×
            </div>
          </div>
          <div>
            <div className="text-[#64748B]">Total Pages</div>
            <div className="font-bold text-[#1E1E1E]">{totalPrintPages}</div>
          </div>
          <div>
            <div className="text-[#64748B]">Est. Sheets</div>
            <div className="font-bold text-[#1E1E1E]">{physicalSheets}</div>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
