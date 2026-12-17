import { google } from "googleapis";
import { ALLOWED_EMAIL_DOMAIN, PRINTER_LABELS } from "@/lib/constants";
import { isLocalMode, markJobLoggedToSheet } from "@/lib/db";
import {
  appendLocalPrintLogCsv,
  getLocalSqlite,
  readLocalEmployeesCsv,
} from "@/lib/local-db";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { PrintJobRecord } from "@/types/print";

export interface SheetEmployee {
  email: string;
  name: string;
  employeeId: string;
  active: boolean;
}

const SHEET_CACHE_TTL_MS = 60_000;
let memoryEmployees: Map<string, SheetEmployee> | null = null;
let lastSyncAt = 0;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isAllowedDomainEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  const parts = normalized.split("@");
  return (
    parts.length === 2 &&
    parts[0].length > 0 &&
    parts[1] === ALLOWED_EMAIL_DOMAIN
  );
}

function getSheetsClient() {
  const rawCreds = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  const sheetId = process.env.GOOGLE_SHEETS_ID;
  if (!rawCreds || !sheetId) {
    return null;
  }

  const credentials = JSON.parse(rawCreds);
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  return {
    sheets: google.sheets({ version: "v4", auth }),
    sheetId,
  };
}

function parseBoolCell(val: unknown): boolean {
  const s = String(val ?? "")
    .trim()
    .toLowerCase();
  return s === "true" || s === "yes" || s === "1" || s === "active";
}

/**
 * Loads Employees from Google Sheets (or `.local-data/employees.csv` in LOCAL_MODE
 * when Google Sheets env vars are absent), with 60s cache + DB fallback.
 */
export async function loadEmployeesMap(
  forceRefresh = false
): Promise<Map<string, SheetEmployee>> {
  const now = Date.now();
  if (!forceRefresh && memoryEmployees && now - lastSyncAt < SHEET_CACHE_TTL_MS) {
    return memoryEmployees;
  }

  const client = getSheetsClient();
  const syncedIso = new Date().toISOString();

  if (client) {
    try {
      const res = await client.sheets.spreadsheets.values.get({
        spreadsheetId: client.sheetId,
        range: "Employees!A:D",
      });

      const rows = res.data.values || [];
      const map = new Map<string, SheetEmployee>();
      const upsertRows: Array<{
        email: string;
        name: string;
        employee_id: string;
        active: boolean;
        synced_at: string;
      }> = [];

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const rawEmail = String(row?.[0] ?? "").trim().toLowerCase();
        if (!rawEmail || (i === 0 && rawEmail === "email")) continue;

        const emp: SheetEmployee = {
          email: rawEmail,
          name: String(row?.[1] ?? "").trim(),
          employeeId: String(row?.[2] ?? "").trim(),
          active: parseBoolCell(row?.[3]),
        };
        map.set(rawEmail, emp);
        upsertRows.push({
          email: emp.email,
          name: emp.name,
          employee_id: emp.employeeId,
          active: emp.active,
          synced_at: syncedIso,
        });
      }

      if (upsertRows.length > 0 && !isLocalMode()) {
        await getSupabaseAdmin()
          .from("employees_cache")
          .upsert(upsertRows, { onConflict: "email" });
      }

      memoryEmployees = map;
      lastSyncAt = now;
      return map;
    } catch (err) {
      console.error("Google Sheets sync failed, falling back to cache:", err);
    }
  }

  if (isLocalMode()) {
    const db = getLocalSqlite();
    const csvRows = readLocalEmployeesCsv();
    const map = new Map<string, SheetEmployee>();
    const stmt = db.prepare(
      `insert into employees_cache (email, name, employee_id, active, synced_at)
       values (?, ?, ?, ?, ?)
       on conflict (email) do update set
         name = excluded.name,
         employee_id = excluded.employee_id,
         active = excluded.active,
         synced_at = excluded.synced_at`
    );

    for (const row of csvRows) {
      map.set(row.email, {
        email: row.email,
        name: row.name,
        employeeId: row.employee_id,
        active: row.active,
      });
      stmt.run(row.email, row.name, row.employee_id, row.active ? 1 : 0, syncedIso);
    }

    memoryEmployees = map;
    lastSyncAt = now;
    return map;
  }

  const { data } = await getSupabaseAdmin()
    .from("employees_cache")
    .select("email, name, employee_id, active");

  const fallbackMap = new Map<string, SheetEmployee>();
  for (const row of data || []) {
    fallbackMap.set(row.email.toLowerCase(), {
      email: row.email.toLowerCase(),
      name: row.name || "",
      employeeId: row.employee_id || "",
      active: Boolean(row.active),
    });
  }
  if (fallbackMap.size > 0) {
    memoryEmployees = fallbackMap;
    lastSyncAt = now;
  }
  return fallbackMap;
}

export async function findActiveEmployee(
  email: string
): Promise<SheetEmployee | null> {
  const normalized = normalizeEmail(email);
  if (!isAllowedDomainEmail(normalized)) return null;

  // Always check fresh CSV in local mode so E2E live-revocation tests are instant
  let map = await loadEmployeesMap(isLocalMode());
  let emp = map.get(normalized);

  if (!emp && !isLocalMode()) {
    map = await loadEmployeesMap(true);
    emp = map.get(normalized);
  }

  if (!emp || !emp.active) return null;
  return emp;
}

/**
 * Appends a completed/rejected/failed print job to Google Sheets `PrintLogs`
 * (or `.local-data/print_logs.csv` in LOCAL_MODE).
 */
export async function appendPrintLog(job: PrintJobRecord): Promise<boolean> {
  if (job.logged_to_sheet) return true;
  const client = getSheetsClient();

  if (!client) {
    if (isLocalMode()) {
      appendLocalPrintLogCsv(job);
      await markJobLoggedToSheet(job.id);
      return true;
    }
    return false;
  }

  try {
    const approvalStatus = job.requires_approval
      ? job.status === "rejected"
        ? "REJECTED"
        : "APPROVED"
      : "AUTO";

    const row = [
      new Date(job.completed_at || job.created_at).toISOString(),
      job.id,
      job.employee_email,
      job.employee_id || "",
      job.file_name,
      job.selected_page_count,
      job.copies,
      job.total_print_pages,
      job.color_mode === "color" ? "Color" : "Black & White",
      PRINTER_LABELS[job.target_printer] || job.target_printer,
      job.sides === "double" ? "Double-sided" : "Single-sided",
      approvalStatus,
      job.approved_by || "",
      job.status.toUpperCase(),
    ];

    await client.sheets.spreadsheets.values.append({
      spreadsheetId: client.sheetId,
      range: "PrintLogs!A:N",
      valueInputOption: "USER_ENTERED",
      requestBody: { values: [row] },
    });

    await markJobLoggedToSheet(job.id);
    return true;
  } catch (err) {
    console.error("Failed to append PrintLogs row:", err);
    return false;
  }
}
