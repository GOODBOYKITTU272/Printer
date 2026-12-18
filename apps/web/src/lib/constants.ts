import type { PrinterId } from "@/types/print";

export const ALLOWED_MIMES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const MAX_FILE_MB = Number(process.env.MAX_FILE_MB || 25);
export const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;
export const MAX_SOURCE_PAGES = 100;
export const MAX_COPIES = 20;
export const DEFAULT_APPROVAL_PAGE_THRESHOLD = Number(
  process.env.APPROVAL_PAGE_THRESHOLD || 10
);
export const OPERATOR_APPROVAL_LIMIT_PAGES = 30;
export const OPERATIONS_MANAGER_EMAIL = (
  process.env.ADMIN_ALERT_EMAIL || "manishareddy@applywizz.ai"
).toLowerCase();
export const MORNING_OPERATOR_EMAIL = "ranjithkumar@applywizz.ai";
export const NIGHT_OPERATOR_EMAIL = "raju.devulapally@applywizz.ai";
export const ALLOWED_EMAIL_DOMAIN = (
  process.env.ALLOWED_EMAIL_DOMAIN || "applywizz.ai"
).toLowerCase();

export const AGENT_STALE_SECONDS = 30;
export const PRINTING_LEASE_SECONDS = 120;
export const STORAGE_BUCKET = "print-jobs";

export const PRINTER_LABELS: Record<PrinterId, string> = {
  hp_m208dw: "HP LaserJet M208dw",
  epson_l8050: "Epson EcoTank L8050",
};
