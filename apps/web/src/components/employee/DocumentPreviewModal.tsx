"use client";

import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, X } from "lucide-react";
import { StatusBadge } from "@/components/ui/Primitives";
import { renderPdfPageToDataUrl } from "@/lib/pdf-preview";
import type { ColorMode } from "@/types/print";

interface DocumentPreviewModalProps {
  onClose: () => void;
  fileName: string;
  fileMime: string;
  totalPages: number;
  colorMode: ColorMode;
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
  includedPages,
  pdfBuffer,
  fallbackThumbnail,
}: DocumentPreviewModalProps) {
  const [currentPage, setCurrentPage] = useState(1);
  const [renderedState, setRenderedState] = useState<{
    page: number;
    url: string;
  } | null>(null);

  const isPdf = fileMime === "application/pdf" && Boolean(pdfBuffer);

  useEffect(() => {
    if (!isPdf || !pdfBuffer) return;

    let cancelled = false;
    renderPdfPageToDataUrl(pdfBuffer, currentPage, 680)
      .then((url) => {
        if (!cancelled) setRenderedState({ page: currentPage, url });
      })
      .catch(() => {
        if (!cancelled && fallbackThumbnail) {
          setRenderedState({ page: currentPage, url: fallbackThumbnail });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isPdf, currentPage, pdfBuffer, fallbackThumbnail]);

  const rendering = isPdf && renderedState?.page !== currentPage;
  const displayUrl = isPdf
    ? renderedState?.page === currentPage
      ? renderedState.url
      : fallbackThumbnail
    : fallbackThumbnail;

  const isIncluded = includedPages.includes(currentPage);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Document Print Preview"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl bg-white overflow-hidden shadow-2xl flex flex-col max-h-[90dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0B1D33] text-white px-4 py-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-bold truncate">{fileName}</div>
            <div className="text-[11px] text-white/75">
              {colorMode === "bw"
                ? "Black & White Preview (HP M208dw)"
                : "Color Preview (Epson L8050)"}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 bg-[#F5F5F5] flex flex-col items-center justify-center gap-3">
          <div className="flex items-center justify-between w-full">
            <StatusBadge tone={isIncluded ? "success" : "warning"}>
              {isIncluded ? "Included in Print ✓" : "Skipped by Page Range"}
            </StatusBadge>
            <span className="text-xs font-semibold text-[#475569]">
              Page {currentPage} of {totalPages}
            </span>
          </div>

          <div className="relative w-full min-h-[320px] rounded-2xl bg-white border border-[#E2E8F0] p-2 flex items-center justify-center overflow-hidden shadow-xs">
            {rendering && (
              <div className="absolute inset-0 bg-white/70 flex items-center justify-center z-10">
                <Loader2 className="w-6 h-6 animate-spin text-[#2C76FF]" />
              </div>
            )}
            {displayUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={displayUrl}
                alt={`Page ${currentPage} preview`}
                className={`max-h-[55dvh] w-auto object-contain rounded-lg transition ${
                  colorMode === "bw" ? "grayscale" : ""
                }`}
              />
            ) : (
              <span className="text-xs text-[#64748B]">
                Preview unavailable
              </span>
            )}
          </div>
        </div>

        <div className="px-4 py-3 bg-white border-t border-[#E2E8F0] flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="inline-flex items-center gap-1 min-h-[40px] px-3.5 rounded-full border border-[#E2E8F0] text-xs font-semibold disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            Prev
          </button>
          <span className="text-xs font-bold text-[#1E1E1E]">
            Page {currentPage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            className="inline-flex items-center gap-1 min-h-[40px] px-3.5 rounded-full border border-[#E2E8F0] text-xs font-semibold disabled:opacity-40 cursor-pointer"
          >
            Next
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
