import crypto from "crypto";
import {
  DEFAULT_APPROVAL_PAGE_THRESHOLD,
  PRINTING_LEASE_SECONDS,
  STORAGE_BUCKET,
} from "@/lib/constants";
import {
  deleteLocalUploadedFile,
  getLocalDefaultAgentRow,
  getLocalSqlite,
  mapSqliteJob,
  readLocalUploadedBytes,
  signLocalStorageToken,
} from "@/lib/local-db";
import {
  createSignedDownloadUrl,
  createSignedUploadUrl,
  deleteStorageObject,
  getSupabaseAdmin,
} from "@/lib/supabase";
import type {
  AdminAuditLogRecord,
  ColorMode,
  EmployeeRole,
  JobStatus,
  OrientationMode,
  PrinterHealth,
  PrinterId,
  PrinterIssueRecord,
  PrintJobRecord,
  QueueStats,
  ShiftChecklistRecord,
  ShiftName,
  SidesMode,
} from "@/types/print";
import {
  calculateEstimatedCostPaise,
  type CostRates,
} from "@/lib/print-cost";

export function isLocalMode(): boolean {
  if (process.env.LOCAL_MODE === "true") return true;
  if (process.env.LOCAL_MODE === "false") return false;
  return !process.env.NEXT_PUBLIC_SUPABASE_URL;
}

// ============================================================================
// Storage Abstraction (Local Signed Filesystem OR Supabase Private Storage)
// ============================================================================

export async function getSignedUploadTarget(
  storagePath: string,
  baseUrl?: string
): Promise<{ signedUrl: string; token: string }> {
  if (isLocalMode()) {
    const exp = Date.now() + 120_000;
    const sig = signLocalStorageToken(storagePath, "put", exp);
    const prefix = baseUrl ? baseUrl.replace(/\/$/, "") : "";
    const qs = new URLSearchParams({
      path: storagePath,
      exp: String(exp),
      sig,
    }).toString();
    return {
      signedUrl: `${prefix}/api/local-storage?${qs}`,
      token: sig,
    };
  }
  const signed = await createSignedUploadUrl(storagePath);
  return { signedUrl: signed.signedUrl, token: signed.token };
}

export async function getSignedDownloadTarget(
  storagePath: string,
  baseUrl?: string,
  expiresInSeconds = 120
): Promise<string> {
  if (isLocalMode()) {
    const exp = Date.now() + expiresInSeconds * 1000;
    const sig = signLocalStorageToken(storagePath, "get", exp);
    const prefix = baseUrl ? baseUrl.replace(/\/$/, "") : "";
    const qs = new URLSearchParams({
      path: storagePath,
      exp: String(exp),
      sig,
    }).toString();
    return `${prefix}/api/local-storage?${qs}`;
  }
  return createSignedDownloadUrl(storagePath, expiresInSeconds);
}

export async function downloadStoredBytes(
  storagePath: string
): Promise<Uint8Array | null> {
  if (isLocalMode()) {
    return readLocalUploadedBytes(storagePath);
  }
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKET)
    .download(storagePath);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
}

export async function removeStoredObject(
  storagePath: string | null
): Promise<void> {
  if (!storagePath) return;
  if (isLocalMode()) {
    deleteLocalUploadedFile(storagePath);
    return;
  }
  await deleteStorageObject(storagePath);
}

// ============================================================================
// Database Repository (Local SQLite OR Supabase PostgreSQL)
// ============================================================================

export interface CreateDraftInput {
  id: string;
  fileName: string;
  storagePath: string;
  fileMime: string;
  fileSizeBytes: number;
  sourcePageCount: number;
  expiresAt: string;
}

export async function insertDraftJob(input: CreateDraftInput): Promise<void> {
  if (isLocalMode()) {
    const db = getLocalSqlite();
    db.prepare(
      `insert into print_jobs (
        id, employee_email, file_name, storage_path, file_mime, file_size_bytes,
        source_page_count, page_range, selected_page_count, copies, total_print_pages,
        color_mode, sides, orientation, target_printer, requires_approval, status, created_at, expires_at
      ) values (?, '__draft__', ?, ?, ?, ?, ?, 'all', ?, 1, ?, 'bw', 'single', 'portrait', 'hp_m208dw', 0, 'draft', ?, ?)`
    ).run(
      input.id,
      input.fileName,
      input.storagePath,
      input.fileMime,
      input.fileSizeBytes,
      input.sourcePageCount,
      input.sourcePageCount,
      input.sourcePageCount,
      new Date().toISOString(),
      input.expiresAt
    );
    return;
  }

  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("print_jobs").insert({
    id: input.id,
    employee_email: "__draft__",
    file_name: input.fileName,
    storage_path: input.storagePath,
    file_mime: input.fileMime,
    file_size_bytes: input.fileSizeBytes,
    source_page_count: input.sourcePageCount,
    page_range: "all",
    selected_page_count: input.sourcePageCount,
    copies: 1,
    total_print_pages: input.sourcePageCount,
    color_mode: "bw",
    sides: "single",
    orientation: "portrait",
    target_printer: "hp_m208dw",
    requires_approval: false,
    status: "draft",
    expires_at: input.expiresAt,
  });
  if (error) throw new Error(error.message);
}

export async function findJobByIdempotencyKey(
  key: string,
  email: string
): Promise<PrintJobRecord | null> {
  if (isLocalMode()) {
    const db = getLocalSqlite();
    const row = db
      .prepare(
        `select * from print_jobs where idempotency_key = ? and employee_email = ? limit 1`
      )
      .get(key, email) as Record<string, unknown> | undefined;
    return row ? mapSqliteJob(row) : null;
  }

  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("print_jobs")
    .select("*")
    .eq("idempotency_key", key)
    .eq("employee_email", email)
    .maybeSingle();
  return (data as PrintJobRecord | null) ?? null;
}

export async function findDraftJob(id: string): Promise<PrintJobRecord | null> {
  if (isLocalMode()) {
    const db = getLocalSqlite();
    const row = db
      .prepare(`select * from print_jobs where id = ? and status = 'draft' limit 1`)
      .get(id) as Record<string, unknown> | undefined;
    return row ? mapSqliteJob(row) : null;
  }

  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("print_jobs")
    .select("*")
    .eq("id", id)
    .eq("status", "draft")
    .maybeSingle();
  return (data as PrintJobRecord | null) ?? null;
}

export interface SubmitDraftUpdate {
  id: string;
  idempotencyKey: string;
  employeeEmail: string;
  employeeId: string;
  employeeName: string;
  sourcePageCount: number;
  pageRange: string;
  selectedPageCount: number;
  copies: number;
  totalPrintPages: number;
  colorMode: ColorMode;
  sides: SidesMode;
  orientation: OrientationMode;
  pagesPerSheet: 1 | 2 | 4;
  margins: "default" | "minimum" | "none";
  scaleMode: "fit" | "shrink" | "actual" | "custom";
  scalePercent: number;
  duplexEdge: "long" | "short";
  collate: boolean;
  reverseOrder: boolean;
  detectedPaperSize?: string | null;
  targetPrinter: PrinterId;
  requiresApproval: boolean;
  requestReason?: string | null;
  sheetCount?: number | null;
  estimatedCostPaise?: number | null;
  status: "pending_approval" | "queued";
  expiresAt: string;
}

