/**
 * Format integer quantity with exact singular/plural label.
 */
export function formatCount(
  count: number,
  singular: string,
  plural = `${singular}s`
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/**
 * Format ETA seconds concisely for live queue badges.
 */
export function formatEta(seconds: number): string {
  const safe = Math.max(1, Math.round(seconds));
  if (safe < 60) return `~${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return secs > 0 ? `~${mins}m ${secs}s` : `~${mins}m`;
}

/**
 * Return remaining whole minutes until expiry ISO timestamp, or null once expired.
 */
export function formatRemainingMinutes(
  expiresAtIso: string | null | undefined,
  nowMs = Date.now()
): string | null {
  if (!expiresAtIso) return null;
  const diffMs = new Date(expiresAtIso).getTime() - nowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) return null;
  const mins = Math.max(1, Math.ceil(diffMs / 60_000));
  return `${mins} min`;
}

export interface PlainPrinterDiagnosis {
  summary: string;
  actionHint: string;
  technicalReason: string;
}

/**
 * Translate raw hardware/Windows status into plain English for employees,
 * shift operators (Ranjith/Raju), and Manisha.
 */
export function explainPrinterStatus(
  printerLabel: string,
  health: {
    online?: boolean;
    status?: string;
    detail?: string | null;
    paperOut?: boolean;
    jammed?: boolean;
    tonerLow?: boolean;
  } | null | undefined,
  agentOnline: boolean
): PlainPrinterDiagnosis {
  const raw = (health?.detail || health?.status || "").trim();

  if (!agentOnline) {
    return {
      summary: "Office Print PC is switched off or asleep.",
      actionHint:
        "Turn on or wake the office desktop PC (DESKTOP-3MHL200) next to the printers so jobs can print.",
      technicalReason: raw || "Print agent heartbeat timed out",
    };
  }

  if (health?.online) {
    if (health.tonerLow) {
      return {
        summary: "Ready (toner/ink running low — keep spare refill handy).",
        actionHint: "Printer is working normally; prepare a replacement cartridge/ink.",
        technicalReason: raw || "Ready (Toner/Ink Low)",
      };
    }
    return {
      summary: "Online and ready to print.",
      actionHint: "No action needed.",
      technicalReason: raw || "Ready",
    };
  }

  if (health?.paperOut || /paper\s*out|tray empty/i.test(raw)) {
    return {
      summary: `${printerLabel} has no A4 paper in the tray.`,
      actionHint: "Load fresh A4 sheets into the paper tray and push the tray shut.",
      technicalReason: raw || "Paper out",
    };
  }

  if (health?.jammed || /\bjam/i.test(raw)) {
    return {
      summary: `${printerLabel} has a paper jam inside.`,
      actionHint: "Open the printer door gently, remove stuck paper cleanly, and close the door.",
      technicalReason: raw || "Paper jam",
    };
  }

  if (/door|cover/i.test(raw)) {
    return {
      summary: `${printerLabel} cover or lid is open.`,
      actionHint: "Close the top/front printer cover firmly until it clicks shut.",
      technicalReason: raw || "Cover open",
    };
  }

  if (/work offline/i.test(raw)) {
    return {
      summary:
        "Printer is ON, but Windows paused it ('Use Printer Offline' checked).",
      actionHint:
        "On the Office PC: open Control Panel -> Devices and Printers -> right-click printer -> untick 'Use Printer Offline'.",
      technicalReason: raw,
    };
  }

  if (/unreachable|lan|timed out|stalled|switched off/i.test(raw)) {
    return {
      summary: `${printerLabel} appears turned off, unplugged, or disconnected from office Wi-Fi.`,
      actionHint:
        "Check that the power LED is steady ON and its Wi-Fi light is connected to the ITS network (not blinking).",
      technicalReason: raw || "Printer unreachable on LAN",
    };
  }

  if (/not installed|missing/i.test(raw)) {
    return {
      summary: `${printerLabel} driver is missing on the Office Print PC.`,
      actionHint: "Ask IT to reinstall the printer driver on DESKTOP-3MHL200.",
      technicalReason: raw,
    };
  }

  return {
    summary: raw
      ? `${printerLabel}: ${raw}`
      : `${printerLabel} is offline or not responding right now.`,
    actionHint: "Check power, Wi-Fi light, and paper tray on the printer.",
    technicalReason: raw || "Offline",
  };
}
