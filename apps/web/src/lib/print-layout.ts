import type {
  DetectedPaperCategory,
  DuplexEdge,
  MarginsMode,
  OrientationMode,
  PagesPerSheet,
  PdfInspectionSummary,
  ScaleMode,
  SidesMode,
} from "../types/print.ts";
import { calculatePhysicalSheets } from "./print-cost.ts";

export const A4_WIDTH_MM = 210;
export const A4_HEIGHT_MM = 297;
export const A4_PRINTABLE_MARGIN_MM = 4.5;
export const PT_PER_MM = 72 / 25.4;

export interface PageDimensionInput {
  widthPt: number;
  heightPt: number;
  rotationDeg?: number;
}

export interface LayoutSummary {
  selectedPageCount: number;
  copies: number;
  pagesPerSheet: PagesPerSheet;
  sides: SidesMode;
  sheetSidesPerCopy: number;
  physicalSheets: number;
  baselineSingleSheets: number;
  paperSavedSheets: number;
  totalOutputPages: number;
  effectiveScalePercent: number;
}

export function ptToMm(pt: number): number {
  return Math.round((pt / PT_PER_MM) * 10) / 10;
}

/**
 * Classify a PDF page's physical dimensions into common Windows/office paper sizes.
 */
export function classifyPaperSize(
  widthMm: number,
  heightMm: number
): DetectedPaperCategory {
  const shortMm = Math.min(widthMm, heightMm);
  const longMm = Math.max(widthMm, heightMm);
  const near = (a: number, b: number, tol = 5) => Math.abs(a - b) <= tol;

  if (near(shortMm, 210) && near(longMm, 297)) return "A4";
  if (near(shortMm, 215.9) && near(longMm, 279.4)) return "Letter";
  if (near(shortMm, 215.9) && near(longMm, 355.6)) return "Legal";
  const aspect = longMm / Math.max(1, shortMm);
  if (aspect >= 1.68 && aspect <= 1.85) return "Wide";
  return "Custom";
}

/**
 * Inspect PDF pages using MediaBox/CropBox dimensions + /Rotate metadata so the
 * Windows Ctrl+P dialog can pre-select orientation and warn if 100% scale overflows A4.
 */
export function inspectPdfPages(
  pages: PageDimensionInput[]
): PdfInspectionSummary {
  if (pages.length === 0) {
    return {
      pageCount: 0,
      widthMm: A4_WIDTH_MM,
      heightMm: A4_HEIGHT_MM,
      paperCategory: "A4",
      detectedOrientation: "portrait",
      mixedOrientations: false,
      mixedSizes: false,
      recommendedScaleMode: "fit",
      overflowsA4PrintableArea: false,
      summaryText: "A4 Portrait",
    };
  }

  let landscapeCount = 0;
  let portraitCount = 0;
  const categories = new Set<DetectedPaperCategory>();

  const normalizedPages = pages.map((page) => {
    const rot = (((page.rotationDeg ?? 0) % 360) + 360) % 360;
    const swapped = rot === 90 || rot === 270;
    const rawW = swapped ? page.heightPt : page.widthPt;
    const rawH = swapped ? page.widthPt : page.heightPt;
    const widthMm = ptToMm(Math.max(1, rawW));
    const heightMm = ptToMm(Math.max(1, rawH));
    const orient: OrientationMode =
      widthMm > heightMm + 3 ? "landscape" : "portrait";
    if (orient === "landscape") landscapeCount += 1;
    else portraitCount += 1;
    const cat = classifyPaperSize(widthMm, heightMm);
    categories.add(cat);
    return { widthMm, heightMm, orient, cat };
  });

  const first = normalizedPages[0];
  const mixedOrientations = landscapeCount > 0 && portraitCount > 0;
  const mixedSizes = categories.size > 1;
  const detectedOrientation: OrientationMode =
    landscapeCount > portraitCount ? "landscape" : "portrait";

  const targetW =
    detectedOrientation === "landscape" ? A4_HEIGHT_MM : A4_WIDTH_MM;
  const targetH =
    detectedOrientation === "landscape" ? A4_WIDTH_MM : A4_HEIGHT_MM;

  // Standard A4 PDFs (210 x 297 mm ±2 mm) include built-in margins inside their MediaBox;
  // only warn about 100% Actual Size clipping when pages physically exceed A4 paper dimensions
  // (e.g., US Letter 216 mm wide, Legal 356 mm tall, or 381 x 508 mm mobile scanner PDFs).
  const overflowsA4PrintableArea = normalizedPages.some(
    (p) => p.widthMm > targetW + 2 || p.heightMm > targetH + 2
  );

  // Safe universal default is Fit to Printable Area; flag oversized docs clearly in advisor.
  const recommendedScaleMode: ScaleMode =
    first.cat === "A4" && !mixedSizes && !overflowsA4PrintableArea
      ? "actual"
      : "fit";

  const orientLabel =
    detectedOrientation === "landscape" ? "Landscape" : "Portrait";
  const catLabel =
    first.cat === "Wide" ? "Widescreen (16:9)" : `${first.cat}`;
  const mixSuffix = mixedOrientations
    ? " • Mixed orientations"
    : mixedSizes
      ? " • Mixed page sizes"
      : "";

  return {
    pageCount: pages.length,
    widthMm: first.widthMm,
    heightMm: first.heightMm,
    paperCategory: first.cat,
    detectedOrientation,
    mixedOrientations,
    mixedSizes,
    recommendedScaleMode,
    overflowsA4PrintableArea,
    summaryText: `${catLabel} ${orientLabel} (${Math.round(first.widthMm)} × ${Math.round(first.heightMm)} mm)${mixSuffix}`,
  };
}

