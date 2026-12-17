export type ColorMode = "bw" | "color";
export type SidesMode = "single" | "double";
export type OrientationMode = "portrait" | "landscape";
export type PrinterId = "hp_m208dw" | "epson_l8050";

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
  target_printer: PrinterId;
  requires_approval: boolean;
  approved_by: string | null;
  approved_at: string | null;
  rejection_reason: string | null;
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
