import crypto from "crypto";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { requireEnv } from "@/lib/env";
import { getRoleCapabilities } from "@/lib/permissions";
import { findActiveEmployee } from "@/lib/sheets";
import type { EmployeeRole, EmployeeSessionInfo } from "@/types/print";

export const EMP_COOKIE_NAME = "aw_emp_session";
export const ADMIN_COOKIE_NAME = "aw_admin_session";
const THIRTY_DAYS_SECONDS = 60 * 60 * 24 * 30;
const TWELVE_HOURS_SECONDS = 60 * 60 * 12;

function getJwtKey(): Uint8Array {
  return new TextEncoder().encode(requireEnv("JWT_SECRET"));
}

export function hashOtp(email: string, otp: string): string {
  return crypto
    .createHmac("sha256", requireEnv("JWT_SECRET"))
    .update(`${email.toLowerCase()}:${otp}`)
    .digest("hex");
}

export function generateNumericOtp(): string {
  const num = crypto.randomInt(100000, 1000000);
  return String(num);
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function signEmployeeCookie(email: string): Promise<string> {
  return new SignJWT({ email: email.toLowerCase(), role: "employee" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${THIRTY_DAYS_SECONDS}s`)
    .sign(getJwtKey());
}

export async function readEmployeeCookieEmail(): Promise<string | null> {
  try {
    const store = await cookies();
    const token = store.get(EMP_COOKIE_NAME)?.value;
    if (!token) return null;
    const { payload } = await jwtVerify(token, getJwtKey());
    if (payload.role !== "employee" || typeof payload.email !== "string") {
      return null;
    }
    return payload.email.toLowerCase();
  } catch {
    return null;
  }
}

export const ANONYMOUS_EMPLOYEE_SESSION: EmployeeSessionInfo = {
  authenticated: false,
  email: null,
  name: null,
  employeeId: null,
  role: "user",
  designation: null,
  shift: null,
  unlimitedPrinting: false,
  canAccessAdmin: false,
  canAccessOperator: false,
};

/**
 * Validates the signed employee session cookie against active employee records.
 */
export async function resolveEmployeeSession(): Promise<{
  session: EmployeeSessionInfo;
  shouldClearCookie: boolean;
}> {
  const email = await readEmployeeCookieEmail();
  if (!email) {
    return { session: ANONYMOUS_EMPLOYEE_SESSION, shouldClearCookie: false };
  }

  const emp = await findActiveEmployee(email);
  if (!emp) {
    return { session: ANONYMOUS_EMPLOYEE_SESSION, shouldClearCookie: true };
  }

  const caps = getRoleCapabilities(emp.role);

  return {
    session: {
      authenticated: true,
      email: emp.email,
      name: emp.name,
      employeeId: emp.employeeId,
      role: emp.role,
      designation: emp.designation,
      shift: emp.shift,
      unlimitedPrinting: caps.unlimitedPrinting,
      canAccessAdmin: caps.canAccessAdmin,
      canAccessOperator: caps.canSubmitChecklist,
    },
    shouldClearCookie: false,
  };
}

export async function signAdminCookie(): Promise<string> {
  return new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${TWELVE_HOURS_SECONDS}s`)
    .sign(getJwtKey());
}

export interface VerifiedActor {
  email: string;
  name: string;
  role: EmployeeRole;
}

export async function resolveAdminActor(): Promise<VerifiedActor | null> {
  const empEmail = await readEmployeeCookieEmail();
  if (empEmail) {
    const emp = await findActiveEmployee(empEmail);
    if (emp && getRoleCapabilities(emp.role).canAccessAdmin) {
      return { email: emp.email, name: emp.name, role: emp.role };
    }
  }

  try {
    const store = await cookies();
    const token = store.get(ADMIN_COOKIE_NAME)?.value;
    if (!token) return null;
    const { payload } = await jwtVerify(token, getJwtKey());
    if (payload.role === "admin") {
      return {
        email: "admin@applywizz.ai",
        name: "ApplyWizz Admin",
        role: "super_admin",
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function resolveOperatorActor(): Promise<VerifiedActor | null> {
  const empEmail = await readEmployeeCookieEmail();
  if (!empEmail) return null;
  const emp = await findActiveEmployee(empEmail);
  if (!emp || !getRoleCapabilities(emp.role).canSubmitChecklist) return null;
  return { email: emp.email, name: emp.name, role: emp.role };
}

export async function isAdminAuthenticated(): Promise<boolean> {
  return Boolean(await resolveAdminActor());
}

export function verifyBearerSecret(req: Request, envName: string): boolean {
  const expected = process.env[envName];
  if (!expected) return false;
  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) return false;
  const token = authHeader.slice(7).trim();
  return timingSafeEqualStr(token, expected);
}

export const EMPLOYEE_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: THIRTY_DAYS_SECONDS,
};

export const ADMIN_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: TWELVE_HOURS_SECONDS,
};
