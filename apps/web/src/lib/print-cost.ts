import type { ColorMode, PagesPerSheet, SidesMode } from "@/types/print";

export interface CostRates {
  bwCostPaise: number;
  colorCostPaise: number;
  paperSheetPaise: number;
}

export const DEFAULT_COST_RATES: CostRates = {
  bwCostPaise: 75,
  colorCostPaise: 350,
  paperSheetPaise: 40,
};

/**
 * Physical sheets consumed for a job.
 * Accounts for N-up pages per sheet side (1, 2, or 4) and single/double-sided printing.
 * Each copy starts on a fresh physical sheet (e.g. 5 duplex pages x 2 copies = 6 sheets).
 */
export function calculatePhysicalSheets(params: {
  selectedPageCount: number;
  copies: number;
  sides: SidesMode;
  pagesPerSheet?: PagesPerSheet;
}): number {
  const safeSelected = Math.max(1, params.selectedPageCount);
  const safeCopies = Math.max(1, params.copies);
  const safeNup =
    params.pagesPerSheet === 2 || params.pagesPerSheet === 4
      ? params.pagesPerSheet
      : 1;
  const sheetSidesPerCopy = Math.ceil(safeSelected / safeNup);
  const sheetsPerCopy =
    params.sides === "double"
      ? Math.ceil(sheetSidesPerCopy / 2)
      : sheetSidesPerCopy;
  return sheetsPerCopy * safeCopies;
}

/**
 * Estimated job expenditure in integer paise (printing impression cost + physical sheet cost).
 */
export function calculateEstimatedCostPaise(params: {
  totalPrintPages: number;
  sheetCount: number;
  colorMode: ColorMode;
  rates?: CostRates;
}): number {
  const rates = params.rates ?? DEFAULT_COST_RATES;
  const impressionRate =
    params.colorMode === "color" ? rates.colorCostPaise : rates.bwCostPaise;
  return (
    Math.max(0, params.totalPrintPages) * impressionRate +
    Math.max(0, params.sheetCount) * rates.paperSheetPaise
  );
}

export function formatRupeesFromPaise(paise: number): string {
  const rupees = paise / 100;
  return `₹${rupees.toLocaleString("en-IN", {
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}
