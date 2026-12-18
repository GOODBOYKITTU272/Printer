import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getAppUrl, getPublicPortalUrl } from "../env.ts";
import { formatCount, formatRemainingMinutes } from "../format.ts";
import { renderEmailLayout, renderDetailTable } from "../email-layout.ts";

describe("Canonical app URL resolution", () => {
  it("prefers configured NEXT_PUBLIC_APP_URL for email links while preserving request origin for internal URLs", () => {
    const prev = process.env.NEXT_PUBLIC_APP_URL;
    try {
      process.env.NEXT_PUBLIC_APP_URL = "https://snap.applywizz.ai/";
      const req = new Request("https://printer-six-iota.vercel.app/api/agent/jobs/1/complete", {
        headers: {
          host: "printer-six-iota.vercel.app",
          "x-forwarded-host": "printer-six-iota.vercel.app",
          "x-forwarded-proto": "https",
        },
      });
      assert.equal(getPublicPortalUrl(req), "https://snap.applywizz.ai");
      assert.equal(getAppUrl(req), "https://printer-six-iota.vercel.app");
    } finally {
      if (prev === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
      else process.env.NEXT_PUBLIC_APP_URL = prev;
    }
  });
});

describe("Quantity pluralization helpers", () => {
  it("formats singular and plural counts cleanly", () => {
    assert.equal(formatCount(1, "page"), "1 page");
    assert.equal(formatCount(2, "page"), "2 pages");
    assert.equal(formatCount(1, "A4 sheet"), "1 A4 sheet");
    assert.equal(formatCount(6, "A4 sheet"), "6 A4 sheets");
    assert.equal(formatRemainingMinutes(new Date(Date.now() + 9 * 60_000).toISOString()), "9 min");
  });
});

describe("Failure email dark-mode & high-contrast layout", () => {
  it("renders #0B1220 navy header, high-contrast #DC2626 badge, highlighted Reason row, and snap URL", () => {
    const html = renderEmailLayout({
      badgeLabel: "NEEDS ATTENTION",
      badgeBg: "#DC2626",
      badgeColor: "#FFFFFF",
      headline: "Your print job did not complete",
      introHtml: "The office printer could not finish your job. Retry from My Prints within 15 minutes.",
      detailsHtml: renderDetailTable(
        [
          ["Document", "applywizz_snap_poster.png"],
          ["Printer", "Epson EcoTank L8050"],
          ["Reason", "EPSONF02C57 timed out waiting for printout (check paper/power)."],
        ],
        { highlightLastRowAsError: true }
      ),
      ctaLabel: "Retry from My Prints →",
      ctaHref: "https://snap.applywizz.ai/history",
      footerNote: "File kept for 15 minutes for quick retry, then auto-deleted for your privacy.",
    });

    assert.ok(html.includes("#0B1220"), "Email header must match deep navy #0B1220");
    assert.ok(html.includes("#DC2626"), "NEEDS ATTENTION badge must use solid high-contrast #DC2626");
    assert.ok(html.includes("#FEF2F2"), "Reason row must be tinted soft red");
    assert.ok(html.includes("https://snap.applywizz.ai/history"));
    assert.equal(html.includes("printer-six-iota.vercel.app"), false);
  });
});