export async function submitDraftToJob(
  u: SubmitDraftUpdate
): Promise<PrintJobRecord> {
  if (isLocalMode()) {
    const db = getLocalSqlite();
    const row = db
      .prepare(
        `update print_jobs
         set idempotency_key = ?, employee_email = ?, employee_id = ?, employee_name = ?,
             source_page_count = ?, page_range = ?, selected_page_count = ?, copies = ?,
             total_print_pages = ?, color_mode = ?, sides = ?, orientation = ?,
             pages_per_sheet = ?, margins = ?, scale_mode = ?, scale_percent = ?,
             duplex_edge = ?, collate_copies = ?, reverse_order = ?, detected_paper_size = ?,
             target_printer = ?, requires_approval = ?, request_reason = ?, sheet_count = ?,
             estimated_cost_paise = ?, status = ?, expires_at = ?
         where id = ? and status = 'draft'
         returning *`
      )
      .get(
        u.idempotencyKey,
        u.employeeEmail,
        u.employeeId,
        u.employeeName,
        u.sourcePageCount,
        u.pageRange,
        u.selectedPageCount,
        u.copies,
        u.totalPrintPages,
        u.colorMode,
        u.sides,
        u.orientation,
        u.pagesPerSheet,
        u.margins,
        u.scaleMode,
        u.scalePercent,
        u.duplexEdge,
        u.collate ? 1 : 0,
        u.reverseOrder ? 1 : 0,
        u.detectedPaperSize ?? null,
        u.targetPrinter,
        u.requiresApproval ? 1 : 0,
        u.requestReason ?? null,
        u.sheetCount ?? null,
        u.estimatedCostPaise ?? null,
        u.status,
        u.expiresAt,
        u.id
      ) as Record<string, unknown> | undefined;
    if (!row) throw new Error("Failed to submit print job");
    return mapSqliteJob(row);
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("print_jobs")
    .update({
      idempotency_key: u.idempotencyKey,
      employee_email: u.employeeEmail,
      employee_id: u.employeeId,
      employee_name: u.employeeName,
      source_page_count: u.sourcePageCount,
      page_range: u.pageRange,
      selected_page_count: u.selectedPageCount,
      copies: u.copies,
      total_print_pages: u.totalPrintPages,
      color_mode: u.colorMode,
      sides: u.sides,
      orientation: u.orientation,
      pages_per_sheet: u.pagesPerSheet,
      margins: u.margins,
      scale_mode: u.scaleMode,
      scale_percent: u.scalePercent,
      duplex_edge: u.duplexEdge,
      collate_copies: u.collate,
      reverse_order: u.reverseOrder,
      detected_paper_size: u.detectedPaperSize ?? null,
      target_printer: u.targetPrinter,
      requires_approval: u.requiresApproval,
      request_reason: u.requestReason ?? null,
      sheet_count: u.sheetCount ?? null,
      estimated_cost_paise: u.estimatedCostPaise ?? null,
      status: u.status,
      expires_at: u.expiresAt,
    })
    .eq("id", u.id)
    .eq("status", "draft")
    .select("*")
    .single();
  if (error || !data) throw new Error(error?.message || "Failed to submit job");
  return data as PrintJobRecord;
}

export async function findJobById(
  id: string,
  employeeEmail?: string
): Promise<PrintJobRecord | null> {
  if (isLocalMode()) {
    const db = getLocalSqlite();
    const row = (
      employeeEmail
        ? db
            .prepare(
              `select * from print_jobs where id = ? and employee_email = ? limit 1`
            )
            .get(id, employeeEmail)
        : db.prepare(`select * from print_jobs where id = ? limit 1`).get(id)
    ) as Record<string, unknown> | undefined;
    return row ? mapSqliteJob(row) : null;
  }

  const supabase = getSupabaseAdmin();
  let q = supabase.from("print_jobs").select("*").eq("id", id);
  if (employeeEmail) q = q.eq("employee_email", employeeEmail);
  const { data } = await q.maybeSingle();
  return (data as PrintJobRecord | null) ?? null;
}

export async function markDraftFailedInvalidPdf(
  id: string,
  reason: string
): Promise<void> {
  if (isLocalMode()) {
    const db = getLocalSqlite();
    db.prepare(
      `update print_jobs set status = 'failed', storage_path = null, error_message = ? where id = ?`
    ).run(reason, id);
    return;
  }
  const supabase = getSupabaseAdmin();
  await supabase
    .from("print_jobs")
    .update({ status: "failed", storage_path: null, error_message: reason })
    .eq("id", id);
}

// ============================================================================
// OTP Challenges
// ============================================================================

export async function getRecentOtpTimestamps(
  email: string,
  sinceIso: string
): Promise<string[]> {
  if (isLocalMode()) {
    const db = getLocalSqlite();
    const rows = db
      .prepare(
        `select created_at from otp_challenges where email = ? and created_at >= ? order by created_at desc`
      )
      .all(email, sinceIso) as Array<{ created_at: string }>;
    return rows.map((r) => r.created_at);
  }
  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("otp_challenges")
    .select("created_at")
    .eq("email", email)
    .gte("created_at", sinceIso)
    .order("created_at", { ascending: false });
  return (data || []).map((r) => r.created_at);
}

export async function insertOtpChallenge(
  email: string,
  otpHash: string,
  expiresAt: string
): Promise<void> {
  if (isLocalMode()) {
    const db = getLocalSqlite();
    db.prepare(
      `insert into otp_challenges (id, email, otp_hash, attempts, expires_at, created_at)
       values (?, ?, ?, 0, ?, ?)`
    ).run(crypto.randomUUID(), email, otpHash, expiresAt, new Date().toISOString());
    return;
  }
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("otp_challenges").insert({
    email,
    otp_hash: otpHash,
    expires_at: expiresAt,
  });
  if (error) throw new Error(error.message);
}

export async function findLatestUnusedOtp(email: string) {
  if (isLocalMode()) {
    const db = getLocalSqlite();
    const row = db
      .prepare(
        `select * from otp_challenges where email = ? and used_at is null order by created_at desc limit 1`
      )
      .get(email) as
      | {
          id: string;
          otp_hash: string;
          attempts: number;
          expires_at: string;
        }
      | undefined;
    return row ?? null;
  }
  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("otp_challenges")
    .select("*")
    .eq("email", email)
    .is("used_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}

export async function incrementOtpAttempt(id: string, nextAttempts: number) {
  if (isLocalMode()) {
    getLocalSqlite()
      .prepare(`update otp_challenges set attempts = ? where id = ?`)
      .run(nextAttempts, id);
    return;
  }
  await getSupabaseAdmin()
    .from("otp_challenges")
    .update({ attempts: nextAttempts })
    .eq("id", id);
}

export async function markOtpUsed(id: string) {
  const nowIso = new Date().toISOString();
  if (isLocalMode()) {
    getLocalSqlite()
      .prepare(`update otp_challenges set used_at = ? where id = ?`)
      .run(nowIso, id);
    return;
  }
  await getSupabaseAdmin()
    .from("otp_challenges")
    .update({ used_at: nowIso })
    .eq("id", id);
}

// ============================================================================
// Admin, Agent & Cron Operations
// ============================================================================

export async function getAdminDashboardLists() {
  if (isLocalMode()) {
    const db = getLocalSqlite();
    const pendingRows = db
      .prepare(
        `select * from print_jobs where status = 'pending_approval' order by created_at asc`
      )
      .all() as Array<Record<string, unknown>>;
    const recentRows = db
      .prepare(
        `select * from print_jobs where status <> 'draft' order by created_at desc limit 50`
      )
      .all() as Array<Record<string, unknown>>;
    return {
      pendingApprovals: pendingRows.map(mapSqliteJob),
      recentJobs: recentRows.map(mapSqliteJob),
    };
  }

  const supabase = getSupabaseAdmin();
  const [{ data: pendingApprovals }, { data: recentJobs }] = await Promise.all([
    supabase
      .from("print_jobs")
      .select("*")
      .eq("status", "pending_approval")
      .order("created_at", { ascending: true }),
    supabase
      .from("print_jobs")
      .select("*")
      .neq("status", "draft")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  return {
    pendingApprovals: (pendingApprovals || []) as PrintJobRecord[],
    recentJobs: (recentJobs || []) as PrintJobRecord[],
  };
}

export async function cancelPendingJobByEmployee(
  id: string,
  employeeEmail: string
): Promise<PrintJobRecord | null> {
  const completedAt = new Date().toISOString();
  const normalizedEmail = employeeEmail.toLowerCase();

  if (isLocalMode()) {
    const db = getLocalSqlite();
    const row = db
      .prepare(
        `update print_jobs
         set status = 'rejected',
             decision_by = ?, decision_at = ?, decision_type = 'cancelled',
             rejection_reason = 'Cancelled by employee', completed_at = ?
         where id = ? and employee_email = ? and status = 'pending_approval'
         returning *`
      )
      .get(normalizedEmail, completedAt, completedAt, id, normalizedEmail) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    const job = mapSqliteJob(row);
    if (job.storage_path) {
      await removeStoredObject(job.storage_path);
      db.prepare(`update print_jobs set storage_path = null where id = ?`).run(id);
      job.storage_path = null;
    }
    return job;
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("print_jobs")
    .update({
      status: "rejected",
      decision_by: normalizedEmail,
      decision_at: completedAt,
      decision_type: "cancelled",
      rejection_reason: "Cancelled by employee",
      completed_at: completedAt,
    })
    .eq("id", id)
    .eq("employee_email", normalizedEmail)
    .eq("status", "pending_approval")
    .select("*")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const cancelled = data as PrintJobRecord;
  if (cancelled.storage_path) {
    const deleted = await deleteStorageObject(cancelled.storage_path);
    if (deleted) {
      await supabase
        .from("print_jobs")
        .update({ storage_path: null })
        .eq("id", id);
      cancelled.storage_path = null;
    }
  }
  return cancelled;
}

export async function approvePendingJob(
  id: string,
  actorEmail = "admin@applywizz.ai"
): Promise<PrintJobRecord | null> {
  const approvedAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 120 * 60_000).toISOString();

  if (isLocalMode()) {
    const db = getLocalSqlite();
    const row = db
      .prepare(
        `update print_jobs
         set status = 'queued', approved_by = ?, approved_at = ?,
             decision_by = ?, decision_at = ?, decision_type = 'approved', expires_at = ?
         where id = ? and status = 'pending_approval' and expires_at > ?
         returning *`
      )
      .get(
        actorEmail,
        approvedAt,
        actorEmail,
        approvedAt,
        expiresAt,
        id,
        approvedAt
      ) as Record<string, unknown> | undefined;
    return row ? mapSqliteJob(row) : null;
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("print_jobs")
    .update({
      status: "queued",
      approved_by: actorEmail,
      approved_at: approvedAt,
      decision_by: actorEmail,
      decision_at: approvedAt,
      decision_type: "approved",
      expires_at: expiresAt,
    })
    .eq("id", id)
    .eq("status", "pending_approval")
    .gt("expires_at", approvedAt)
    .select("*")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as PrintJobRecord | null) ?? null;
}

export async function rejectPendingOrQueuedJob(
  id: string,
  reason: string,
  actorEmail = "admin@applywizz.ai"
): Promise<PrintJobRecord | null> {
  const completedAt = new Date().toISOString();

  if (isLocalMode()) {
    const db = getLocalSqlite();
    const row = db
      .prepare(
        `update print_jobs
         set status = 'rejected', approved_by = ?,
             decision_by = ?, decision_at = ?, decision_type = 'rejected',
             rejection_reason = ?, completed_at = ?
         where id = ? and status in ('pending_approval', 'queued')
         returning *`
      )
      .get(actorEmail, actorEmail, completedAt, reason, completedAt, id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    const job = mapSqliteJob(row);
    if (job.storage_path) {
      await removeStoredObject(job.storage_path);
      db.prepare(`update print_jobs set storage_path = null where id = ?`).run(id);
      job.storage_path = null;
    }
    return job;
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("print_jobs")
    .update({
      status: "rejected",
      approved_by: actorEmail,
      decision_by: actorEmail,
      decision_at: completedAt,
      decision_type: "rejected",
      rejection_reason: reason,
      completed_at: completedAt,
    })
    .eq("id", id)
    .in("status", ["pending_approval", "queued"])
    .select("*")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const rejected = data as PrintJobRecord;
  if (rejected.storage_path) {
    const deleted = await deleteStorageObject(rejected.storage_path);
    if (deleted) {
      await supabase
        .from("print_jobs")
        .update({ storage_path: null })
        .eq("id", id);
      rejected.storage_path = null;
    }
  }
  return rejected;
}

export async function claimNextQueuedJob(
  onlinePrinters: PrinterId[] = ["hp_m208dw", "epson_l8050"]
): Promise<PrintJobRecord | null> {
  if (onlinePrinters.length === 0) return null;

  if (isLocalMode()) {
    const db = getLocalSqlite();
    const placeholders = onlinePrinters.map(() => "?").join(", ");
    const nowIso = new Date().toISOString();
    db.exec("BEGIN IMMEDIATE");
    try {
      const candidate = db
        .prepare(
          `select id from print_jobs
           where status = 'queued' and expires_at > ? and target_printer in (${placeholders})
           order by created_at asc limit 1`
        )
        .get(nowIso, ...onlinePrinters) as { id: string } | undefined;
      if (!candidate) {
        db.exec("COMMIT");
        return null;
      }
      const claimed = db
        .prepare(
          `update print_jobs set status = 'printing', claimed_at = ? where id = ? and status = 'queued' returning *`
        )
        .get(nowIso, candidate.id) as
        | Record<string, unknown>
        | undefined;
      db.exec("COMMIT");
      return claimed ? mapSqliteJob(claimed) : null;
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.rpc("claim_next_print_job", {
    online_printers: onlinePrinters,
  });
  if (error) throw new Error(error.message);
  const claimed = (Array.isArray(data) ? data[0] : data) as
    | PrintJobRecord
    | undefined;
  return claimed ?? null;
}

export async function getPrinterQueueCounts(): Promise<{
  hpQueueCount: number;
  epsonQueueCount: number;
}> {
  if (isLocalMode()) {
    const db = getLocalSqlite();
    const rows = db
      .prepare(
        `select target_printer, count(*) as cnt
         from print_jobs
         where status in ('queued', 'printing')
         group by target_printer`
      )
      .all() as Array<{ target_printer: string; cnt: number }>;
    let hpQueueCount = 0;
    let epsonQueueCount = 0;
    for (const r of rows) {
      if (r.target_printer === "hp_m208dw") hpQueueCount = Number(r.cnt);
      if (r.target_printer === "epson_l8050") epsonQueueCount = Number(r.cnt);
    }
    return { hpQueueCount, epsonQueueCount };
  }

  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("print_jobs")
    .select("target_printer")
    .in("status", ["queued", "printing"]);
  let hpQueueCount = 0;
  let epsonQueueCount = 0;
  for (const r of data || []) {
    if (r.target_printer === "hp_m208dw") hpQueueCount++;
    if (r.target_printer === "epson_l8050") epsonQueueCount++;
  }
  return { hpQueueCount, epsonQueueCount };
}

export async function getJobQueueStats(
  job: PrintJobRecord
): Promise<QueueStats | null> {
  if (job.status !== "queued" && job.status !== "printing") {
    return null;
  }

  let aheadRows: Array<{ id: string; total_print_pages: number; created_at: string }> = [];

  if (isLocalMode()) {
    const db = getLocalSqlite();
    aheadRows = db
      .prepare(
        `select id, total_print_pages, created_at
         from print_jobs
         where target_printer = ?
           and status in ('queued', 'printing')
           and id <> ?
           and (created_at < ? or (created_at = ? and id < ?))`
      )
      .all(
        job.target_printer,
        job.id,
        job.created_at,
        job.created_at,
        job.id
      ) as Array<{ id: string; total_print_pages: number; created_at: string }>;
  } else {
    const supabase = getSupabaseAdmin();
    const { data } = await supabase
      .from("print_jobs")
      .select("id, total_print_pages, created_at")
      .eq("target_printer", job.target_printer)
      .in("status", ["queued", "printing"])
      .neq("id", job.id)
      .lte("created_at", job.created_at);
    aheadRows = (data || []).filter(
      (r) => r.created_at < job.created_at || r.id < job.id
    );
  }

  const jobsAhead = aheadRows.length;
  const pagesAhead = aheadRows.reduce(
    (sum, r) => sum + Number(r.total_print_pages || 0),
    0
  );

  // Calibrated hardware throughput: HP M208dw (~28 ppm) vs Epson L8050 high-res color (~5 ppm + warmup)
  const secPerPage = job.target_printer === "epson_l8050" ? 12 : 2.2;
  const overheadPerJob = job.target_printer === "epson_l8050" ? 18 : 4;

  const etaSeconds = Math.max(
    4,
    Math.round(
      pagesAhead * secPerPage +
        jobsAhead * overheadPerJob +
        job.total_print_pages * secPerPage +
        (job.status === "queued" ? overheadPerJob : 0)
    )
  );

  return {
    queuePosition: jobsAhead + 1,
    jobsAhead,
    pagesAhead,
    etaSeconds,
  };
}

export async function listEmployeePrintHistory(
  email: string
): Promise<PrintJobRecord[]> {
  if (isLocalMode()) {
    const db = getLocalSqlite();
    const rows = db
      .prepare(
        `select * from print_jobs
         where employee_email = ? and status <> 'draft'
         order by created_at desc limit 50`
      )
      .all(email) as Array<Record<string, unknown>>;
    return rows.map(mapSqliteJob);
  }

  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("print_jobs")
    .select("*")
    .eq("employee_email", email)
    .neq("status", "draft")
    .order("created_at", { ascending: false })
    .limit(50);
  return (data || []) as PrintJobRecord[];
}

// ============================================================================
// Employees Repository (Supabase `employees` OR SQLite `employees`)
// ============================================================================

export interface EmployeeRecord {
  email: string;
  name: string;
  employee_id: string;
  active: boolean;
  role: EmployeeRole;
  designation: string;
  department: string;
  shift: ShiftName | null;
  reports_to: string | null;
  created_at?: string;
  updated_at?: string;
}

function mapEmployeeRow(row: Record<string, unknown>): EmployeeRecord {
  const r = String(row.role || "user");
  const normalizedRole: EmployeeRole =
    r === "super_admin" || r === "operations_admin" || r === "operator"
      ? r
      : r === "admin"
        ? "super_admin"
        : "user";
  return {
    email: String(row.email),
    name: String(row.name || ""),
    employee_id: String(row.employee_id || ""),
    active: Boolean(row.active),
    role: normalizedRole,
    designation: String(row.designation || "Employee"),
    department: String(row.department || "General"),
    shift: row.shift === "morning" || row.shift === "night" ? row.shift : null,
    reports_to: row.reports_to ? String(row.reports_to) : null,
    created_at: String(row.created_at || ""),
    updated_at: String(row.updated_at || ""),
  };
}

export async function findEmployeeByEmail(
  email: string
): Promise<EmployeeRecord | null> {
  const cleaned = email.trim().toLowerCase();
  if (isLocalMode()) {
    const row = getLocalSqlite()
      .prepare(`select * from employees where email = ? limit 1`)
      .get(cleaned) as Record<string, unknown> | undefined;
    return row ? mapEmployeeRow(row) : null;
  }

  const { data } = await getSupabaseAdmin()
    .from("employees")
    .select("*")
    .eq("email", cleaned)
    .maybeSingle();
  return data ? mapEmployeeRow(data as Record<string, unknown>) : null;
}

export async function listAllEmployees(): Promise<EmployeeRecord[]> {
  if (isLocalMode()) {
    const rows = getLocalSqlite()
      .prepare(`select * from employees order by email asc`)
      .all() as Array<Record<string, unknown>>;
    return rows.map(mapEmployeeRow);
  }

  const { data } = await getSupabaseAdmin()
    .from("employees")
    .select("*")
    .order("email", { ascending: true });
  return ((data || []) as Array<Record<string, unknown>>).map(mapEmployeeRow);
}

export async function upsertEmployeesList(
  items: Array<{
    email: string;
    name?: string;
    employeeId?: string;
    active?: boolean;
    role?: EmployeeRole;
    designation?: string;
    department?: string;
    shift?: ShiftName | null;
    reportsTo?: string | null;
  }>,
  options: { preserveExistingActiveAndRole?: boolean } = {}
): Promise<number> {
  if (items.length === 0) return 0;
  const nowIso = new Date().toISOString();
  const preserve = Boolean(options.preserveExistingActiveAndRole);

  if (isLocalMode()) {
    const db = getLocalSqlite();
    const stmt = db.prepare(
      preserve
        ? `insert into employees (email, name, employee_id, active, role, designation, department, shift, reports_to, created_at, updated_at)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           on conflict (email) do update set
             name = case when excluded.name <> '' then excluded.name else employees.name end,
             employee_id = case when excluded.employee_id <> '' then excluded.employee_id else employees.employee_id end,
             updated_at = excluded.updated_at`
        : `insert into employees (email, name, employee_id, active, role, designation, department, shift, reports_to, created_at, updated_at)
           values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           on conflict (email) do update set
             name = excluded.name,
             employee_id = excluded.employee_id,
             active = excluded.active,
             role = excluded.role,
             designation = excluded.designation,
             department = excluded.department,
             shift = excluded.shift,
             reports_to = excluded.reports_to,
             updated_at = excluded.updated_at`
    );
    for (const item of items) {
      stmt.run(
        item.email.trim().toLowerCase(),
        (item.name || "").trim(),
        (item.employeeId || "").trim(),
        item.active === false ? 0 : 1,
        item.role || "user",
        (item.designation || "Employee").trim(),
        (item.department || "General").trim(),
        item.shift ?? null,
        item.reportsTo ?? null,
        nowIso,
        nowIso
      );
    }
    return items.length;
  }

  const supabase = getSupabaseAdmin();
  if (preserve) {
    const existing = await listAllEmployees();
    const existingMap = new Map(existing.map((e) => [e.email, e]));
    const rows = items.map((item) => {
      const em = item.email.trim().toLowerCase();
      const prev = existingMap.get(em);
      return {
        email: em,
        name: (item.name || prev?.name || "").trim(),
        employee_id: (item.employeeId || prev?.employee_id || "").trim(),
        active: prev ? prev.active : item.active !== false,
        role: prev ? prev.role : item.role || "user",
        designation: prev?.designation || item.designation || "Employee",
        department: prev?.department || item.department || "General",
        shift: prev?.shift ?? item.shift ?? null,
        reports_to: prev?.reports_to ?? item.reportsTo ?? null,
        updated_at: nowIso,
      };
    });
    const { error } = await supabase
      .from("employees")
      .upsert(rows, { onConflict: "email" });
    if (error) throw new Error(error.message);
    return rows.length;
  }

  const rows = items.map((item) => ({
    email: item.email.trim().toLowerCase(),
    name: (item.name || "").trim(),
    employee_id: (item.employeeId || "").trim(),
    active: item.active !== false,
    role: item.role || "user",
    designation: (item.designation || "Employee").trim(),
    department: (item.department || "General").trim(),
    shift: item.shift ?? null,
    reports_to: item.reportsTo ?? null,
    updated_at: nowIso,
  }));

  const { error } = await supabase
    .from("employees")
    .upsert(rows, { onConflict: "email" });
  if (error) throw new Error(error.message);
  return rows.length;
}

export async function setEmployeeActiveStatus(
  email: string,
  active: boolean
): Promise<EmployeeRecord | null> {
  const cleaned = email.trim().toLowerCase();
  const nowIso = new Date().toISOString();

  if (isLocalMode()) {
    const row = getLocalSqlite()
      .prepare(
        `update employees set active = ?, updated_at = ? where email = ? returning *`
      )
      .get(active ? 1 : 0, nowIso, cleaned) as
      | Record<string, unknown>
      | undefined;
    return row ? mapEmployeeRow(row) : null;
  }

  const { data, error } = await getSupabaseAdmin()
    .from("employees")
    .update({ active, updated_at: nowIso })
    .eq("email", cleaned)
    .select("*")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? mapEmployeeRow(data as Record<string, unknown>) : null;
}

export async function updateEmployeeRole(params: {
  email: string;
  role: EmployeeRole;
  designation?: string;
  shift?: ShiftName | null;
}): Promise<EmployeeRecord | null> {
  const cleaned = params.email.trim().toLowerCase();
  const nowIso = new Date().toISOString();
  if (isLocalMode()) {
    const row = getLocalSqlite()
      .prepare(
        `update employees
         set role = ?,
             designation = coalesce(?, designation),
             shift = ?,
             updated_at = ?
         where email = ?
         returning *`
      )
      .get(
        params.role,
        params.designation ?? null,
        params.shift ?? null,
        nowIso,
        cleaned
      ) as Record<string, unknown> | undefined;
    return row ? mapEmployeeRow(row) : null;
  }

  const patch: Record<string, unknown> = {
    role: params.role,
    shift: params.shift ?? null,
    updated_at: nowIso,
  };
  if (params.designation) patch.designation = params.designation;

  const { data, error } = await getSupabaseAdmin()
    .from("employees")
    .update(patch)
    .eq("email", cleaned)
    .select("*")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? mapEmployeeRow(data as Record<string, unknown>) : null;
}

export async function listRecentPrintLogsForExport(): Promise<PrintJobRecord[]> {
  if (isLocalMode()) {
    const rows = getLocalSqlite()
      .prepare(
        `select * from print_jobs where status <> 'draft' order by created_at desc limit 1000`
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map(mapSqliteJob);
  }

  const { data } = await getSupabaseAdmin()
    .from("print_jobs")
    .select("*")
    .neq("status", "draft")
    .order("created_at", { ascending: false })
    .limit(1000);
  return (data || []) as PrintJobRecord[];
}

async function quarantinePrinterOnFailure(
  printerId: PrinterId,
  detail: string
): Promise<void> {
  const latest = await readLatestAgentState();
  if (!latest) return;

  const col = printerId === "epson_l8050" ? "epson_status" : "hp_status";
  const prevHealth =
    printerId === "epson_l8050" ? latest.epson_status : latest.hp_status;
  const nextHealth: PrinterHealth = {
    ...prevHealth,
    online: false,
    status: "needs_attention",
    detail: detail.slice(0, 200),
  };
  const nowIso = new Date().toISOString();

  if (isLocalMode()) {
    getLocalSqlite()
      .prepare(
        `update agent_state set ${col} = ?, updated_at = ? where agent_id = ?`
      )
      .run(JSON.stringify(nextHealth), nowIso, latest.agent_id);
    return;
  }

  await getSupabaseAdmin()
    .from("agent_state")
    .update({ [col]: nextHealth, updated_at: nowIso })
    .eq("agent_id", latest.agent_id);
}

export async function completeOrFailJob(params: {
  id: string;
  status: "completed" | "failed";
  windowsJobId?: string | null;
  confirmedPages?: number | null;
  errorMessage?: string | null;
}): Promise<PrintJobRecord | null> {
  const existing = await findJobById(params.id);
  if (!existing) return null;

  let nextStoragePath = existing.storage_path;
  if (params.status === "completed" && existing.storage_path) {
    await removeStoredObject(existing.storage_path);
    nextStoragePath = null;
  }

  const completedAt = new Date().toISOString();
  const nextExpiresAt =
    params.status === "failed"
      ? new Date(Date.now() + 15 * 60_000).toISOString()
      : existing.expires_at;
  const errMsg =
    params.status === "failed"
      ? params.errorMessage || "Printing failed on Windows spooler."
      : null;

  let updated: PrintJobRecord | null = null;
  if (isLocalMode()) {
    const db = getLocalSqlite();
    const row = db
      .prepare(
        `update print_jobs
         set status = ?, storage_path = ?, windows_job_id = ?, confirmed_pages = ?,
             error_message = ?, completed_at = ?, expires_at = ?
         where id = ?
         returning *`
      )
      .get(
        params.status,
        nextStoragePath,
        params.windowsJobId ?? existing.windows_job_id,
        params.confirmedPages ?? existing.confirmed_pages,
        errMsg,
        completedAt,
        nextExpiresAt,
        params.id
      ) as Record<string, unknown> | undefined;
    updated = row ? mapSqliteJob(row) : null;
  } else {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("print_jobs")
      .update({
        status: params.status,
        storage_path: nextStoragePath,
        windows_job_id: params.windowsJobId ?? existing.windows_job_id,
        confirmed_pages: params.confirmedPages ?? existing.confirmed_pages,
        error_message: errMsg,
        completed_at: completedAt,
        expires_at: nextExpiresAt,
      })
      .eq("id", params.id)
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "Complete failed");
    updated = data as PrintJobRecord;
  }

  if (params.status === "failed" && errMsg) {
    await quarantinePrinterOnFailure(existing.target_printer, errMsg);
  }
  return updated;
}

export async function retryFailedJob(params: {
  jobId: string;
  employeeEmail: string;
  fallbackToHpBw?: boolean;
}): Promise<
  | { ok: true; job: PrintJobRecord }
  | { ok: false; status: number; error: string }
> {
  const existing = await findJobById(params.jobId, params.employeeEmail);
  if (!existing) {
    return { ok: false, status: 404, error: "Print job not found." };
  }
  if (existing.status !== "failed") {
    return {
      ok: false,
      status: 409,
      error: "Only failed jobs can be retried.",
    };
  }
  if (!existing.storage_path) {
    return {
      ok: false,
      status: 409,
      error: "This job was already retried or its file was purged.",
    };
  }
  if (new Date(existing.expires_at).getTime() <= Date.now()) {
    await removeStoredObject(existing.storage_path);
    if (isLocalMode()) {
      getLocalSqlite()
        .prepare(`update print_jobs set storage_path = null where id = ?`)
        .run(existing.id);
    } else {
      await getSupabaseAdmin()
        .from("print_jobs")
        .update({ storage_path: null })
        .eq("id", existing.id);
    }
    return {
      ok: false,
      status: 410,
      error: "The 15-minute retry window expired and the file was removed for privacy.",
    };
  }

  const nextId = crypto.randomUUID();
  const nextPrinter: PrinterId = params.fallbackToHpBw
    ? "hp_m208dw"
    : existing.target_printer;
  const nextColor: ColorMode = params.fallbackToHpBw
    ? "bw"
    : existing.color_mode;
  const nextExpiresAt = new Date(Date.now() + 2 * 60 * 60_000).toISOString();
  const rates = await getCostSettings();
  const nextCost = calculateEstimatedCostPaise({
    totalPrintPages: existing.total_print_pages,
    sheetCount: existing.sheet_count ?? existing.total_print_pages,
    colorMode: nextColor,
    rates,
  });

  if (isLocalMode()) {
    const db = getLocalSqlite();
    const claimed = db
      .prepare(
        `update print_jobs set storage_path = null
         where id = ? and status = 'failed' and storage_path is not null`
      )
      .run(existing.id);
    if (Number(claimed.changes || 0) === 0) {
      return {
        ok: false,
        status: 409,
        error: "Retry already submitted or file removed.",
      };
    }

    const nowIso = new Date().toISOString();
    const row = db
      .prepare(
        `insert into print_jobs (
          id, idempotency_key, employee_email, employee_id, employee_name,
          file_name, storage_path, file_mime, file_size_bytes,
          source_page_count, page_range, selected_page_count, copies, total_print_pages,
          color_mode, sides, orientation, pages_per_sheet, margins, scale_mode,
          scale_percent, duplex_edge, collate_copies, reverse_order, detected_paper_size,
          target_printer, requires_approval, approved_by, approved_at, request_reason,
          sheet_count, estimated_cost_paise, status, created_at, expires_at
        ) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?)
        returning *`
      )
      .get(
        nextId,
        `retry-${existing.id}-${nextId.slice(0, 8)}`,
        existing.employee_email,
        existing.employee_id,
        existing.employee_name,
        existing.file_name,
        existing.storage_path,
        existing.file_mime,
        existing.file_size_bytes,
        existing.source_page_count,
        existing.page_range,
        existing.selected_page_count,
        existing.copies,
        existing.total_print_pages,
        nextColor,
        existing.sides,
        existing.orientation || "portrait",
        existing.pages_per_sheet ?? 1,
        existing.margins ?? "default",
        existing.scale_mode ?? "fit",
        existing.scale_percent ?? 100,
        existing.duplex_edge ?? "long",
        existing.collate_copies === false ? 0 : 1,
        existing.reverse_order ? 1 : 0,
        existing.detected_paper_size ?? null,
        nextPrinter,
        existing.requires_approval ? 1 : 0,
        existing.approved_by,
        existing.approved_at,
        existing.request_reason ?? null,
        existing.sheet_count ?? null,
        nextCost,
        nowIso,
        nextExpiresAt
      ) as Record<string, unknown> | undefined;

    if (!row) {
      return { ok: false, status: 500, error: "Could not enqueue retry job." };
    }
    return { ok: true, job: mapSqliteJob(row) };
  }

  const supabase = getSupabaseAdmin();
  const { data: claimedRows, error: claimErr } = await supabase
    .from("print_jobs")
    .update({ storage_path: null })
    .eq("id", existing.id)
    .eq("status", "failed")
    .not("storage_path", "is", null)
    .select("id");
  if (claimErr || !claimedRows || claimedRows.length === 0) {
    return {
      ok: false,
      status: 409,
      error: "Retry already submitted or file removed.",
    };
  }

  const { data: inserted, error: insertErr } = await supabase
    .from("print_jobs")
    .insert({
      id: nextId,
      idempotency_key: `retry-${existing.id}-${nextId.slice(0, 8)}`,
      employee_email: existing.employee_email,
      employee_id: existing.employee_id,
      employee_name: existing.employee_name,
      file_name: existing.file_name,
      storage_path: existing.storage_path,
      file_mime: existing.file_mime,
      file_size_bytes: existing.file_size_bytes,
      source_page_count: existing.source_page_count,
      page_range: existing.page_range,
      selected_page_count: existing.selected_page_count,
      copies: existing.copies,
      total_print_pages: existing.total_print_pages,
      color_mode: nextColor,
      sides: existing.sides,
      orientation: existing.orientation || "portrait",
      pages_per_sheet: existing.pages_per_sheet ?? 1,
      margins: existing.margins ?? "default",
      scale_mode: existing.scale_mode ?? "fit",
      scale_percent: existing.scale_percent ?? 100,
      duplex_edge: existing.duplex_edge ?? "long",
      collate_copies: existing.collate_copies ?? true,
      reverse_order: existing.reverse_order ?? false,
      detected_paper_size: existing.detected_paper_size ?? null,
      target_printer: nextPrinter,
      requires_approval: existing.requires_approval,
      approved_by: existing.approved_by,
      approved_at: existing.approved_at,
      request_reason: existing.request_reason ?? null,
      sheet_count: existing.sheet_count ?? null,
      estimated_cost_paise: nextCost,
      status: "queued",
      expires_at: nextExpiresAt,
    })
    .select("*")
    .single();
  if (insertErr || !inserted) {
    throw new Error(insertErr?.message || "Failed to enqueue retry job");
  }
  return { ok: true, job: inserted as PrintJobRecord };
}

export async function markJobLoggedToSheet(id: string): Promise<void> {
  if (isLocalMode()) {
    getLocalSqlite()
      .prepare(`update print_jobs set logged_to_sheet = 1 where id = ?`)
      .run(id);
    return;
  }
  await getSupabaseAdmin()
    .from("print_jobs")
    .update({ logged_to_sheet: true })
    .eq("id", id);
}

export async function upsertAgentHeartbeat(params: {
  agentId: string;
  pcName: string;
  hp: PrinterHealth;
  epson: PrinterHealth;
}): Promise<{
  serverTime: string;
  prevHp: PrinterHealth | null;
  prevEpson: PrinterHealth | null;
}> {
  const previous = await readLatestAgentState();
  const prevHp = previous?.hp_status ?? null;
  const prevEpson = previous?.epson_status ?? null;
  const nowIso = new Date().toISOString();

  if (isLocalMode()) {
    const db = getLocalSqlite();
    db.prepare(
      `insert into agent_state (agent_id, pc_name, last_seen_at, hp_status, epson_status, bw_fallback_to_epson, approval_page_threshold, updated_at)
       values (?, ?, ?, ?, ?, 0, ?, ?)
       on conflict (agent_id) do update set
         pc_name = excluded.pc_name,
         last_seen_at = excluded.last_seen_at,
         hp_status = excluded.hp_status,
         epson_status = excluded.epson_status,
         updated_at = excluded.updated_at`
    ).run(
      params.agentId,
      params.pcName,
      nowIso,
      JSON.stringify(params.hp),
      JSON.stringify(params.epson),
      DEFAULT_APPROVAL_PAGE_THRESHOLD,
      nowIso
    );
    return { serverTime: nowIso, prevHp, prevEpson };
  }

  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("agent_state").upsert(
    {
      agent_id: params.agentId,
      pc_name: params.pcName,
      last_seen_at: nowIso,
      hp_status: params.hp,
      epson_status: params.epson,
      updated_at: nowIso,
    },
    { onConflict: "agent_id" }
  );
  if (error) throw new Error(error.message);
  return { serverTime: nowIso, prevHp, prevEpson };
}

export async function readLatestAgentState() {
  if (isLocalMode()) {
    const db = getLocalSqlite();
    const row = db
      .prepare(
        `select * from agent_state order by last_seen_at desc limit 1`
      )
      .get() as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      agent_id: String(row.agent_id),
      pc_name: row.pc_name ? String(row.pc_name) : null,
      last_seen_at: String(row.last_seen_at),
      hp_status: JSON.parse(String(row.hp_status || "{}")) as PrinterHealth,
      epson_status: JSON.parse(
        String(row.epson_status || "{}")
      ) as PrinterHealth,
      bw_fallback_to_epson: Boolean(row.bw_fallback_to_epson),
      approval_page_threshold:
        Number(row.approval_page_threshold) || DEFAULT_APPROVAL_PAGE_THRESHOLD,
    };
  }

  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("agent_state")
    .select("*")
    .order("last_seen_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data;
}

export async function updateAdminAgentSettings(params: {
  bwFallbackToEpson?: boolean;
  approvalPageThreshold?: number;
}) {
  const latest = await readLatestAgentState();
  const agentId = latest?.agent_id || "office-its-win01";
  const nowIso = new Date().toISOString();

  if (isLocalMode()) {
    const db = getLocalSqlite();
    if (!latest) {
      const defaults = getLocalDefaultAgentRow();
      db.prepare(
        `insert into agent_state (agent_id, pc_name, last_seen_at, hp_status, epson_status, bw_fallback_to_epson, approval_page_threshold, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        agentId,
        defaults.pc_name,
        defaults.last_seen_at,
        JSON.stringify(defaults.hp_status),
        JSON.stringify(defaults.epson_status),
        params.bwFallbackToEpson ? 1 : 0,
        params.approvalPageThreshold ?? DEFAULT_APPROVAL_PAGE_THRESHOLD,
        nowIso
      );
      return;
    }

    if (typeof params.bwFallbackToEpson === "boolean") {
      db.prepare(
        `update agent_state set bw_fallback_to_epson = ?, updated_at = ? where agent_id = ?`
      ).run(params.bwFallbackToEpson ? 1 : 0, nowIso, agentId);
    }
    if (typeof params.approvalPageThreshold === "number") {
      db.prepare(
        `update agent_state set approval_page_threshold = ?, updated_at = ? where agent_id = ?`
      ).run(params.approvalPageThreshold, nowIso, agentId);
    }
    return;
  }

  const updates: Record<string, unknown> = {
    agent_id: agentId,
    updated_at: nowIso,
  };
  if (typeof params.bwFallbackToEpson === "boolean") {
    updates.bw_fallback_to_epson = params.bwFallbackToEpson;
  }
  if (typeof params.approvalPageThreshold === "number") {
    updates.approval_page_threshold = params.approvalPageThreshold;
  }
  const { error } = await getSupabaseAdmin()
    .from("agent_state")
    .upsert(updates, { onConflict: "agent_id" });
  if (error) throw new Error(error.message);
}

export async function expireTimedOutPrintingJobs(): Promise<void> {
  const cutoff = new Date(
    Date.now() - PRINTING_LEASE_SECONDS * 1000
  ).toISOString();
  const nowIso = new Date().toISOString();
  const msg =
    "Print station lost connection or timed out mid-job. Please verify printer before retrying.";

  if (isLocalMode()) {
    getLocalSqlite()
      .prepare(
        `update print_jobs set status = 'failed', error_message = ?, completed_at = ? where status = 'printing' and claimed_at < ?`
      )
      .run(msg, nowIso, cutoff);
    return;
  }

  await getSupabaseAdmin()
    .from("print_jobs")
    .update({ status: "failed", error_message: msg, completed_at: nowIso })
    .eq("status", "printing")
    .lt("claimed_at", cutoff);
}

export async function runExpirySweep(): Promise<{
  expiredJobs: PrintJobRecord[];
  unloggedJobs: PrintJobRecord[];
}> {
  const nowIso = new Date().toISOString();
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();

  if (isLocalMode()) {
    const db = getLocalSqlite();
    const expRows = db
      .prepare(
        `select * from print_jobs where expires_at < ? and status in ('draft', 'pending_approval', 'queued', 'failed') limit 100`
      )
      .all(nowIso) as Array<Record<string, unknown>>;

    const expiredJobs = expRows.map(mapSqliteJob);
    for (const job of expiredJobs) {
      if (job.storage_path) deleteLocalUploadedFile(job.storage_path);
      const nextStatus: JobStatus = job.status === "failed" ? "failed" : "expired";
      db.prepare(
        `update print_jobs set status = ?, storage_path = null where id = ?`
      ).run(nextStatus, job.id);
    }

    const unloggedRows = db
      .prepare(
        `select * from print_jobs where logged_to_sheet = 0 and status in ('completed', 'rejected', 'failed') limit 25`
      )
      .all() as Array<Record<string, unknown>>;

    db.prepare(`delete from otp_challenges where created_at < ?`).run(dayAgo);

    return {
      expiredJobs,
      unloggedJobs: unloggedRows.map(mapSqliteJob),
    };
  }

  const supabase = getSupabaseAdmin();
  const { data: expData } = await supabase
    .from("print_jobs")
    .select("*")
    .lt("expires_at", nowIso)
    .in("status", ["draft", "pending_approval", "queued", "failed"])
    .limit(100);

  const expiredJobs = (expData || []) as PrintJobRecord[];
  for (const job of expiredJobs) {
    if (job.storage_path) await deleteStorageObject(job.storage_path);
    await supabase
      .from("print_jobs")
      .update({
        status: job.status === "failed" ? "failed" : "expired",
        storage_path: null,
      })
      .eq("id", job.id);
  }

  const { data: unloggedData } = await supabase
    .from("print_jobs")
    .select("*")
    .eq("logged_to_sheet", false)
    .in("status", ["completed", "rejected", "failed"])
    .limit(25);

  await supabase.from("otp_challenges").delete().lt("created_at", dayAgo);

  return {
    expiredJobs,
    unloggedJobs: (unloggedData || []) as PrintJobRecord[],
  };
}

// ============================================================================
// Analytics, Reports, Operations & Audit Repository
// ============================================================================

export async function listJobsForAnalytics(
  startIso: string | null,
  endIso: string | null
): Promise<PrintJobRecord[]> {
  if (isLocalMode()) {
    const db = getLocalSqlite();
    const rows = db
      .prepare(
        `select * from print_jobs where status <> 'draft' order by created_at desc`
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map(mapSqliteJob);
  }

  const supabase = getSupabaseAdmin();
  let q = supabase
    .from("print_jobs")
    .select("*")
    .neq("status", "draft")
    .order("created_at", { ascending: false })
    .limit(5000);
  if (startIso) q = q.gte("created_at", startIso);
  if (endIso) q = q.lte("created_at", endIso);
  const { data } = await q;
  return (data || []) as PrintJobRecord[];
}

export async function listQueueAndActiveJobs(): Promise<PrintJobRecord[]> {
  if (isLocalMode()) {
    const rows = getLocalSqlite()
      .prepare(
        `select * from print_jobs
         where status in ('printing', 'queued', 'pending_approval')
         order by created_at asc`
      )
      .all() as Array<Record<string, unknown>>;
    return rows.map(mapSqliteJob);
  }

  const { data } = await getSupabaseAdmin()
    .from("print_jobs")
    .select("*")
    .in("status", ["printing", "queued", "pending_approval"])
    .order("created_at", { ascending: true });
  return (data || []) as PrintJobRecord[];
}

export async function getCostSettings(): Promise<CostRates> {
  if (isLocalMode()) {
    const row = getLocalSqlite()
      .prepare(`select bw_cost_paise, color_cost_paise, paper_sheet_paise from print_settings where id = 1`)
      .get() as Record<string, unknown> | undefined;
    if (!row) return { bwCostPaise: 75, colorCostPaise: 350, paperSheetPaise: 40 };
    return {
      bwCostPaise: Number(row.bw_cost_paise ?? 75),
      colorCostPaise: Number(row.color_cost_paise ?? 350),
      paperSheetPaise: Number(row.paper_sheet_paise ?? 40),
    };
  }

  const { data } = await getSupabaseAdmin()
    .from("print_settings")
    .select("bw_cost_paise, color_cost_paise, paper_sheet_paise")
    .eq("id", 1)
    .maybeSingle();
  if (!data) return { bwCostPaise: 75, colorCostPaise: 350, paperSheetPaise: 40 };
  return {
    bwCostPaise: Number(data.bw_cost_paise ?? 75),
    colorCostPaise: Number(data.color_cost_paise ?? 350),
    paperSheetPaise: Number(data.paper_sheet_paise ?? 40),
  };
}

export async function updateCostSettings(
  rates: CostRates,
  updatedBy: string
): Promise<CostRates> {
  const nowIso = new Date().toISOString();
  if (isLocalMode()) {
    getLocalSqlite()
      .prepare(
        `update print_settings
         set bw_cost_paise = ?, color_cost_paise = ?, paper_sheet_paise = ?, updated_by = ?, updated_at = ?
         where id = 1`
      )
      .run(
        rates.bwCostPaise,
        rates.colorCostPaise,
        rates.paperSheetPaise,
        updatedBy,
        nowIso
      );
    return rates;
  }

  await getSupabaseAdmin()
    .from("print_settings")
    .upsert({
      id: 1,
      bw_cost_paise: rates.bwCostPaise,
      color_cost_paise: rates.colorCostPaise,
      paper_sheet_paise: rates.paperSheetPaise,
      updated_by: updatedBy,
      updated_at: nowIso,
    });
  return rates;
}

export async function listShiftChecklists(
  limit = 30
): Promise<ShiftChecklistRecord[]> {
  if (isLocalMode()) {
    const rows = getLocalSqlite()
      .prepare(
        `select * from shift_checklists order by shift_date desc, submitted_at desc limit ?`
      )
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      operator_email: String(r.operator_email),
      shift_date: String(r.shift_date),
      shift: r.shift === "night" ? "night" : "morning",
      hp_checked: Boolean(r.hp_checked),
      epson_checked: Boolean(r.epson_checked),
      paper_checked: Boolean(r.paper_checked),
      consumables_checked: Boolean(r.consumables_checked),
      notes: String(r.notes || ""),
      submitted_at: String(r.submitted_at),
    }));
  }

  const { data } = await getSupabaseAdmin()
    .from("shift_checklists")
    .select("*")
    .order("shift_date", { ascending: false })
    .order("submitted_at", { ascending: false })
    .limit(limit);
  return (data || []) as ShiftChecklistRecord[];
}

export async function upsertShiftChecklist(input: {
  operatorEmail: string;
  shiftDate: string;
  shift: ShiftName;
  hpChecked: boolean;
  epsonChecked: boolean;
  paperChecked: boolean;
  consumablesChecked: boolean;
  notes: string;
}): Promise<ShiftChecklistRecord> {
  const nowIso = new Date().toISOString();
  const id = crypto.randomUUID();
  if (isLocalMode()) {
    const db = getLocalSqlite();
    const row = db
      .prepare(
        `insert into shift_checklists (id, operator_email, shift_date, shift, hp_checked, epson_checked, paper_checked, consumables_checked, notes, submitted_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         on conflict (operator_email, shift_date, shift) do update set
           hp_checked = excluded.hp_checked,
           epson_checked = excluded.epson_checked,
           paper_checked = excluded.paper_checked,
           consumables_checked = excluded.consumables_checked,
           notes = excluded.notes,
           submitted_at = excluded.submitted_at
         returning *`
      )
      .get(
        id,
        input.operatorEmail.toLowerCase(),
        input.shiftDate,
        input.shift,
        input.hpChecked ? 1 : 0,
        input.epsonChecked ? 1 : 0,
        input.paperChecked ? 1 : 0,
        input.consumablesChecked ? 1 : 0,
        input.notes,
        nowIso
      ) as Record<string, unknown>;
    return {
      id: String(row.id),
      operator_email: String(row.operator_email),
      shift_date: String(row.shift_date),
      shift: row.shift === "night" ? "night" : "morning",
      hp_checked: Boolean(row.hp_checked),
      epson_checked: Boolean(row.epson_checked),
      paper_checked: Boolean(row.paper_checked),
      consumables_checked: Boolean(row.consumables_checked),
      notes: String(row.notes || ""),
      submitted_at: String(row.submitted_at),
    };
  }

  const { data, error } = await getSupabaseAdmin()
    .from("shift_checklists")
    .upsert(
      {
        operator_email: input.operatorEmail.toLowerCase(),
        shift_date: input.shiftDate,
        shift: input.shift,
        hp_checked: input.hpChecked,
        epson_checked: input.epsonChecked,
        paper_checked: input.paperChecked,
        consumables_checked: input.consumablesChecked,
        notes: input.notes,
        submitted_at: nowIso,
      },
      { onConflict: "operator_email,shift_date,shift" }
    )
    .select("*")
    .single();
  if (error || !data) throw new Error(error?.message || "Checklist save failed");
  return data as ShiftChecklistRecord;
}

export async function listPrinterIssues(
  limit = 50
): Promise<PrinterIssueRecord[]> {
  if (isLocalMode()) {
    const rows = getLocalSqlite()
      .prepare(`select * from printer_issues order by created_at desc limit ?`)
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      reported_by: String(r.reported_by),
      printer_id: r.printer_id as PrinterIssueRecord["printer_id"],
      issue_type: r.issue_type as PrinterIssueRecord["issue_type"],
      description: String(r.description),
      status: r.status as PrinterIssueRecord["status"],
      created_at: String(r.created_at),
      resolved_by: r.resolved_by ? String(r.resolved_by) : null,
      resolved_at: r.resolved_at ? String(r.resolved_at) : null,
    }));
  }

  const { data } = await getSupabaseAdmin()
    .from("printer_issues")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data || []) as PrinterIssueRecord[];
}

export async function hasOpenPrinterIssue(
  printerId: PrinterId | "general",
  issueType: PrinterIssueRecord["issue_type"]
): Promise<boolean> {
  if (isLocalMode()) {
    const row = getLocalSqlite()
      .prepare(
        `select 1 from printer_issues
         where printer_id = ? and issue_type = ? and status in ('open', 'acknowledged')
         limit 1`
      )
      .get(printerId, issueType);
    return Boolean(row);
  }

  const { data } = await getSupabaseAdmin()
    .from("printer_issues")
    .select("id")
    .eq("printer_id", printerId)
    .eq("issue_type", issueType)
    .in("status", ["open", "acknowledged"])
    .limit(1);
  return Boolean(data && data.length > 0);
}

export async function createPrinterIssue(input: {
  reportedBy: string;
  printerId: PrinterId | "general";
  issueType: PrinterIssueRecord["issue_type"];
  description: string;
}): Promise<PrinterIssueRecord> {
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  if (isLocalMode()) {
    getLocalSqlite()
      .prepare(
        `insert into printer_issues (id, reported_by, printer_id, issue_type, description, status, created_at)
         values (?, ?, ?, ?, ?, 'open', ?)`
      )
      .run(
        id,
        input.reportedBy.toLowerCase(),
        input.printerId,
        input.issueType,
        input.description,
        nowIso
      );
    return {
      id,
      reported_by: input.reportedBy.toLowerCase(),
      printer_id: input.printerId,
      issue_type: input.issueType,
      description: input.description,
      status: "open",
      created_at: nowIso,
      resolved_by: null,
      resolved_at: null,
    };
  }

  const { data, error } = await getSupabaseAdmin()
    .from("printer_issues")
    .insert({
      reported_by: input.reportedBy.toLowerCase(),
      printer_id: input.printerId,
      issue_type: input.issueType,
      description: input.description,
      status: "open",
    })
    .select("*")
    .single();
  if (error || !data) throw new Error(error?.message || "Issue report failed");
  return data as PrinterIssueRecord;
}

export async function updatePrinterIssueStatus(params: {
  id: string;
  status: "acknowledged" | "resolved";
  actorEmail: string;
}): Promise<PrinterIssueRecord | null> {
  const nowIso = new Date().toISOString();
  const resolvedBy = params.status === "resolved" ? params.actorEmail : null;
  const resolvedAt = params.status === "resolved" ? nowIso : null;

  if (isLocalMode()) {
    const row = getLocalSqlite()
      .prepare(
        `update printer_issues
         set status = ?, resolved_by = coalesce(?, resolved_by), resolved_at = coalesce(?, resolved_at)
         where id = ? returning *`
      )
      .get(params.status, resolvedBy, resolvedAt, params.id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    return {
      id: String(row.id),
      reported_by: String(row.reported_by),
      printer_id: row.printer_id as PrinterIssueRecord["printer_id"],
      issue_type: row.issue_type as PrinterIssueRecord["issue_type"],
      description: String(row.description),
      status: row.status as PrinterIssueRecord["status"],
      created_at: String(row.created_at),
      resolved_by: row.resolved_by ? String(row.resolved_by) : null,
      resolved_at: row.resolved_at ? String(row.resolved_at) : null,
    };
  }

  const { data } = await getSupabaseAdmin()
    .from("printer_issues")
    .update({
      status: params.status,
      ...(resolvedBy ? { resolved_by: resolvedBy, resolved_at: resolvedAt } : {}),
    })
    .eq("id", params.id)
    .select("*")
    .maybeSingle();
  return (data as PrinterIssueRecord | null) ?? null;
}

export async function insertAdminAuditLog(input: {
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  const id = crypto.randomUUID();
  const nowIso = new Date().toISOString();
  if (isLocalMode()) {
    getLocalSqlite()
      .prepare(
        `insert into admin_audit_logs (id, actor_email, actor_role, action, target_type, target_id, details, created_at)
         values (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.actorEmail,
        input.actorRole,
        input.action,
        input.targetType,
        input.targetId ?? null,
        JSON.stringify(input.details ?? {}),
        nowIso
      );
    return;
  }

  await getSupabaseAdmin().from("admin_audit_logs").insert({
    actor_email: input.actorEmail,
    actor_role: input.actorRole,
    action: input.action,
    target_type: input.targetType,
    target_id: input.targetId ?? null,
    details: input.details ?? {},
  });
}

export async function listAdminAuditLogs(
  limit = 50
): Promise<AdminAuditLogRecord[]> {
  if (isLocalMode()) {
    const rows = getLocalSqlite()
      .prepare(`select * from admin_audit_logs order by created_at desc limit ?`)
      .all(limit) as Array<Record<string, unknown>>;
    return rows.map((r) => ({
      id: String(r.id),
      actor_email: String(r.actor_email),
      actor_role: String(r.actor_role),
      action: String(r.action),
      target_type: String(r.target_type),
      target_id: r.target_id ? String(r.target_id) : null,
      details: JSON.parse(String(r.details || "{}")),
      created_at: String(r.created_at),
    }));
  }

  const { data } = await getSupabaseAdmin()
    .from("admin_audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  return (data || []) as AdminAuditLogRecord[];
}
