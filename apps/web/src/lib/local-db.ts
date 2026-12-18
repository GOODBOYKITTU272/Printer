import crypto from "crypto";
import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";
import {
  DEFAULT_APPROVAL_PAGE_THRESHOLD,
  MAX_FILE_BYTES,
  PRINTER_LABELS,
} from "@/lib/constants";
import { requireEnv } from "@/lib/env";
import type { PrinterHealth, PrintJobRecord } from "@/types/print";

export interface LocalEmployeeRow {
  email: string;
  name: string;
  employee_id: string;
  active: boolean;
}

const DATA_DIR = path.resolve(process.cwd(), ".local-data");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
const DB_PATH = path.join(DATA_DIR, "applywizz_print.sqlite");
const EMPLOYEES_CSV_PATH = path.join(DATA_DIR, "employees.csv");
const PRINT_LOGS_CSV_PATH = path.join(DATA_DIR, "print_logs.csv");
const LAST_OTP_PATH = path.join(DATA_DIR, "last_otp.json");

let sqliteDb: DatabaseSync | null = null;

function ensureLocalDirs() {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  if (!fs.existsSync(EMPLOYEES_CSV_PATH)) {
    fs.writeFileSync(
      EMPLOYEES_CSV_PATH,
      [
        "Email,Name,Employee_ID,Active",
        "alex@applywizz.ai,Alex Sharma,AW-101,TRUE",
        "priya@applywizz.ai,Priya Nair,AW-102,TRUE",
        "former@applywizz.ai,Former Staff,AW-099,FALSE",
      ].join("\n") + "\n",
      "utf8"
    );
  }
  if (!fs.existsSync(PRINT_LOGS_CSV_PATH)) {
    fs.writeFileSync(
      PRINT_LOGS_CSV_PATH,
      "Timestamp,Job_ID,Email,Employee_ID,File_Name,Selected_Pages,Copies,Total_Print_Pages,Color_Mode,Printer,Sides,Approval_Status,Approved_By,Print_Status\n",
      "utf8"
    );
  }
}

