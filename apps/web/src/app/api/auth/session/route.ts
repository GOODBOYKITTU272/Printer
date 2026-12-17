import { NextResponse } from "next/server";
import { EMP_COOKIE_NAME, readEmployeeCookieEmail } from "@/lib/auth";
import { findActiveEmployee } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export async function GET() {
  const email = await readEmployeeCookieEmail();
  if (!email) {
    return NextResponse.json({
      authenticated: false,
      email: null,
      name: null,
      employeeId: null,
    });
  }

  const emp = await findActiveEmployee(email);
  if (!emp) {
    const res = NextResponse.json({
      authenticated: false,
      email: null,
      name: null,
      employeeId: null,
      reason: "Your ApplyWizz print access is currently inactive.",
    });
    res.cookies.delete(EMP_COOKIE_NAME);
    return res;
  }

  return NextResponse.json({
    authenticated: true,
    email: emp.email,
    name: emp.name,
    employeeId: emp.employeeId,
  });
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(EMP_COOKIE_NAME);
  return res;
}