/**
 * Pure calculation for output sheet sides, physical paper sheets, and paper savings.
 * Note: totalOutputPages remains selectedPageCount * copies so >10 page approval cannot be bypassed with N-up.
 */
export function computeLayoutSummary(input: {
  selectedPageCount: number;
  copies: number;
  sides: SidesMode;
  pagesPerSheet: PagesPerSheet;
  scaleMode?: ScaleMode;
  scalePercent?: number;
}): LayoutSummary {
  const safeSelected = Math.max(1, input.selectedPageCount);
  const safeCopies = Math.max(1, input.copies);
  const safeNup: PagesPerSheet =
    input.pagesPerSheet === 2 || input.pagesPerSheet === 4
      ? input.pagesPerSheet
      : 1;

  const sheetSidesPerCopy = Math.ceil(safeSelected / safeNup);
  const physicalSheets = calculatePhysicalSheets({
    selectedPageCount: safeSelected,
    copies: safeCopies,
    sides: input.sides,
    pagesPerSheet: safeNup,
  });
  const totalOutputPages = safeSelected * safeCopies;
  const baselineSingleSheets = totalOutputPages;
  const paperSavedSheets = Math.max(0, baselineSingleSheets - physicalSheets);

  const effectiveScalePercent =
    input.scaleMode === "custom"
      ? Math.min(200, Math.max(50, Math.round(input.scalePercent ?? 100)))
      : 100;

  return {
    selectedPageCount: safeSelected,
    copies: safeCopies,
    pagesPerSheet: safeNup,
    sides: input.sides,
    sheetSidesPerCopy,
    physicalSheets,
    baselineSingleSheets,
    paperSavedSheets,
    totalOutputPages,
    effectiveScalePercent,
  };
}

export interface SheetSideGroup {
  sheetIndex: number;
  sourcePages: number[];
}

/**
 * Group selected source page numbers into N-up output sheet sides (1, 2, or 4 per side),
 * applying Reverse Order before grouping just like the Windows agent preprocessor.
 */
export function buildSheetSideGroups(params: {
  pages: number[];
  pagesPerSheet: PagesPerSheet;
  reverseOrder: boolean;
}): SheetSideGroup[] {
  const ordered = params.reverseOrder
    ? [...params.pages].reverse()
    : [...params.pages];
  const nup =
    params.pagesPerSheet === 2 || params.pagesPerSheet === 4
      ? params.pagesPerSheet
      : 1;
  const groups: SheetSideGroup[] = [];
  for (let i = 0; i < ordered.length; i += nup) {
    groups.push({
      sheetIndex: groups.length + 1,
      sourcePages: ordered.slice(i, i + nup),
    });
  }
  return groups;
}

export function marginMmForMode(margins: MarginsMode): number {
  if (margins === "none") return 0;
  if (margins === "minimum") return 4.5;
  return 10;
}

export function recommendedDuplexEdge(
  orientation: OrientationMode,
  sides: SidesMode
): DuplexEdge {
  if (sides !== "double") return "long";
  return orientation === "landscape" ? "short" : "long";
}
