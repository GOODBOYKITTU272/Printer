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
  ColorMode,
  JobStatus,
  OrientationMode,
  PrinterHealth,
  PrinterId,
  PrintJobRecord,
  QueueStats,
  SidesMode,
} from "@/types/print";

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
  targetPrinter: PrinterId;
  requiresApproval: boolean;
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
             total_print_pages = ?, color_mode = ?, sides = ?, orientation = ?, target_printer = ?,
             requires_approval = ?, status = ?, expires_at = ?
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
        u.targetPrinter,
        u.requiresApproval ? 1 : 0,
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
      target_printer: u.targetPrinter,
      requires_approval: u.requiresApproval,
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

export async function approvePendingJob(id: string): Promise<PrintJobRecord | null> {
  const approvedAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 120 * 60_000).toISOString();

  if (isLocalMode()) {
    const db = getLocalSqlite();
    const row = db
      .prepare(
        `update print_jobs
         set status = 'queued', approved_by = 'admin', approved_at = ?, expires_at = ?
         where id = ? and status = 'pending_approval'
         returning *`
      )
      .get(approvedAt, expiresAt, id) as Record<string, unknown> | undefined;
    return row ? mapSqliteJob(row) : null;
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("print_jobs")
    .update({
      status: "queued",
      approved_by: "admin",
      approved_at: approvedAt,
      expires_at: expiresAt,
    })
    .eq("id", id)
    .eq("status", "pending_approval")
    .select("*")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as PrintJobRecord | null) ?? null;
}

export async function rejectPendingOrQueuedJob(
  id: string,
  reason: string
): Promise<PrintJobRecord | null> {
  const existing = await findJobById(id);
  if (
    !existing ||
    (existing.status !== "pending_approval" && existing.status !== "queued")
  ) {
    return null;
  }

  await removeStoredObject(existing.storage_path);
  const completedAt = new Date().toISOString();

  if (isLocalMode()) {
    const db = getLocalSqlite();
    const row = db
      .prepare(
        `update print_jobs
         set status = 'rejected', storage_path = null, approved_by = 'admin',
             rejection_reason = ?, completed_at = ?
         where id = ?
         returning *`
      )
      .get(reason, completedAt, id) as Record<string, unknown> | undefined;
    return row ? mapSqliteJob(row) : null;
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("print_jobs")
    .update({
      status: "rejected",
      storage_path: null,
      approved_by: "admin",
      rejection_reason: reason,
      completed_at: completedAt,
    })
    .eq("id", id)
    .select("*")
    .single();
  if (error || !data) throw new Error(error?.message || "Failed to reject job");
  return data as PrintJobRecord;
}

export async function claimNextQueuedJob(
  onlinePrinters: PrinterId[] = ["hp_m208dw", "epson_l8050"]
): Promise<PrintJobRecord | null> {
  if (onlinePrinters.length === 0) return null;

  if (isLocalMode()) {
    const db = getLocalSqlite();
    const placeholders = onlinePrinters.map(() => "?").join(", ");
    db.exec("BEGIN IMMEDIATE");
    try {
      const candidate = db
        .prepare(
          `select id from print_jobs
           where status = 'queued' and target_printer in (${placeholders})
           order by created_at asc limit 1`
        )
        .get(...onlinePrinters) as { id: string } | undefined;
      if (!candidate) {
        db.exec("COMMIT");
        return null;
      }
      const claimed = db
        .prepare(
          `update print_jobs set status = 'printing', claimed_at = ? where id = ? and status = 'queued' returning *`
        )
        .get(new Date().toISOString(), candidate.id) as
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

  // Calibrated hardware throughput: HP M208dw (~28 ppm) vs Epson L8050 (~8 ipm)
  const secPerPage = job.target_printer === "epson_l8050" ? 7.5 : 2.2;
  const overheadPerJob = job.target_printer === "epson_l8050" ? 5 : 4;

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
  created_at?: string;
  updated_at?: string;
}

export async function findEmployeeByEmail(
  email: string
): Promise<EmployeeRecord | null> {
  const cleaned = email.trim().toLowerCase();
  if (isLocalMode()) {
    const row = getLocalSqlite()
      .prepare(`select * from employees where email = ? limit 1`)
      .get(cleaned) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      email: String(row.email),
      name: String(row.name || ""),
      employee_id: String(row.employee_id || ""),
      active: Boolean(row.active),
      created_at: String(row.created_at || ""),
      updated_at: String(row.updated_at || ""),
    };
  }

  const { data } = await getSupabaseAdmin()
    .from("employees")
    .select("*")
    .eq("email", cleaned)
    .maybeSingle();
  return (data as EmployeeRecord | null) ?? null;
}

export async function listAllEmployees(): Promise<EmployeeRecord[]> {
  if (isLocalMode()) {
    const rows = getLocalSqlite()
      .prepare(`select * from employees order by email asc`)
      .all() as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      email: String(row.email),
      name: String(row.name || ""),
      employee_id: String(row.employee_id || ""),
      active: Boolean(row.active),
      created_at: String(row.created_at || ""),
      updated_at: String(row.updated_at || ""),
    }));
  }

  const { data } = await getSupabaseAdmin()
    .from("employees")
    .select("*")
    .order("email", { ascending: true });
  return (data || []) as EmployeeRecord[];
}

export async function upsertEmployeesList(
  items: Array<{
    email: string;
    name?: string;
    employeeId?: string;
    active?: boolean;
  }>
): Promise<number> {
  if (items.length === 0) return 0;
  const nowIso = new Date().toISOString();

  if (isLocalMode()) {
    const db = getLocalSqlite();
    const stmt = db.prepare(
      `insert into employees (email, name, employee_id, active, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?)
       on conflict (email) do update set
         name = excluded.name,
         employee_id = excluded.employee_id,
         active = excluded.active,
         updated_at = excluded.updated_at`
    );
    for (const item of items) {
      stmt.run(
        item.email.trim().toLowerCase(),
        (item.name || "").trim(),
        (item.employeeId || "").trim(),
        item.active === false ? 0 : 1,
        nowIso,
        nowIso
      );
    }
    return items.length;
  }

  const rows = items.map((item) => ({
    email: item.email.trim().toLowerCase(),
    name: (item.name || "").trim(),
    employee_id: (item.employeeId || "").trim(),
    active: item.active !== false,
    updated_at: nowIso,
  }));

  const { error } = await getSupabaseAdmin()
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
    if (!row) return null;
    return {
      email: String(row.email),
      name: String(row.name || ""),
      employee_id: String(row.employee_id || ""),
      active: Boolean(row.active),
    };
  }

  const { data, error } = await getSupabaseAdmin()
    .from("employees")
    .update({ active, updated_at: nowIso })
    .eq("email", cleaned)
    .select("*")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as EmployeeRecord | null) ?? null;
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
  const errMsg =
    params.status === "failed"
      ? params.errorMessage || "Printing failed on Windows spooler."
      : null;

  if (isLocalMode()) {
    const db = getLocalSqlite();
    const row = db
      .prepare(
        `update print_jobs
         set status = ?, storage_path = ?, windows_job_id = ?, confirmed_pages = ?,
             error_message = ?, completed_at = ?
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
        params.id
      ) as Record<string, unknown> | undefined;
    return row ? mapSqliteJob(row) : null;
  }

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
    })
    .eq("id", params.id)
    .select("*")
    .single();
  if (error || !data) throw new Error(error?.message || "Complete failed");
  return data as PrintJobRecord;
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
}): Promise<string> {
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
    return nowIso;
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
  return nowIso;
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
