"use client";

import React, { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertTriangle,
  Clock,
  Eye,
  FileText,
  History,
  Image as ImageIcon,
} from "lucide-react";
import { ApplyWizzLogo } from "@/components/ui/ApplyWizzLogo";
import { Button, Card, StatusBadge } from "@/components/ui/Primitives";
import { HeroLandingStage } from "@/components/employee/HeroLandingStage";
import { PrintPreviewPane } from "@/components/employee/PrintPreviewPane";
import { PrintSettingsPanel } from "@/components/employee/PrintSettingsPanel";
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
import {
  computeLayoutSummary,
  inspectPdfPages,
  recommendedDuplexEdge,
} from "@/lib/print-layout";
import type {
  ColorMode,
  DuplexEdge,
  MarginsMode,
  OrientationMode,
  PageSelectionMode,
  PagesPerSheet,
  PdfInspectionSummary,
  ScaleMode,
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
  pagesPerSheet: PagesPerSheet;
  margins: MarginsMode;
  scaleMode: ScaleMode;
  scalePercent: number;
  duplexEdge: DuplexEdge;
  collate: boolean;
  reverseOrder: boolean;
  detectedPaperSize: string | null;
  sheetCount: number;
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
  unlimitedPrinting?: boolean;
  onContinue: (draft: PreparedDraftState) => void;
}

function initialSelectionModeFromDraft(
  draft: PreparedDraftState | null
): PageSelectionMode {
  if (!draft || draft.pageRangeInput === "all") return "all";
  if (draft.pageRangeInput === "odd") return "odd";
  if (draft.pageRangeInput === "even") return "even";
  return "custom";
}

function probeImageOrientation(dataUrl: string): Promise<OrientationMode> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve("portrait");
      return;
    }
    const img = new window.Image();
    img.onload = () => {
      resolve(img.naturalWidth > img.naturalHeight ? "landscape" : "portrait");
    };
    img.onerror = () => resolve("portrait");
    img.src = dataUrl;
  });
}

