import type {
  ColorMode,
  DuplexEdge,
  PrinterId,
  SidesMode,
} from "../types/print.ts";

export interface PrinterCapability {
  id: PrinterId;
  displayName: string;
  shortName: string;
  paperTray: "A4";
  paperLabel: string;
  supportsColor: boolean;
  supportsDuplex: boolean;
  supportsShortEdgeDuplex: boolean;
  supportsQualityPresets: boolean;
  hardwareNote: string;
}

export const PRINTER_CAPABILITIES: Record<PrinterId, PrinterCapability> = {
  hp_m208dw: {
    id: "hp_m208dw",
    displayName: "HP LaserJet M208dw",
    shortName: "HP M208dw",
    paperTray: "A4",
    paperLabel: "A4 (210 × 297 mm)",
    supportsColor: false,
    supportsDuplex: true,
    supportsShortEdgeDuplex: true,
    supportsQualityPresets: false,
    hardwareNote: "Fast Monochrome Laser • A4 Tray • Auto 2-sided supported",
  },
  epson_l8050: {
    id: "epson_l8050",
    displayName: "Epson EcoTank L8050",
    shortName: "Epson L8050",
    paperTray: "A4",
    paperLabel: "A4 (210 × 297 mm)",
    supportsColor: true,
    supportsDuplex: false,
    supportsShortEdgeDuplex: false,
    supportsQualityPresets: true,
    hardwareNote:
      "Color Inkjet • A4 Tray • Single-sided only (no automatic duplex hardware)",
  },
};

export function normalizeCapabilitiesForJob(input: {
  targetPrinter: PrinterId;
  colorMode: ColorMode;
  sides: SidesMode;
  duplexEdge: DuplexEdge;
}): {
  targetPrinter: PrinterId;
  colorMode: ColorMode;
  sides: SidesMode;
  duplexEdge: DuplexEdge;
} {
  const cap = PRINTER_CAPABILITIES[input.targetPrinter];
  const colorMode: ColorMode =
    !cap.supportsColor && input.colorMode === "color" ? "bw" : input.colorMode;
  const sides: SidesMode =
    !cap.supportsDuplex && input.sides === "double" ? "single" : input.sides;
  const duplexEdge: DuplexEdge =
    sides === "double" && cap.supportsShortEdgeDuplex
      ? input.duplexEdge
      : "long";
  return {
    targetPrinter: input.targetPrinter,
    colorMode,
    sides,
    duplexEdge,
  };
}