export function getLocalSqlite(): DatabaseSync {
  if (sqliteDb) return sqliteDb;
  ensureLocalDirs();
  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;

    create table if not exists print_jobs (
      id text primary key,
      idempotency_key text unique,
      employee_email text not null,
      employee_id text,
      employee_name text,
      file_name text not null,
      storage_path text,
      file_mime text not null,
      file_size_bytes integer not null,
      source_page_count integer not null,
      page_range text not null default 'all',
      selected_page_count integer not null,
      copies integer not null default 1,
      total_print_pages integer not null,
      color_mode text not null,
      sides text not null,
      orientation text not null default 'portrait',
      pages_per_sheet integer not null default 1,
      margins text not null default 'default',
      scale_mode text not null default 'fit',
      scale_percent integer not null default 100,
      duplex_edge text not null default 'long',
      collate_copies integer not null default 1,
      reverse_order integer not null default 0,
      detected_paper_size text,
      target_printer text not null,
      requires_approval integer not null default 0,
      approved_by text,
      approved_at text,
      rejection_reason text,
      request_reason text,
      decision_by text,
      decision_at text,
      decision_type text,
      sheet_count integer,
      estimated_cost_paise integer,
      status text not null,
      windows_job_id text,
      confirmed_pages integer,
      error_message text,
      logged_to_sheet integer not null default 0,
      created_at text not null,
      claimed_at text,
      completed_at text,
      expires_at text not null,
      check (target_printer <> 'epson_l8050' or sides = 'single')
    );

    create table if not exists otp_challenges (
      id text primary key,
      email text not null,
      otp_hash text not null,
      attempts integer not null default 0,
      expires_at text not null,
      used_at text,
      created_at text not null
    );

    create table if not exists agent_state (
      agent_id text primary key,
      pc_name text,
      last_seen_at text not null,
      hp_status text not null default '{}',
      epson_status text not null default '{}',
      bw_fallback_to_epson integer not null default 0,
      approval_page_threshold integer not null default 10,
      updated_at text not null
    );

    create table if not exists employees (
      email text primary key,
      name text not null default '',
      employee_id text not null default '',
      active integer not null default 1,
      role text not null default 'user',
      designation text not null default 'Employee',
      department text not null default 'General',
      shift text,
      reports_to text,
      created_at text not null,
      updated_at text not null
    );

    create table if not exists shift_checklists (
      id text primary key,
      operator_email text not null,
      shift_date text not null,
      shift text not null,
      hp_checked integer not null default 0,
      epson_checked integer not null default 0,
      paper_checked integer not null default 0,
      consumables_checked integer not null default 0,
      notes text not null default '',
      submitted_at text not null,
      unique (operator_email, shift_date, shift)
    );

    create table if not exists printer_issues (
      id text primary key,
      reported_by text not null,
      printer_id text not null,
      issue_type text not null,
      description text not null,
      status text not null default 'open',
      created_at text not null,
      resolved_by text,
      resolved_at text
    );

    create table if not exists admin_audit_logs (
      id text primary key,
      actor_email text not null,
      actor_role text not null,
      action text not null,
      target_type text not null,
      target_id text,
      details text not null default '{}',
      created_at text not null
    );

    create table if not exists print_settings (
      id integer primary key check (id = 1),
      bw_cost_paise integer not null default 75,
      color_cost_paise integer not null default 350,
      paper_sheet_paise integer not null default 40,
      updated_by text,
      updated_at text not null
    );

    create table if not exists employees_cache (
      email text primary key,
      name text,
      employee_id text,
      active integer not null default 0,
      synced_at text not null
    );

    create index if not exists idx_local_jobs_status_created
      on print_jobs (status, created_at asc);
    create index if not exists idx_local_jobs_email_created
      on print_jobs (employee_email, created_at desc);
    create index if not exists idx_local_otp_email_created
      on otp_challenges (email, created_at desc);
  `);

  const jobCols = db.prepare(`pragma table_info(print_jobs)`).all() as Array<{
    name: string;
  }>;
  if (!jobCols.some((c) => c.name === "orientation")) {
    db.exec(
      `alter table print_jobs add column orientation text not null default 'portrait'`
    );
  }
  const extraJobCols: Array<[string, string]> = [
    ["request_reason", "text"],
    ["decision_by", "text"],
    ["decision_at", "text"],
    ["decision_type", "text"],
    ["sheet_count", "integer"],
    ["estimated_cost_paise", "integer"],
    ["pages_per_sheet", "integer not null default 1"],
    ["margins", "text not null default 'default'"],
    ["scale_mode", "text not null default 'fit'"],
    ["scale_percent", "integer not null default 100"],
    ["duplex_edge", "text not null default 'long'"],
    ["collate_copies", "integer not null default 1"],
    ["reverse_order", "integer not null default 0"],
    ["detected_paper_size", "text"],
  ];
  for (const [col, def] of extraJobCols) {
    if (!jobCols.some((c) => c.name === col)) {
      db.exec(`alter table print_jobs add column ${col} ${def}`);
    }
  }

  const empCols = db.prepare(`pragma table_info(employees)`).all() as Array<{
    name: string;
  }>;
  const extraEmpCols: Array<[string, string]> = [
    ["role", "text not null default 'user'"],
    ["designation", "text not null default 'Employee'"],
    ["department", "text not null default 'General'"],
    ["shift", "text"],
    ["reports_to", "text"],
  ];
  for (const [col, def] of extraEmpCols) {
    if (!empCols.some((c) => c.name === col)) {
      db.exec(`alter table employees add column ${col} ${def}`);
    }
  }

  db.prepare(
    `insert or ignore into print_settings (id, bw_cost_paise, color_cost_paise, paper_sheet_paise, updated_at)
     values (1, 75, 350, 40, ?)`
  ).run(new Date().toISOString());

  // Seed default local employees once if employees table is empty
  const cntRow = db.prepare(`select count(*) as cnt from employees`).get() as {
    cnt: number;
  };
  if (Number(cntRow?.cnt ?? 0) === 0) {
    const nowIso = new Date().toISOString();
    const seedStmt = db.prepare(
      `insert or ignore into employees (email, name, employee_id, active, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?)`
    );
    for (const emp of readLocalEmployeesCsv()) {
      seedStmt.run(
        emp.email,
        emp.name,
        emp.employee_id,
        emp.active ? 1 : 0,
        nowIso,
        nowIso
      );
    }
    const leadershipSeed: Array<[string, string, string, string, string, string, string | null, string | null]> = [
      ["shyam@applywizz.ai", "Shyam", "AW-001", "super_admin", "CEO", "Leadership", null, null],
      ["jagan@applywizz.ai", "Jagan", "AW-002", "super_admin", "CBO", "Leadership", null, null],
      ["ramakrishna@applywizz.ai", "Rama Krishna", "AW-003", "super_admin", "COO", "Leadership", null, null],
      ["manishareddy@applywizz.ai", "Manisha", "AW-004", "operations_admin", "HR Coordinator", "Operations", null, null],
      ["ranjithkumar@applywizz.ai", "Ranjith Kumar", "AW-005", "operator", "Morning Office Assistant", "Office Operations", "morning", "manishareddy@applywizz.ai"],
      ["raju.devulapally@applywizz.ai", "Raju Devulapally", "AW-006", "operator", "Night Office Assistant", "Office Operations", "night", "manishareddy@applywizz.ai"],
    ];
    const roleSeedStmt = db.prepare(
      `insert or ignore into employees (email, name, employee_id, active, role, designation, department, shift, reports_to, created_at, updated_at)
       values (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const [email, name, empId, role, desig, dept, shift, reportsTo] of leadershipSeed) {
      roleSeedStmt.run(email, name, empId, role, desig, dept, shift, reportsTo, nowIso, nowIso);
    }
  }

  sqliteDb = db;
  return db;
}

