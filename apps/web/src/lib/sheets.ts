import { ALLOWED_EMAIL_DOMAIN } from "@/lib/constants";
import {
  findEmployeeByEmail,
  isLocalMode,
  markJobLoggedToSheet,
} from "@/lib/db";
import { appendLocalPrintLogCsv } from "@/lib/local-db";
import type { PrintJobRecord } from "@/types/print";

export interface SheetEmployee {
  email: string;
  name: string;
  employeeId: string;
  active: boolean;
}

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

/**
 * Validates employee against Supabase `employees` table (or SQLite `employees` in LOCAL_MODE).
 */
export async function findActiveEmployee(
  email: string
): Promise<SheetEmployee | null> {
  const normalized = normalizeEmail(email);
  if (!isAllowedDomainEmail(normalized)) return null;

  const emp = await findEmployeeByEmail(normalized);
  if (!emp || !emp.active) return null;

  return {
    email: emp.email,
    name: emp.name,
    employeeId: emp.employee_id,
    active: emp.active,
  };
}

/**
 * Marks job logged in Supabase `print_jobs` (and writes CSV log in LOCAL_MODE).
 */
export async function appendPrintLog(job: PrintJobRecord): Promise<boolean> {
  if (job.logged_to_sheet) return true;
  if (isLocalMode()) {
    appendLocalPrintLogCsv(job);
  }
  await markJobLoggedToSheet(job.id);
  return true;
}
