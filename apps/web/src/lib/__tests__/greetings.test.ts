import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getDaySlot, getTimeBasedPrintMessage } from "../greetings.ts";

describe("time-based joyful print greetings", () => {
  it("maps hours into the right office slots", () => {
    assert.equal(getDaySlot(9), "morning");
    assert.equal(getDaySlot(13), "lunch");
    assert.equal(getDaySlot(15), "afternoon");
    assert.equal(getDaySlot(18), "evening");
    assert.equal(getDaySlot(23), "night");
  });

  it("picks IST lunch greeting at 13:00 IST (07:30 UTC)", () => {
    const lunchUtc = new Date("2026-12-17T07:30:00Z"); // 13:00 IST
    const g = getTimeBasedPrintMessage("alex@applywizz.ai", "HP LaserJet M208dw", lunchUtc, 0);
    assert.equal(g.slot, "lunch");
    assert.match(g.subject, /Lunch|lunch/i);
    assert.match(g.headline, /Alex/);
  });

  it("picks IST morning and evening greetings accurately", () => {
    const morningUtc = new Date("2026-12-17T04:00:00Z"); // 09:30 IST
    const eveningUtc = new Date("2026-12-17T13:10:00Z"); // 18:40 IST
    assert.equal(
      getTimeBasedPrintMessage("Priya Nair", "Epson EcoTank L8050", morningUtc).slot,
      "morning"
    );
    assert.equal(
      getTimeBasedPrintMessage("Priya Nair", "HP LaserJet M208dw", eveningUtc).slot,
      "evening"
    );
  });
});