export function mapSqliteJob(row: Record<string, unknown>): PrintJobRecord {
  return {
    id: String(row.id),
    idempotency_key: row.idempotency_key ? String(row.idempotency_key) : null,
    employee_email: String(row.employee_email),
    employee_id: row.employee_id ? String(row.employee_id) : null,
    employee_name: row.employee_name ? String(row.employee_name) : null,
    file_name: String(row.file_name),
    storage_path: row.storage_path ? String(row.storage_path) : null,
    file_mime: String(row.file_mime),
    file_size_bytes: Number(row.file_size_bytes),
    source_page_count: Number(row.source_page_count),
    page_range: String(row.page_range),
    selected_page_count: Number(row.selected_page_count),
    copies: Number(row.copies),
    total_print_pages: Number(row.total_print_pages),
    color_mode: row.color_mode as "bw" | "color",
    sides: row.sides as "single" | "double",
    orientation:
      row.orientation === "landscape" ? "landscape" : "portrait",
    pages_per_sheet:
      Number(row.pages_per_sheet) === 2
        ? 2
        : Number(row.pages_per_sheet) === 4
          ? 4
          : 1,
    margins:
      row.margins === "minimum" || row.margins === "none"
        ? row.margins
        : "default",
    scale_mode:
      row.scale_mode === "shrink" ||
      row.scale_mode === "actual" ||
      row.scale_mode === "custom"
        ? row.scale_mode
        : "fit",
    scale_percent: Number.isFinite(Number(row.scale_percent))
      ? Math.min(200, Math.max(50, Number(row.scale_percent)))
      : 100,
    duplex_edge: row.duplex_edge === "short" ? "short" : "long",
    collate_copies:
      row.collate_copies === undefined || row.collate_copies === null
        ? true
        : Boolean(row.collate_copies),
    reverse_order: Boolean(row.reverse_order),
    detected_paper_size: row.detected_paper_size
      ? String(row.detected_paper_size)
      : null,
    target_printer: row.target_printer as "hp_m208dw" | "epson_l8050",
    requires_approval: Boolean(row.requires_approval),
    approved_by: row.approved_by ? String(row.approved_by) : null,
    approved_at: row.approved_at ? String(row.approved_at) : null,
    rejection_reason: row.rejection_reason ? String(row.rejection_reason) : null,
    request_reason: row.request_reason ? String(row.request_reason) : null,
    decision_by: row.decision_by ? String(row.decision_by) : null,
    decision_at: row.decision_at ? String(row.decision_at) : null,
    decision_type:
      row.decision_type === "approved" ||
      row.decision_type === "rejected" ||
      row.decision_type === "cancelled"
        ? row.decision_type
        : null,
    sheet_count:
      row.sheet_count !== null && row.sheet_count !== undefined
        ? Number(row.sheet_count)
        : null,
    estimated_cost_paise:
      row.estimated_cost_paise !== null && row.estimated_cost_paise !== undefined
        ? Number(row.estimated_cost_paise)
        : null,
    status: row.status as PrintJobRecord["status"],
    windows_job_id: row.windows_job_id ? String(row.windows_job_id) : null,
    confirmed_pages:
      row.confirmed_pages !== null && row.confirmed_pages !== undefined
        ? Number(row.confirmed_pages)
        : null,
    error_message: row.error_message ? String(row.error_message) : null,
    logged_to_sheet: Boolean(row.logged_to_sheet),
    created_at: String(row.created_at),
    claimed_at: row.claimed_at ? String(row.claimed_at) : null,
    completed_at: row.completed_at ? String(row.completed_at) : null,
    expires_at: String(row.expires_at),
  };
}

export function signLocalStorageToken(
  storagePath: string,
  op: "put" | "get",
  expMs: number
): string {
  const secret = requireEnv("JWT_SECRET");
  return crypto
    .createHmac("sha256", secret)
    .update(`${op}:${storagePath}:${expMs}`)
    .digest("hex");
}

