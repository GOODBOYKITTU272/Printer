import crypto from "crypto";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { requireEnv } from "@/lib/env";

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

export async function signAdminCookie(): Promise<string> {
  return new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${TWELVE_HOURS_SECONDS}s`)
    .sign(getJwtKey());
}

export async function isAdminAuthenticated(): Promise<boolean> {
  try {
    const store = await cookies();
    const token = store.get(ADMIN_COOKIE_NAME)?.value;
    if (!token) return false;
    const { payload } = await jwtVerify(token, getJwtKey());
    return payload.role === "admin";
  } catch {
    return false;
  }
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
