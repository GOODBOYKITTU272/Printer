import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parsePageRange, resolvePrintRouting } from "../page-range.ts";
import { calculatePhysicalSheets } from "../print-cost.ts";
import {
  buildSheetSideGroups,
  classifyPaperSize,
  computeLayoutSummary,
  inspectPdfPages,
  recommendedDuplexEdge,
} from "../print-layout.ts";
import { normalizeCapabilitiesForJob } from "../printer-capabilities.ts";

describe("parsePageRange odd/even support", () => {
  it("parses odd and even ranges accurately", () => {
    const odd = parsePageRange("odd", 7);
    assert.equal(odd.ok, true);
    assert.equal(odd.normalized, "odd");
    assert.deepEqual(odd.pages, [1, 3, 5, 7]);

    const even = parsePageRange("even", 7);
    assert.equal(even.ok, true);
    assert.equal(even.normalized, "even");
    assert.deepEqual(even.pages, [2, 4, 6]);
  });

  it("rejects even on 1-page documents", () => {
    const res = parsePageRange("even", 1);
    assert.equal(res.ok, false);
  });
});

describe("inspectPdfPages paper & orientation detection", () => {
  it("detects A4 portrait vs US Letter landscape vs oversized scanner PDFs", () => {
    const a4 = inspectPdfPages([{ widthPt: 595.28, heightPt: 841.89 }]);
    assert.equal(a4.paperCategory, "A4");
    assert.equal(a4.detectedOrientation, "portrait");
    assert.equal(a4.overflowsA4PrintableArea, false);

    const letterRot = inspectPdfPages([
      { widthPt: 612, heightPt: 792, rotationDeg: 90 },
    ]);
    assert.equal(letterRot.paperCategory, "Letter");
    assert.equal(letterRot.detectedOrientation, "landscape");
    assert.equal(letterRot.overflowsA4PrintableArea, true);
    assert.equal(letterRot.recommendedScaleMode, "fit");

    const oversizeScan = inspectPdfPages([
      { widthPt: 1080, heightPt: 1440 },
    ]);
    assert.equal(oversizeScan.paperCategory, "Custom");
    assert.equal(oversizeScan.overflowsA4PrintableArea, true);
    assert.equal(oversizeScan.recommendedScaleMode, "fit");
  });

  it("flags mixed orientations and 16:9 wide slides", () => {
    assert.equal(classifyPaperSize(338.7, 190.5), "Wide");
    const mixed = inspectPdfPages([
      { widthPt: 595, heightPt: 842 },
      { widthPt: 842, heightPt: 595 },
    ]);
    assert.equal(mixed.mixedOrientations, true);
  });
});

describe("N-up sheet math & approval non-bypass invariant", () => {
  it("computes 12 pages across 1/2/4-up single vs double-sided", () => {
    assert.equal(
      calculatePhysicalSheets({
        selectedPageCount: 12,
        copies: 1,
        sides: "double",
        pagesPerSheet: 1,
      }),
      6
    );
    assert.equal(
      calculatePhysicalSheets({
        selectedPageCount: 12,
        copies: 1,
        sides: "double",
        pagesPerSheet: 2,
      }),
      3
    );
    assert.equal(
      calculatePhysicalSheets({
        selectedPageCount: 12,
        copies: 1,
        sides: "double",
        pagesPerSheet: 4,
      }),
      2
    );
  });

  it("never lets N-up bypass > 10 page approval", () => {
    const routing = resolvePrintRouting({
      colorMode: "bw",
      requestedSides: "double",
      selectedPageCount: 12,
      copies: 1,
      approvalThreshold: 10,
      hpOnline: true,
      epsonOnline: true,
      bwFallbackToEpson: false,
      bypassApproval: false,
    });
    assert.equal(routing.requiresApproval, true);

    const summary = computeLayoutSummary({
      selectedPageCount: 12,
      copies: 1,
      sides: "double",
      pagesPerSheet: 4,
    });
    assert.equal(summary.totalOutputPages, 12);
    assert.equal(summary.physicalSheets, 2);
    assert.equal(summary.paperSavedSheets, 10);
  });

  it("groups N-up pages in reverse order when requested", () => {
    const groups = buildSheetSideGroups({
      pages: [1, 2, 3, 4, 5],
      pagesPerSheet: 2,
      reverseOrder: true,
    });
    assert.deepEqual(groups, [
      { sheetIndex: 1, sourcePages: [5, 4] },
      { sheetIndex: 2, sourcePages: [3, 2] },
      { sheetIndex: 3, sourcePages: [1] },
    ]);
  });

  it("enforces Epson simplex & recommends short-edge duplex for Landscape", () => {
    assert.equal(recommendedDuplexEdge("landscape", "double"), "short");
    assert.equal(recommendedDuplexEdge("portrait", "double"), "long");

    const normalized = normalizeCapabilitiesForJob({
      targetPrinter: "epson_l8050",
      colorMode: "color",
      sides: "double",
      duplexEdge: "short",
    });
    assert.equal(normalized.sides, "single");
    assert.equal(normalized.duplexEdge, "long");
  });
});