export function UploadConfigScreen({
  systemStatus,
  initialDraft,
  unlimitedPrinting = false,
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
  const [duplexEdge, setDuplexEdge] = useState<DuplexEdge>(
    initialDraft?.duplexEdge || "long"
  );
  const [orientation, setOrientation] = useState<OrientationMode>(
    initialDraft?.orientation || "portrait"
  );
  const [copies, setCopies] = useState(initialDraft?.copies || 1);
  const [collate, setCollate] = useState(initialDraft?.collate ?? true);

  const [pageSelectionMode, setPageSelectionMode] = useState<PageSelectionMode>(
    () => initialSelectionModeFromDraft(initialDraft)
  );
  const [customRange, setCustomRange] = useState(
    initialDraft &&
      !["all", "odd", "even"].includes(initialDraft.pageRangeInput)
      ? initialDraft.pageRangeInput
      : "1"
  );
  const [activePreviewSourcePage, setActivePreviewSourcePage] = useState(1);

  const [pagesPerSheet, setPagesPerSheet] = useState<PagesPerSheet>(
    initialDraft?.pagesPerSheet || 1
  );
  const [margins, setMargins] = useState<MarginsMode>(
    initialDraft?.margins || "default"
  );
  const [scaleMode, setScaleMode] = useState<ScaleMode>(
    initialDraft?.scaleMode || "fit"
  );
  const [scalePercent, setScalePercent] = useState(
    initialDraft?.scalePercent || 100
  );
  const [reverseOrder, setReverseOrder] = useState(
    initialDraft?.reverseOrder ?? false
  );
  const [advancedOpen, setAdvancedOpen] = useState(false);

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
  const [inspection, setInspection] = useState<PdfInspectionSummary | null>(
    null
  );
  const [previewOpen, setPreviewOpen] = useState(false);

  const hasFile = Boolean(selectedFile || existingDraft);

  const effectiveRangeInput = useMemo(() => {
    if (pageSelectionMode === "all") return "all";
    if (pageSelectionMode === "odd") return "odd";
    if (pageSelectionMode === "even") return "even";
    if (pageSelectionMode === "current") {
      const clamped = Math.max(
        1,
        Math.min(sourcePageCount || 1, activePreviewSourcePage)
      );
      return String(clamped);
    }
    return customRange;
  }, [
    pageSelectionMode,
    sourcePageCount,
    activePreviewSourcePage,
    customRange,
  ]);

  const rangeCheck = useMemo(() => {
    if (!sourcePageCount) {
      return { ok: false, normalized: "all", count: 0, pages: [] as number[] };
    }
    return parsePageRange(effectiveRangeInput, sourcePageCount);
  }, [effectiveRangeInput, sourcePageCount]);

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
      bypassApproval: unlimitedPrinting,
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
    unlimitedPrinting,
  ]);

  const layoutSummary = useMemo(
    () =>
      computeLayoutSummary({
        selectedPageCount: rangeCheck.ok
          ? rangeCheck.count
          : sourcePageCount || 1,
        copies,
        sides: routing.effectiveSides,
        pagesPerSheet,
        scaleMode,
        scalePercent,
      }),
    [
      rangeCheck.ok,
      rangeCheck.count,
      sourcePageCount,
      copies,
      routing.effectiveSides,
      pagesPerSheet,
      scaleMode,
      scalePercent,
    ]
  );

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
        "Unsupported file type. Only PDF, JPG, PNG, and WEBP can be printed directly (for Excel/Word files, please Save/Export as PDF first)."
      );
      return;
    }

    if (file.size === 0) {
      setFileError("Selected file is empty (0 bytes).");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFileError(`File must be smaller than ${MAX_FILE_MB} MB.`);
      return;
    }

    setInspecting(true);
    try {
      let pages = 1;
      let thumb: string | null = null;
      let bufferCopy: ArrayBuffer | null = null;
      let nextInspection: PdfInspectionSummary | null = null;

      if (file.type === "application/pdf") {
        const buffer = await file.arrayBuffer();
        bufferCopy = buffer;
        try {
          const { PDFDocument } = await import("pdf-lib");
          const pdf = await PDFDocument.load(buffer, {
            ignoreEncryption: false,
          });
          pages = pdf.getPageCount();
          const pageDims = pdf.getPages().map((page) => {
            const size = page.getSize();
            const rot = page.getRotation().angle;
            return {
              widthPt: size.width,
              heightPt: size.height,
              rotationDeg: rot,
            };
          });
          nextInspection = inspectPdfPages(pageDims);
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
          thumb = await renderPdfPageToDataUrl(buffer, 1, 480);
        } catch {
          thumb = null;
        }
      } else {
        try {
          thumb = await readFileAsDataUrl(file);
          if (thumb) {
            const imgOrientation = await probeImageOrientation(thumb);
            nextInspection = {
              pageCount: 1,
              widthMm: imgOrientation === "landscape" ? 297 : 210,
              heightMm: imgOrientation === "landscape" ? 210 : 297,
              paperCategory: "Image",
              detectedOrientation: imgOrientation,
              mixedOrientations: false,
              mixedSizes: false,
              recommendedScaleMode: "fit",
              overflowsA4PrintableArea: false,
              summaryText: `Image (${imgOrientation === "landscape" ? "Landscape" : "Portrait"}) — scaled cleanly to A4`,
            };
          }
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
      setInspection(nextInspection);
      setPageSelectionMode("all");
      setCustomRange(pages > 1 ? `1-${Math.min(pages, 3)}` : "1");
      setActivePreviewSourcePage(1);

      // Auto-select detected orientation + matching duplex edge + safe Fit default
      if (nextInspection) {
        const nextOrient = nextInspection.detectedOrientation;
        setOrientation(nextOrient);
        setScaleMode("fit");
        setDuplexEdge(recommendedDuplexEdge(nextOrient, sides));
      }
    } finally {
      setInspecting(false);
    }
  }

  function handleColorChange(nextMode: ColorMode) {
    setColorMode(nextMode);
    if (nextMode === "color") {
      setSides("single");
      setDuplexEdge("long");
    }
  }

  function handleOrientationChange(nextOrientation: OrientationMode) {
    setOrientation(nextOrientation);
    setDuplexEdge(recommendedDuplexEdge(nextOrientation, sides));
  }

  function handleSidesChange(nextSides: SidesMode) {
    setSides(nextSides);
    setDuplexEdge(recommendedDuplexEdge(orientation, nextSides));
  }

  function handleApplyPreset(
    preset: "everyday" | "presentation" | "handout" | "exact"
  ) {
    if (preset === "everyday") {
      setColorMode("bw");
      setSides("double");
      setPagesPerSheet(1);
      setMargins("default");
      setScaleMode("fit");
      setScalePercent(100);
      setDuplexEdge(recommendedDuplexEdge(orientation, "double"));
    } else if (preset === "exact") {
      setPagesPerSheet(1);
      setScaleMode("actual");
      setMargins("default");
      setScalePercent(100);
    } else if (preset === "presentation") {
      setOrientation("landscape");
      setPagesPerSheet(2);
      setScaleMode("fit");
      setMargins("minimum");
      setDuplexEdge(recommendedDuplexEdge("landscape", sides));
    } else if (preset === "handout") {
      setColorMode("bw");
      setSides("double");
      setPagesPerSheet(4);
      setScaleMode("fit");
      setMargins("minimum");
      setDuplexEdge(recommendedDuplexEdge(orientation, "double"));
    }
  }

  function handleApplyAdvisorRecommendation() {
    if (!inspection) return;
    const nextOrient = inspection.detectedOrientation;
    setOrientation(nextOrient);
    if (inspection.paperCategory !== "A4") {
      setScaleMode("fit");
    }
    setDuplexEdge(recommendedDuplexEdge(nextOrient, sides));
  }

  async function handleContinue() {
    if (!hasFile || !rangeCheck.ok) return;

    const draftCommon = {
      colorMode,
      sides: routing.effectiveSides,
      orientation,
      pagesPerSheet,
      margins,
      scaleMode,
      scalePercent: scaleMode === "custom" ? scalePercent : 100,
      duplexEdge: routing.effectiveSides === "double" ? duplexEdge : "long",
      collate,
      reverseOrder,
      detectedPaperSize: inspection?.summaryText ?? null,
      sheetCount: layoutSummary.physicalSheets,
      copies,
      pageRangeInput: effectiveRangeInput,
      selectedPageCount: rangeCheck.count,
      normalizedRange: rangeCheck.normalized,
      totalPrintPages: routing.totalPrintPages,
      requiresApproval: routing.requiresApproval,
      targetPrinter: routing.targetPrinter,
      queueIfOffline,
      thumbnailDataUrl,
    } as const;

    if (existingDraft && !selectedFile) {
      onContinue({
        ...existingDraft,
        ...draftCommon,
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
        ...draftCommon,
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
    <div className="min-h-[100dvh] flex flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* Branded ApplyWizz Snap Header */}
      <header className="sticky top-0 z-20 bg-[#0B1D33] border-b border-[#1A355A] text-white">
        <div
          className={`mx-auto w-full px-4 md:px-8 py-3 flex items-center justify-between gap-2 ${
            hasFile ? "max-w-5xl" : "max-w-7xl"
          }`}
        >
          <ApplyWizzLogo dark subtitle="SNAP" />

          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/history"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white transition-colors duration-150"
            >
              <History className="w-3.5 h-3.5 text-slate-300" />
              My Prints
            </Link>
            <span className="text-xs font-medium text-white/70 tabular-nums">
              1/2
            </span>
          </div>
        </div>
      </header>

      {/* Scrollable Body */}
      <main
        className={`flex-1 w-full mx-auto px-4 md:px-8 py-5 md:py-7 space-y-4 ${
          hasFile ? "max-w-5xl pb-24" : "max-w-7xl"
        }`}
      >
        {/* Immediate Printer Status (when configuring uploaded file) */}
        {hasFile &&
          (!systemStatus ? (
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
            <div className="rounded-xl bg-white border border-[#E2E8F0] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-medium text-[#0F172A]">
                <span className="w-2 h-2 rounded-full bg-emerald-600" />
                Printers ready on ITS-WIFI • A4 tray
              </div>
              {(hpQueueCount > 0 || epsonQueueCount > 0) && (
                <StatusBadge tone="primary">
                  <Clock className="w-3 h-3" />
                  {hpQueueCount + epsonQueueCount} in queue
                </StatusBadge>
              )}
            </div>
          ))}

        {/* Hidden File Input */}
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
          <HeroLandingStage
            systemStatus={systemStatus}
            agentOnline={agentOnline}
            hpOnline={hpOnline}
            epsonOnline={epsonOnline}
            hpQueueCount={hpQueueCount}
            epsonQueueCount={epsonQueueCount}
            colorMode={colorMode}
            onSelectColorMode={handleColorChange}
            targetPrinterOffline={targetPrinterOffline}
            queueIfOffline={queueIfOffline}
            onQueueIfOfflineChange={setQueueIfOffline}
            inspecting={inspecting}
            fileError={fileError}
            onOpenFilePicker={() => fileInputRef.current?.click()}
            onDropFile={(file) => void handleFileSelect(file)}
          />
        ) : (
          /* Chrome / Windows Ctrl+P Split Dialog Layout */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Pane: File Strip + Live A4 Paper Canvas */}
            <div className="min-w-0 lg:col-span-7 lg:sticky lg:top-16 space-y-3">
              <Card className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0">
                    {fileMime === "application/pdf" ? (
                      <FileText className="w-4 h-4" />
                    ) : (
                      <ImageIcon className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate text-[#0F172A]">
                      {fileName}
                    </div>
                    <div className="text-xs text-[#64748B] tabular-nums">
                      {sourcePageCount}{" "}
                      {sourcePageCount === 1 ? "page" : "pages"} •{" "}
                      {(fileSizeBytes / (1024 * 1024)).toFixed(2)} MB
                      {inspection ? ` • ${inspection.paperCategory}` : ""}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewOpen(true)}
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] text-xs font-medium text-[#0F172A] cursor-pointer transition-colors duration-150"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#2563EB]" />
                    Inspect
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-8 px-3 text-xs font-medium text-[#2563EB] cursor-pointer rounded-lg hover:bg-blue-50 transition-colors duration-150"
                  >
                    Change
                  </button>
                </div>
              </Card>

              {fileError && (
                <p className="text-xs font-semibold text-[#B91C1C] bg-[#FF5C5C]/15 border border-[#FF5C5C]/40 px-3 py-2 rounded-xl">
                  {fileError}
                </p>
              )}

              <PrintPreviewPane
                fileName={fileName}
                fileMime={fileMime}
                sourcePageCount={sourcePageCount}
                includedPages={
                  rangeCheck.ok && "pages" in rangeCheck ? rangeCheck.pages : []
                }
                pdfBuffer={pdfBuffer}
                fallbackThumbnail={thumbnailDataUrl}
                inspection={inspection}
                targetPrinter={routing.targetPrinter}
                colorMode={colorMode}
                orientation={orientation}
                sides={routing.effectiveSides}
                duplexEdge={duplexEdge}
                pagesPerSheet={pagesPerSheet}
                margins={margins}
                scaleMode={scaleMode}
                scalePercent={scalePercent}
                reverseOrder={reverseOrder}
                activePreviewSourcePage={activePreviewSourcePage}
                onActiveSourcePageChange={setActivePreviewSourcePage}
                onOpenFullPreview={() => setPreviewOpen(true)}
              />
            </div>

            {/* Right Pane: Windows Print Controls + Advanced Settings */}
            <div className="min-w-0 lg:col-span-5 space-y-3.5">
              <PrintSettingsPanel
                fileMime={fileMime}
                sourcePageCount={sourcePageCount}
                inspection={inspection}
                targetPrinter={routing.targetPrinter}
                colorMode={colorMode}
                onColorChange={handleColorChange}
                sides={sides}
                onSidesChange={handleSidesChange}
                duplexEdge={duplexEdge}
                onDuplexEdgeChange={setDuplexEdge}
                orientation={orientation}
                onOrientationChange={handleOrientationChange}
                copies={copies}
                onCopiesChange={setCopies}
                collate={collate}
                onCollateChange={setCollate}
                pageSelectionMode={pageSelectionMode}
                onPageSelectionModeChange={setPageSelectionMode}
                customRange={customRange}
                onCustomRangeChange={setCustomRange}
                rangeError={"error" in rangeCheck ? rangeCheck.error : undefined}
                rangeOk={rangeCheck.ok}
                activePreviewSourcePage={activePreviewSourcePage}
                maxCopies={MAX_COPIES}
                hpOnline={hpOnline}
                epsonOnline={epsonOnline}
                agentOnline={agentOnline}
                hasSystemStatus={Boolean(systemStatus)}
                sidesLockedToSingle={sidesLockedToSingle}
                advancedOpen={advancedOpen}
                onToggleAdvanced={() => setAdvancedOpen((prev) => !prev)}
                pagesPerSheet={pagesPerSheet}
                onPagesPerSheetChange={setPagesPerSheet}
                margins={margins}
                onMarginsChange={setMargins}
                scaleMode={scaleMode}
                onScaleModeChange={setScaleMode}
                scalePercent={scalePercent}
                onScalePercentChange={setScalePercent}
                reverseOrder={reverseOrder}
                onReverseOrderChange={setReverseOrder}
                onApplyPreset={handleApplyPreset}
                onApplyAdvisorRecommendation={handleApplyAdvisorRecommendation}
                physicalSheets={layoutSummary.physicalSheets}
                paperSavedSheets={layoutSummary.paperSavedSheets}
              />

              {/* > 10 Pages Admin Approval Notice */}
              {rangeCheck.ok && routing.requiresApproval && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <strong className="font-semibold">Admin approval required:</strong>{" "}
                    Total output is{" "}
                    <strong className="tabular-nums">{routing.totalPrintPages} pages</strong> (&gt;{" "}
                    {threshold} pages). It prints once approved.
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Sticky Thumb-Friendly CTA (Shown once a file is loaded) */}
      {hasFile && (
        <footer className="sticky bottom-0 z-20 bg-white/95 backdrop-blur border-t border-[#E2E8F0]">
          <div className="max-w-5xl mx-auto px-4 md:px-8 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]">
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
                  : rangeCheck.ok
                    ? `Continue (${layoutSummary.physicalSheets} A4 ${layoutSummary.physicalSheets === 1 ? "sheet" : "sheets"}) →`
                    : "Continue →"}
            </Button>
          </div>
        </footer>
      )}

      {previewOpen && (
        <DocumentPreviewModal
          onClose={() => setPreviewOpen(false)}
          fileName={fileName}
          fileMime={fileMime}
          totalPages={sourcePageCount}
          colorMode={colorMode}
          orientation={orientation}
          sides={routing.effectiveSides}
          copies={copies}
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
