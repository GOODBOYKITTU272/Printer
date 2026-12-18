import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getAppUrl, getPublicPortalUrl } from "../env.ts";
import { explainPrinterStatus, formatCount, formatRemainingMinutes } from "../format.ts";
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
    assert.ok(html.includes("#34D399"), "Email header must match emerald #34D399 brand accent");
    assert.equal(html.includes("#29FE29"), false, "Neon #29FE29 must not remain in email header");
    assert.ok(html.includes("#DC2626"), "NEEDS ATTENTION badge must use solid high-contrast #DC2626");
    assert.ok(html.includes("#FEF2F2"), "Reason row must be tinted soft red");
    assert.ok(html.includes("https://snap.applywizz.ai/history"));
    assert.equal(html.includes("printer-six-iota.vercel.app"), false);
  });

  it("supports secondary Yes/No action CTA for shift operator email alerts", () => {
    const html = renderEmailLayout({
      badgeLabel: "PRINTER ALERT",
      badgeBg: "#DC2626",
      badgeColor: "#FFFFFF",
      headline: "Epson EcoTank L8050 needs attention",
      introHtml: "Please check power and tell us what you see.",
      ctaLabel: "Yes, It Was OFF — Turned ON →",
      ctaHref: "https://snap.applywizz.ai/operator?checkPrinter=epson_l8050&response=off_turned_on",
      secondaryCtaLabel: "No, It IS ON Physically →",
      secondaryCtaHref: "https://snap.applywizz.ai/operator?checkPrinter=epson_l8050&response=physically_on",
      footerNote: "ApplyWizz Snap",
    });
    assert.ok(html.includes("response=off_turned_on"));
    assert.ok(html.includes("response=physically_on"));
  });
});

describe("Plain-English printer diagnosis helper", () => {
  it("translates technical LAN, WorkOffline, PaperOut, and PC offline states into clear English", () => {
    const pcOff = explainPrinterStatus("Epson EcoTank L8050", { online: false }, false);
    assert.match(pcOff.summary, /Office Print PC is switched off/i);

    const lanDown = explainPrinterStatus(
      "Epson EcoTank L8050",
      { online: false, detail: "Unreachable on ITS LAN (172.16.1.131)" },
      true
    );
    assert.match(lanDown.summary, /turned off, unplugged, or disconnected from office Wi-Fi/i);

    const workOffline = explainPrinterStatus(
      "HP LaserJet M208dw",
      { online: false, detail: "Windows printer marked Work Offline" },
      true
    );
    assert.match(workOffline.summary, /Use Printer Offline/i);

    const lowToner = explainPrinterStatus(
      "HP LaserJet M208dw",
      { online: true, tonerLow: true, detail: "Ready (Toner/Ink Low)" },
      true
    );
    assert.match(lowToner.summary, /toner\/ink running low/i);
  });
});
