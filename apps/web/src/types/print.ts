export type ColorMode = "bw" | "color";
export type SidesMode = "single" | "double";
export type OrientationMode = "portrait" | "landscape";
export type PrinterId = "hp_m208dw" | "epson_l8050";
export type PagesPerSheet = 1 | 2 | 4;
export type MarginsMode = "default" | "minimum" | "none";
export type ScaleMode = "fit" | "shrink" | "actual" | "custom";
export type DuplexEdge = "long" | "short";
export type PageSelectionMode = "all" | "odd" | "even" | "current" | "custom";
export type DetectedPaperCategory =
  | "A4"
  | "Letter"
  | "Legal"
  | "Wide"
  | "Custom"
  | "Image";

export interface PdfInspectionSummary {
  pageCount: number;
  widthMm: number;
  heightMm: number;
  paperCategory: DetectedPaperCategory;
  detectedOrientation: OrientationMode;
  mixedOrientations: boolean;
  mixedSizes: boolean;
  recommendedScaleMode: ScaleMode;
  overflowsA4PrintableArea: boolean;
  summaryText: string;
}

export type EmployeeRole =
  | "super_admin"
  | "operations_admin"
  | "operator"
  | "user";

export type ShiftName = "morning" | "night";

export type JobStatus =
  | "draft"
  | "pending_approval"
  | "queued"
  | "printing"
  | "completed"
  | "failed"
  | "rejected"
  | "expired";

export interface PrinterHealth {
  online: boolean;
  status: string;
  detail: string;
  paperOut?: boolean;
  jammed?: boolean;
  tonerLow?: boolean;
  pageCount?: number | null;
}

export interface QueueStats {
  queuePosition: number;
  jobsAhead: number;
  pagesAhead: number;
  etaSeconds: number;
}

export interface SystemStatusResponse {
  agentOnline: boolean;
  pcName: string | null;
  lastSeenAt: string | null;
  hp: PrinterHealth;
  epson: PrinterHealth;
  bwFallbackToEpson: boolean;
  approvalPageThreshold: number;
  hpQueueCount?: number;
  epsonQueueCount?: number;
}

export interface EmployeeSessionInfo {
  authenticated: boolean;
  email: string | null;
  name: string | null;
  employeeId: string | null;
  role: EmployeeRole;
  designation: string | null;
  shift: ShiftName | null;
  unlimitedPrinting: boolean;
  canAccessAdmin: boolean;
  canAccessOperator: boolean;
  reason?: string;
}

export interface PrintJobRecord {
  id: string;
  idempotency_key: string | null;
  employee_email: string;
  employee_id: string | null;
  employee_name: string | null;
  file_name: string;
  storage_path: string | null;
  file_mime: string;
  file_size_bytes: number;
  source_page_count: number;
  page_range: string;
  selected_page_count: number;
  copies: number;
  total_print_pages: number;
  color_mode: ColorMode;
  sides: SidesMode;
  orientation: OrientationMode;
  pages_per_sheet?: PagesPerSheet;
  margins?: MarginsMode;
  scale_mode?: ScaleMode;
  scale_percent?: number;
  duplex_edge?: DuplexEdge;
  collate_copies?: boolean;
  reverse_order?: boolean;
  detected_paper_size?: string | null;
  target_printer: PrinterId;
  requires_approval: boolean;
  approved_by: string | null;
  approved_at: string | null;
  rejection_reason: string | null;
  request_reason?: string | null;
  decision_by?: string | null;
  decision_at?: string | null;
  decision_type?: "approved" | "rejected" | "cancelled" | null;
  sheet_count?: number | null;
  estimated_cost_paise?: number | null;
  status: JobStatus;
  windows_job_id: string | null;
  confirmed_pages: number | null;
  error_message: string | null;
  logged_to_sheet: boolean;
  created_at: string;
  claimed_at: string | null;
  completed_at: string | null;
  expires_at: string;
}

export interface ShiftChecklistRecord {
  id: string;
  operator_email: string;
  shift_date: string;
  shift: ShiftName;
  hp_checked: boolean;
  epson_checked: boolean;
  paper_checked: boolean;
  consumables_checked: boolean;
  notes: string;
  submitted_at: string;
}

export interface PrinterIssueRecord {
  id: string;
  reported_by: string;
  printer_id: PrinterId | "general";
  issue_type:
    | "paper_out"
    | "ink_low"
    | "toner_low"
    | "jam"
    | "offline"
    | "other";
  description: string;
  status: "open" | "acknowledged" | "resolved";
  created_at: string;
  resolved_by: string | null;
  resolved_at: string | null;
}

export interface AdminAuditLogRecord {
  id: string;
  actor_email: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}