export function verifyLocalStorageToken(
  storagePath: string,
  op: "put" | "get",
  expStr: string,
  sig: string
): boolean {
  const expMs = Number(expStr);
  if (!Number.isFinite(expMs) || Date.now() > expMs) return false;
  const expected = signLocalStorageToken(storagePath, op, expMs);
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function resolveLocalUploadPath(storagePath: string): string {
  ensureLocalDirs();
  const normalized = storagePath.replace(/^\/+/, "");
  const full = path.resolve(UPLOADS_DIR, normalized);
  if (!full.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error("Invalid local storage path");
  }
  return full;
}

export function writeLocalUploadedBytes(storagePath: string, bytes: Uint8Array) {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_FILE_BYTES) {
    throw new Error("Invalid upload size");
  }
  const dest = resolveLocalUploadPath(storagePath);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, bytes);
}

export function readLocalUploadedBytes(storagePath: string): Uint8Array | null {
  const target = resolveLocalUploadPath(storagePath);
  if (!fs.existsSync(target)) return null;
  return fs.readFileSync(target);
}

export function deleteLocalUploadedFile(storagePath: string | null) {
  if (!storagePath) return;
  try {
    const target = resolveLocalUploadPath(storagePath);
    if (fs.existsSync(target)) {
      fs.unlinkSync(target);
    }
  } catch (err) {
    console.error("Failed to delete local upload:", err);
  }
}

export function readLocalEmployeesCsv(): LocalEmployeeRow[] {
  ensureLocalDirs();
  const raw = fs.readFileSync(EMPLOYEES_CSV_PATH, "utf8");
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const out: LocalEmployeeRow[] = [];

  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(",").map((c) => c.trim());
    const email = (cols[0] || "").toLowerCase();
    if (!email || (i === 0 && email === "email")) continue;
    const activeRaw = (cols[3] || "").toLowerCase();
    out.push({
      email,
      name: cols[1] || "",
      employee_id: cols[2] || "",
      active:
        activeRaw === "true" ||
        activeRaw === "yes" ||
        activeRaw === "1" ||
        activeRaw === "active",
    });
  }
  return out;
}

export function appendLocalPrintLogCsv(job: PrintJobRecord) {
  ensureLocalDirs();
  const approvalStatus = job.requires_approval
    ? job.status === "rejected"
      ? "REJECTED"
      : "APPROVED"
    : "AUTO";

  const fields = [
    new Date(job.completed_at || job.created_at).toISOString(),
    job.id,
    job.employee_email,
    job.employee_id || "",
    job.file_name.replace(/,/g, " "),
    String(job.selected_page_count),
    String(job.copies),
    String(job.total_print_pages),
    job.color_mode === "color" ? "Color" : "Black & White",
    PRINTER_LABELS[job.target_printer] || job.target_printer,
    job.sides === "double" ? "Double-sided" : "Single-sided",
    approvalStatus,
    job.approved_by || "",
    job.status.toUpperCase(),
  ];
  fs.appendFileSync(PRINT_LOGS_CSV_PATH, fields.join(",") + "\n", "utf8");
}

export function recordLocalOtp(email: string, otp: string) {
  ensureLocalDirs();
  fs.writeFileSync(
    LAST_OTP_PATH,
    JSON.stringify({ email, otp, createdAt: new Date().toISOString() }),
    "utf8"
  );
}

const OUTBOX_PATH = path.join(DATA_DIR, "email_outbox.json");

export interface OutboxEmailRecord {
  to: string;
  subject: string;
  kind: "otp" | "print_ready" | "print_issue" | "admin_alert" | "printer_alert";
  sentAt: string;
  ctaHref?: string;
}

export function recordLocalEmailOutbox(entry: OutboxEmailRecord) {
  ensureLocalDirs();
  const existing = readLocalEmailOutbox();
  existing.unshift(entry);
  fs.writeFileSync(
    OUTBOX_PATH,
    JSON.stringify(existing.slice(0, 50), null, 2),
    "utf8"
  );
}

export function readLocalEmailOutbox(): OutboxEmailRecord[] {
  if (!fs.existsSync(OUTBOX_PATH)) return [];
  try {
    return JSON.parse(fs.readFileSync(OUTBOX_PATH, "utf8"));
  } catch {
    return [];
  }
}

export function readLastLocalOtp(): {
  email: string;
  otp: string;
  createdAt: string;
} | null {
  if (!fs.existsSync(LAST_OTP_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(LAST_OTP_PATH, "utf8"));
  } catch {
    return null;
  }
}

export function getLocalDefaultAgentRow() {
  return {
    agent_id: "office-its-win01",
    pc_name: null as string | null,
    last_seen_at: new Date(0).toISOString(),
    hp_status: {
      online: false,
      status: "unknown",
      detail: "Waiting for office Windows Print Agent",
    } as PrinterHealth,
    epson_status: {
      online: false,
      status: "unknown",
      detail: "Waiting for office Windows Print Agent",
    } as PrinterHealth,
    bw_fallback_to_epson: false,
    approval_page_threshold: DEFAULT_APPROVAL_PAGE_THRESHOLD,
  };
}
