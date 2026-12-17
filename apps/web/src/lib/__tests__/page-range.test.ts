import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parsePageRange, resolvePrintRouting } from "../page-range.ts";

describe("parsePageRange", () => {
  it("parses 'all' and empty string into full range", () => {
    const res = parsePageRange("all", 5);
    assert.equal(res.ok, true);
    assert.equal(res.normalized, "all");
    assert.deepEqual(res.pages, [1, 2, 3, 4, 5]);
    assert.equal(res.count, 5);
  });

  it("parses single pages, ranges, deduplicates and sorts", () => {
    const res = parsePageRange("5, 1-3, 2", 8);
    assert.equal(res.ok, true);
    assert.equal(res.normalized, "1-3,5");
    assert.deepEqual(res.pages, [1, 2, 3, 5]);
    assert.equal(res.count, 4);
  });

  it("rejects out-of-bounds or reversed ranges", () => {
    assert.equal(parsePageRange("1-6", 5).ok, false);
    assert.equal(parsePageRange("4-2", 5).ok, false);
    assert.equal(parsePageRange("0", 5).ok, false);
    assert.equal(parsePageRange("abc", 5).ok, false);
  });
});

describe("resolvePrintRouting", () => {
  it("forces single-sided and routes to Epson L8050 for color jobs", () => {
    const res = resolvePrintRouting({
      colorMode: "color",
      requestedSides: "double",
      selectedPageCount: 4,
      copies: 1,
      approvalThreshold: 10,
      hpOnline: true,
      epsonOnline: true,
      bwFallbackToEpson: false,
    });
    assert.equal(res.targetPrinter, "epson_l8050");
    assert.equal(res.effectiveSides, "single");
    assert.equal(res.requiresApproval, false);
  });

  it("routes B&W to HP M208dw and preserves double-sided", () => {
    const res = resolvePrintRouting({
      colorMode: "bw",
      requestedSides: "double",
      selectedPageCount: 4,
      copies: 2,
      approvalThreshold: 10,
      hpOnline: true,
      epsonOnline: true,
      bwFallbackToEpson: false,
    });
    assert.equal(res.targetPrinter, "hp_m208dw");
    assert.equal(res.effectiveSides, "double");
    assert.equal(res.totalPrintPages, 8);
    assert.equal(res.requiresApproval, false);
  });

  it("flags requiresApproval when totalPrintPages exceeds 10", () => {
    const res = resolvePrintRouting({
      colorMode: "bw",
      requestedSides: "double",
      selectedPageCount: 6,
      copies: 2,
      approvalThreshold: 10,
      hpOnline: true,
      epsonOnline: true,
      bwFallbackToEpson: false,
    });
    assert.equal(res.totalPrintPages, 12);
    assert.equal(res.requiresApproval, true);
  });

  it("falls back to single-sided Epson for B&W when HP offline and fallback enabled", () => {
    const res = resolvePrintRouting({
      colorMode: "bw",
      requestedSides: "double",
      selectedPageCount: 3,
      copies: 1,
      approvalThreshold: 10,
      hpOnline: false,
      epsonOnline: true,
      bwFallbackToEpson: true,
    });
    assert.equal(res.targetPrinter, "epson_l8050");
    assert.equal(res.effectiveSides, "single");
    assert.equal(res.usedFallback, true);
  });
});
