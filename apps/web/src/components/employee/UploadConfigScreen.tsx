"use client";

import React, { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertTriangle,
  Check,
  Clock,
  Droplet,
  Eye,
  FileText,
  History,
  Image as ImageIcon,
  Minus,
  Plus,
  Upload,
} from "lucide-react";
import { ApplyWizzLogo } from "@/components/ui/ApplyWizzLogo";
import {
  Button,
  Card,
  SegmentedToggle,
  StatusBadge,
} from "@/components/ui/Primitives";
import {
  ALLOWED_MIMES,
  MAX_COPIES,
  MAX_FILE_BYTES,
  MAX_FILE_MB,
  MAX_SOURCE_PAGES,
} from "@/lib/constants";
import { parsePageRange, resolvePrintRouting } from "@/lib/page-range";
import {
  readFileAsDataUrl,
  renderPdfPageToDataUrl,
} from "@/lib/pdf-preview";
import type {
  ColorMode,
  OrientationMode,
  SidesMode,
  SystemStatusResponse,
} from "@/types/print";

const DocumentPreviewModal = dynamic(
  () =>
    import("@/components/employee/DocumentPreviewModal").then(
      (mod) => mod.DocumentPreviewModal
    ),
  { ssr: false }
);

export interface PreparedDraftState {
  draftId: string;
  fileName: string;
  fileMime: string;
  fileSizeBytes: number;
  sourcePageCount: number;
  colorMode: ColorMode;
  sides: SidesMode;
  orientation: OrientationMode;
  copies: number;
  pageRangeInput: string;
  selectedPageCount: number;
  normalizedRange: string;
  totalPrintPages: number;
  requiresApproval: boolean;
  targetPrinter: "hp_m208dw" | "epson_l8050";
  queueIfOffline: boolean;
  thumbnailDataUrl?: string | null;
}

interface UploadConfigScreenProps {
  systemStatus: SystemStatusResponse | null;
  initialDraft: PreparedDraftState | null;
  onContinue: (draft: PreparedDraftState) => void;
}

