import type { ColorMode, PrinterId, SidesMode } from "@/types/print";

export interface PageRangeResult {
  ok: boolean;
  normalized: string;
  pages: number[];
  count: number;
  error?: string;
}

/**
 * Parse and validate a user-entered page range (e.g., "all" or "1-3, 5")
 * against the PDF's actual total page count.
 */
export function parsePageRange(
  rawInput: string,
  totalPages: number
): PageRangeResult {
  if (!Number.isInteger(totalPages) || totalPages < 1) {
    return {
      ok: false,
      normalized: "",
      pages: [],
      count: 0,
      error: "Invalid source page count.",
    };
  }

  const trimmed = rawInput.trim().toLowerCase();
  if (!trimmed || trimmed === "all") {
    const allPages = Array.from({ length: totalPages }, (_, i) => i + 1);
    return {
      ok: true,
      normalized: "all",
      pages: allPages,
      count: totalPages,
    };
  }

  if (trimmed === "odd") {
    const oddPages = Array.from(
      { length: totalPages },
      (_, i) => i + 1
    ).filter((p) => p % 2 === 1);
    return {
      ok: true,
      normalized: "odd",
      pages: oddPages,
      count: oddPages.length,
    };
  }

  if (trimmed === "even") {
    const evenPages = Array.from(
      { length: totalPages },
      (_, i) => i + 1
    ).filter((p) => p % 2 === 0);
    if (evenPages.length === 0) {
      return {
        ok: false,
        normalized: "",
        pages: [],
        count: 0,
        error: `This ${totalPages}-page document has no even pages.`,
      };
    }
    return {
      ok: true,
      normalized: "even",
      pages: evenPages,
      count: evenPages.length,
    };
  }

  const tokens = trimmed
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    return {
      ok: false,
      normalized: "",
      pages: [],
      count: 0,
      error: "Enter pages like 1-3, 5 or choose All.",
    };
  }

  const selectedSet = new Set<number>();

  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      const page = Number(token);
      if (page < 1 || page > totalPages) {
        return {
          ok: false,
          normalized: "",
          pages: [],
          count: 0,
          error: `Page ${page} is outside this ${totalPages}-page document.`,
        };
      }
      selectedSet.add(page);
      continue;
    }

    const rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
    if (!rangeMatch) {
      return {
        ok: false,
        normalized: "",
        pages: [],
        count: 0,
        error: `Invalid page range "${token}". Use format like 1-3, 5.`,
      };
    }

    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);

    if (start < 1 || end > totalPages || start > end) {
      return {
        ok: false,
        normalized: "",
        pages: [],
        count: 0,
        error: `Range ${start}-${end} is invalid for a ${totalPages}-page document.`,
      };
    }

    for (let p = start; p <= end; p++) {
      selectedSet.add(p);
    }
  }

  const sorted = Array.from(selectedSet).sort((a, b) => a - b);
  return {
    ok: true,
    normalized: compressPagesToRange(sorted),
    pages: sorted,
    count: sorted.length,
  };
}

function compressPagesToRange(sortedPages: number[]): string {
  if (sortedPages.length === 0) return "";
  const groups: string[] = [];
  let start = sortedPages[0];
  let prev = sortedPages[0];

  for (let i = 1; i < sortedPages.length; i++) {
    const curr = sortedPages[i];
    if (curr === prev + 1) {
      prev = curr;
      continue;
    }
    groups.push(start === prev ? `${start}` : `${start}-${prev}`);
    start = curr;
    prev = curr;
  }
  groups.push(start === prev ? `${start}` : `${start}-${prev}`);
  return groups.join(",");
}

export interface RoutingResolutionInput {
  colorMode: ColorMode;
  requestedSides: SidesMode;
  selectedPageCount: number;
  copies: number;
  approvalThreshold: number;
  hpOnline: boolean;
  epsonOnline: boolean;
  bwFallbackToEpson: boolean;
  bypassApproval?: boolean;
}

export interface RoutingResolution {
  targetPrinter: PrinterId;
  effectiveSides: SidesMode;
  totalPrintPages: number;
  requiresApproval: boolean;
  usedFallback: boolean;
}

/**
 * Hardware-safe routing and approval resolution:
 * - Color always routes to Epson L8050 and forces single-sided (no auto-duplexer).
 * - B&W routes to HP M208dw (auto-duplex supported), or Epson single-sided only if HP is offline and fallback is enabled.
 * - Any job with totalPrintPages > approvalThreshold requires Admin approval.
 */
export function resolvePrintRouting(
  input: RoutingResolutionInput
): RoutingResolution {
  const totalPrintPages = input.selectedPageCount * input.copies;
  const requiresApproval = input.bypassApproval
    ? false
    : totalPrintPages > input.approvalThreshold;

  if (input.colorMode === "color") {
    return {
      targetPrinter: "epson_l8050",
      effectiveSides: "single",
      totalPrintPages,
      requiresApproval,
      usedFallback: false,
    };
  }

  if (!input.hpOnline && input.bwFallbackToEpson && input.epsonOnline) {
    return {
      targetPrinter: "epson_l8050",
      effectiveSides: "single",
      totalPrintPages,
      requiresApproval,
      usedFallback: true,
    };
  }

  return {
    targetPrinter: "hp_m208dw",
    effectiveSides: input.requestedSides,
    totalPrintPages,
    requiresApproval,
    usedFallback: false,
  };
}