export function UploadConfigScreen({
  systemStatus,
  initialDraft,
  onContinue,
}: UploadConfigScreenProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [existingDraft, setExistingDraft] = useState<PreparedDraftState | null>(
    initialDraft
  );
  const [fileName, setFileName] = useState(initialDraft?.fileName || "");
  const [fileMime, setFileMime] = useState(initialDraft?.fileMime || "");
  const [fileSizeBytes, setFileSizeBytes] = useState(
    initialDraft?.fileSizeBytes || 0
  );
  const [sourcePageCount, setSourcePageCount] = useState(
    initialDraft?.sourcePageCount || 0
  );

  const [colorMode, setColorMode] = useState<ColorMode>(
    initialDraft?.colorMode || "bw"
  );
  const [sides, setSides] = useState<SidesMode>(
    initialDraft?.sides || "double"
  );
  const [orientation, setOrientation] = useState<OrientationMode>(
    initialDraft?.orientation || "portrait"
  );
  const [copies, setCopies] = useState(initialDraft?.copies || 1);
  const [rangeMode, setRangeMode] = useState<"all" | "custom">(
    initialDraft && initialDraft.pageRangeInput !== "all" ? "custom" : "all"
  );
  const [customRange, setCustomRange] = useState(
    initialDraft && initialDraft.pageRangeInput !== "all"
      ? initialDraft.pageRangeInput
      : "1"
  );
  const [queueIfOffline, setQueueIfOffline] = useState(
    initialDraft?.queueIfOffline ?? false
  );

  const [inspecting, setInspecting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [thumbnailDataUrl, setThumbnailDataUrl] = useState<string | null>(
    initialDraft?.thumbnailDataUrl ?? null
  );
  const [pdfBuffer, setPdfBuffer] = useState<ArrayBuffer | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const hasFile = Boolean(selectedFile || existingDraft);

  const rangeCheck = useMemo(() => {
    if (!sourcePageCount) return { ok: false, normalized: "all", count: 0 };
    return parsePageRange(
      rangeMode === "all" ? "all" : customRange,
      sourcePageCount
    );
  }, [rangeMode, customRange, sourcePageCount]);

  const threshold = systemStatus?.approvalPageThreshold ?? 10;
  const hpOnline = systemStatus?.hp.online ?? false;
  const epsonOnline = systemStatus?.epson.online ?? false;
  const agentOnline = systemStatus?.agentOnline ?? false;
  const fallbackEnabled = systemStatus?.bwFallbackToEpson ?? false;

  const routing = useMemo(() => {
    return resolvePrintRouting({
      colorMode,
      requestedSides: sides,
      selectedPageCount: rangeCheck.ok ? rangeCheck.count : sourcePageCount || 1,
      copies,
      approvalThreshold: threshold,
      hpOnline,
      epsonOnline,
      bwFallbackToEpson: fallbackEnabled,
    });
  }, [
    colorMode,
    sides,
    rangeCheck.ok,
    rangeCheck.count,
    sourcePageCount,
    copies,
    threshold,
    hpOnline,
    epsonOnline,
    fallbackEnabled,
  ]);

  const sidesLockedToSingle = routing.targetPrinter === "epson_l8050";

  const targetPrinterOffline =
    Boolean(systemStatus) &&
    (!agentOnline ||
      (routing.targetPrinter === "hp_m208dw" && !hpOnline) ||
      (routing.targetPrinter === "epson_l8050" && !epsonOnline));

  async function handleFileSelect(file: File | undefined) {
    if (!file) return;
    setFileError(null);
    setExistingDraft(null);
    setSelectedFile(null);

    if (!ALLOWED_MIMES.includes(file.type as (typeof ALLOWED_MIMES)[number])) {
      setFileError(
        "Unsupported format. Please choose a PDF, JPG, PNG, or WEBP."
      );
      return;
    }

    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      setFileError(`File must be smaller than ${MAX_FILE_MB} MB.`);
      return;
    }

    setInspecting(true);
    try {
      let pages = 1;
      let thumb: string | null = null;
      let bufferCopy: ArrayBuffer | null = null;

      if (file.type === "application/pdf") {
        const buffer = await file.arrayBuffer();
        bufferCopy = buffer;
        try {
          const { PDFDocument } = await import("pdf-lib");
          const pdf = await PDFDocument.load(buffer, {
            ignoreEncryption: false,
          });
          pages = pdf.getPageCount();
        } catch {
          setFileError(
            "This PDF is password-protected or corrupt. Please unlock it and re-upload."
          );
          return;
        }
        if (pages < 1 || pages > MAX_SOURCE_PAGES) {
          setFileError(
            `PDF has ${pages} pages (max allowed is ${MAX_SOURCE_PAGES} pages).`
          );
          return;
        }
        try {
          thumb = await renderPdfPageToDataUrl(buffer, 1, 220);
        } catch {
          thumb = null;
        }
      } else {
        try {
          thumb = await readFileAsDataUrl(file);
        } catch {
          thumb = null;
        }
      }

      setSelectedFile(file);
      setFileName(file.name);
      setFileMime(file.type);
      setFileSizeBytes(file.size);
      setSourcePageCount(pages);
      setThumbnailDataUrl(thumb);
      setPdfBuffer(bufferCopy);
      setRangeMode("all");
      setCustomRange(pages > 1 ? `1-${Math.min(pages, 3)}` : "1");
    } finally {
      setInspecting(false);
    }
  }

  function handleColorChange(nextMode: ColorMode) {
    setColorMode(nextMode);
    if (nextMode === "color") {
      setSides("single");
    }
  }

  async function handleContinue() {
    if (!hasFile || !rangeCheck.ok) return;

    if (existingDraft && !selectedFile) {
      onContinue({
        ...existingDraft,
        colorMode,
        sides: routing.effectiveSides,
        orientation,
        copies,
        pageRangeInput: rangeMode === "all" ? "all" : customRange,
        selectedPageCount: rangeCheck.count,
        normalizedRange: rangeCheck.normalized,
        totalPrintPages: routing.totalPrintPages,
        requiresApproval: routing.requiresApproval,
        targetPrinter: routing.targetPrinter,
        queueIfOffline,
        thumbnailDataUrl,
      });
      return;
    }

    if (!selectedFile) return;

    setUploading(true);
    setFileError(null);

    try {
      const prepRes = await fetch("/api/uploads/prepare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName,
          fileMime,
          fileSizeBytes,
          sourcePageCount,
        }),
      });
      const prepData = await prepRes.json();
      if (!prepRes.ok) {
        throw new Error(prepData.error || "Unable to start upload.");
      }

      const uploadRes = await fetch(prepData.signedUrl, {
        method: "PUT",
        headers: { "Content-Type": fileMime },
        body: selectedFile,
      });

      if (!uploadRes.ok) {
        throw new Error("File upload failed. Check your connection and retry.");
      }

      const nextDraft: PreparedDraftState = {
        draftId: prepData.draftId,
        fileName,
        fileMime,
        fileSizeBytes,
        sourcePageCount,
        colorMode,
        sides: routing.effectiveSides,
        orientation,
        copies,
        pageRangeInput: rangeMode === "all" ? "all" : customRange,
        selectedPageCount: rangeCheck.count,
        normalizedRange: rangeCheck.normalized,
        totalPrintPages: routing.totalPrintPages,
        requiresApproval: routing.requiresApproval,
        targetPrinter: routing.targetPrinter,
        queueIfOffline,
        thumbnailDataUrl,
      };
      setExistingDraft(nextDraft);
      setSelectedFile(null);
      onContinue(nextDraft);
    } catch (err) {
      setFileError(
        err instanceof Error ? err.message : "Upload failed. Please try again."
      );
    } finally {
      setUploading(false);
    }
  }

  const canContinue =
    hasFile &&
    rangeCheck.ok &&
    !inspecting &&
    !uploading &&
    (!targetPrinterOffline || queueIfOffline);

  const hpQueueCount = systemStatus?.hpQueueCount ?? 0;
  const epsonQueueCount = systemStatus?.epsonQueueCount ?? 0;

  return (
    <div className="min-h-[100dvh] flex flex-col max-w-md mx-auto bg-[#F5F5F5]">
      {/* Branded Apply Wizz Header */}
      <header className="sticky top-0 z-20 bg-[#0B1D33] text-white px-4 py-3 flex items-center justify-between gap-2 shadow-xs">
        <ApplyWizzLogo dark subtitle="PRINT" />

        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/history"
            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold text-white transition"
          >
            <History className="w-3.5 h-3.5 text-[#29FE29]" />
            My Prints
          </Link>
          <span className="text-xs font-medium text-white/75">1/2</span>
        </div>
      </header>

      {/* Scrollable Body */}
      <main className="flex-1 px-4 py-4 space-y-4">
        {/* Immediate Printer Status at Scan Point */}
        {!systemStatus ? (
          <div className="rounded-2xl bg-white border border-[#E2E8F0] px-3.5 py-2.5 text-xs text-[#475569]">
            Checking office printers on ITS-WIFI...
          </div>
        ) : targetPrinterOffline ? (
          <div className="rounded-2xl bg-[#FF5C5C]/12 border border-[#FF5C5C]/40 p-3.5 space-y-2.5 text-xs">
            <div className="flex items-start gap-2.5 text-[#1E1E1E]">
              <AlertTriangle className="w-4 h-4 text-[#FF5C5C] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-[#B91C1C]">
                  {!agentOnline
                    ? "Office Print PC is currently OFF"
                    : routing.targetPrinter === "hp_m208dw"
                      ? "HP LaserJet M208dw is currently OFF"
                      : "Epson EcoTank L8050 is currently OFF"}
                </div>
                <div className="text-[#475569] mt-0.5">
                  Switch it on to print right away (updates automatically), or
                  queue your file and get emailed when printed.
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2.5 bg-white border border-[#E2E8F0] rounded-xl px-3 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={queueIfOffline}
                onChange={(e) => setQueueIfOffline(e.target.checked)}
                className="w-4 h-4 accent-[#2C76FF]"
              />
              <span className="font-semibold text-[#1E1E1E]">
                Queue anyway &amp; email me when ready (2h hold)
              </span>
            </label>
          </div>
        ) : (
          <div className="rounded-2xl bg-white border border-[#E2E8F0] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[#1E1E1E]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#29FE29] ring-2 ring-[#29FE29]/30" />
              Printers Ready on ITS-WIFI
            </div>
            {(hpQueueCount > 0 || epsonQueueCount > 0) && (
              <StatusBadge tone="primary">
                <Clock className="w-3 h-3" />
                {hpQueueCount + epsonQueueCount} in queue
              </StatusBadge>
            )}
          </div>
        )}

        {/* File Picker / Preview */}
        <section aria-label="Document upload">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              void handleFileSelect(e.target.files?.[0]);
              e.target.value = "";
            }}
          />

          {!hasFile ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full rounded-2xl border-2 border-dashed border-[#2C76FF]/40 bg-white p-6 text-center hover:border-[#2C76FF] hover:bg-[#EFFBFF]/40 transition cursor-pointer"
            >
              <div className="mx-auto w-12 h-12 rounded-2xl bg-[#EFFBFF] text-[#2C76FF] flex items-center justify-center mb-2.5">
                <Upload className="w-5 h-5" />
              </div>
              <div className="text-sm font-bold text-[#1E1E1E]">
                {inspecting
                  ? "Inspecting document..."
                  : "Tap to upload PDF or Image"}
              </div>
              <div className="text-xs text-[#64748B] mt-1">
                PDF, JPG, PNG, WEBP • Max {MAX_FILE_MB} MB
              </div>
            </button>
          ) : (
            <Card className="p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setPreviewOpen(true)}
                  title="Tap to preview document"
                  className="relative w-12 h-16 rounded-xl border border-[#CBD5E1] bg-white overflow-hidden flex items-center justify-center shrink-0 shadow-xs cursor-pointer"
                >
                  {thumbnailDataUrl ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={thumbnailDataUrl}
                        alt={`${fileName} preview`}
                        className={`w-full h-full object-cover transition ${
                          colorMode === "bw" ? "grayscale" : ""
                        }`}
                      />
                      <span className="absolute bottom-0 inset-x-0 bg-[#0B1D33]/85 text-white text-[9px] font-bold text-center py-0.5">
                        PREVIEW
                      </span>
                    </>
                  ) : fileMime === "application/pdf" ? (
                    <FileText className="w-5 h-5 text-[#2C76FF]" />
                  ) : (
                    <ImageIcon className="w-5 h-5 text-[#2C76FF]" />
                  )}
                </button>
                <div className="min-w-0">
                  <div className="text-sm font-bold truncate text-[#1E1E1E]">
                    {fileName}
                  </div>
                  <div className="text-xs text-[#64748B]">
                    {sourcePageCount} {sourcePageCount === 1 ? "page" : "pages"}{" "}
                    • {(fileSizeBytes / (1024 * 1024)).toFixed(2)} MB
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreviewOpen(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#2C76FF] mt-0.5 cursor-pointer"
                  >
                    <Eye className="w-3 h-3" />
                    Tap to preview pages
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[36px] px-3 text-xs font-bold text-[#2C76FF] shrink-0 cursor-pointer rounded-full hover:bg-[#EFFBFF]"
              >
                Change
              </button>
            </Card>
          )}

          {fileError && (
            <p className="mt-2 text-xs font-semibold text-[#B91C1C] bg-[#FF5C5C]/15 border border-[#FF5C5C]/40 px-3 py-2 rounded-xl">
              {fileError}
            </p>
          )}
        </section>

        {/* Print Mode */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
            Print Mode
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => handleColorChange("bw")}
              className={`relative text-left p-3.5 rounded-2xl border transition cursor-pointer min-h-[104px] ${
                colorMode === "bw"
                  ? "border-2 border-[#2C76FF] bg-[#EFFBFF]"
                  : "border-[#E2E8F0] bg-white hover:border-[#CBD5E1]"
              }`}
            >
              {colorMode === "bw" && (
                <span className="absolute top-2.5 right-2.5 w-5 h-5 rounded-full bg-[#2C76FF] text-white flex items-center justify-center">
                  <Check className="w-3 h-3" />
                </span>
              )}
              <Droplet className="w-5 h-5 text-[#1E1E1E] mb-2" />
              <div className="text-sm font-bold text-[#1E1E1E]">
                Black &amp; White
              </div>
              <div className="text-xs text-[#64748B] mt-0.5">
                HP M208dw •{" "}
                <span
                  className={
                    hpOnline
                      ? "text-[#15803D] font-semibold"
                      : "text-[#FF5C5C] font-semibold"
                  }
                >
                  {hpOnline ? "Ready" : "OFF"}
                </span>
              </div>
              {hpQueueCount > 0 && (
                <div className="mt-1.5 text-[11px] font-semibold text-[#2C76FF]">
                  {hpQueueCount} {hpQueueCount === 1 ? "job" : "jobs"} ahead
                </div>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleColorChange("color")}
              className={`relative text-left p-3.5 rounded-2xl border transition cursor-pointer min-h-[104px] ${
                colorMode === "color"
                  ? "border-2 border-[#2C76FF] bg-[#EFFBFF]"
                  : "border-[#E2E8F0] bg-white hover:border-[#CBD5E1]"
              }`}
            >
              {colorMode === "color" && (
                <span className="absolute top-2.5 right-2.5 w-5 h-5 rounded-full bg-[#2C76FF] text-white flex items-center justify-center">
                  <Check className="w-3 h-3" />
                </span>
              )}
              <Droplet className="w-5 h-5 text-[#2C76FF] mb-2" />
              <div className="text-sm font-bold text-[#1E1E1E]">Color</div>
              <div className="text-xs text-[#64748B] mt-0.5">
                Epson L8050 •{" "}
                <span
                  className={
                    epsonOnline
                      ? "text-[#15803D] font-semibold"
                      : "text-[#FF5C5C] font-semibold"
                  }
                >
                  {epsonOnline ? "Ready" : "OFF"}
                </span>
              </div>
              {epsonQueueCount > 0 && (
                <div className="mt-1.5 text-[11px] font-semibold text-[#2C76FF]">
                  {epsonQueueCount} {epsonQueueCount === 1 ? "job" : "jobs"} ahead
                </div>
              )}
            </button>
          </div>

          {routing.usedFallback && (
            <p className="text-xs font-medium text-[#1E1E1E] bg-[#FFDE59]/45 border border-[#FFDE59] px-3 py-2 rounded-xl">
              HP M208dw is offline — Admin fallback will print single-sided
              B&amp;W on Epson L8050.
            </p>
          )}
        </section>

        {/* Print Options */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
            Print Options
          </h2>

          <Card className="p-0 divide-y divide-[#E2E8F0]">
            {/* Sides */}
            <div className="p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">Sides</span>
                <SegmentedToggle
                  value={sidesLockedToSingle ? "single" : sides}
                  onChange={setSides}
                  disabled={sidesLockedToSingle}
                  options={[
                    { value: "single", label: "Single" },
                    { value: "double", label: "Double-sided" },
                  ]}
                />
              </div>
              {sidesLockedToSingle && (
                <p className="text-xs text-[#64748B]">
                  Note: Epson EcoTank L8050 has no automatic double-sided (duplex)
                  hardware, so Color prints single-sided only (prevents manual-flip
                  popups). Switch to Black &amp; White (HP M208dw) for double-sided.
                </p>
              )}
            </div>

            {/* Orientation */}
            <div className="p-3.5 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">Orientation</span>
              <SegmentedToggle
                value={orientation}
                onChange={setOrientation}
                options={[
                  { value: "portrait", label: "Portrait" },
                  { value: "landscape", label: "Landscape" },
                ]}
              />
            </div>

            {/* Copies */}
            <div className="p-3.5 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold">Copies</span>
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Decrease copies"
                  onClick={() => setCopies((c) => Math.max(1, c - 1))}
                  className="w-11 h-11 rounded-full border border-[#E2E8F0] bg-[#F5F5F5] flex items-center justify-center cursor-pointer active:scale-95"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-8 text-center text-sm font-bold tabular-nums">
                  {copies}
                </span>
                <button
                  type="button"
                  aria-label="Increase copies"
                  onClick={() => setCopies((c) => Math.min(MAX_COPIES, c + 1))}
                  className="w-11 h-11 rounded-full border border-[#E2E8F0] bg-[#F5F5F5] flex items-center justify-center cursor-pointer active:scale-95"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Page Range */}
            <div className="p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">Page Range</span>
                <SegmentedToggle
                  value={rangeMode}
                  onChange={setRangeMode}
                  options={[
                    {
                      value: "all",
                      label: sourcePageCount
                        ? `All (1–${sourcePageCount})`
                        : "All",
                    },
                    { value: "custom", label: "Custom" },
                  ]}
                />
              </div>

              {rangeMode === "custom" && (
                <div>
                  <input
                    type="text"
                    value={customRange}
                    onChange={(e) => setCustomRange(e.target.value)}
                    placeholder="e.g. 1-3, 5"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] text-base focus:outline-none focus:border-[#2C76FF]"
                  />
                  {hasFile && !rangeCheck.ok && (
                    <p className="text-xs text-[#B91C1C] mt-1 font-medium">
                      {"error" in rangeCheck
                        ? rangeCheck.error
                        : "Invalid range"}
                    </p>
                  )}
                </div>
              )}
            </div>
          </Card>
        </section>

        {/* > 10 Pages Admin Approval Notice */}
        {hasFile && rangeCheck.ok && routing.requiresApproval && (
          <div className="rounded-2xl bg-[#FFDE59]/40 border border-[#FFDE59] p-3.5 flex items-start gap-2.5 text-xs text-[#1E1E1E]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong>Admin approval required:</strong> Total output is{" "}
              <strong>{routing.totalPrintPages} pages</strong> (&gt; {threshold}{" "}
              pages). It will print once approved by Admin.
            </div>
          </div>
        )}
      </main>

      {/* Sticky Thumb-Friendly CTA */}
      <footer className="sticky bottom-0 z-20 bg-white/95 backdrop-blur border-t border-[#E2E8F0] px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
        <Button
          fullWidth
          disabled={!canContinue}
          onClick={() => void handleContinue()}
          className="min-h-[48px] text-base"
        >
          {uploading
            ? "Uploading Document..."
            : targetPrinterOffline && !queueIfOffline
              ? "Printer Off — Enable Queue Above"
              : "Continue →"}
        </Button>
      </footer>

      {previewOpen && (
        <DocumentPreviewModal
          onClose={() => setPreviewOpen(false)}
          fileName={fileName}
          fileMime={fileMime}
          totalPages={sourcePageCount}
          colorMode={colorMode}
          includedPages={
            rangeCheck.ok && "pages" in rangeCheck ? rangeCheck.pages : []
          }
          pdfBuffer={pdfBuffer}
          fallbackThumbnail={thumbnailDataUrl}
        />
      )}
    </div>
  );
}
