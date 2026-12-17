import { NextResponse } from "next/server";
import { EMP_COOKIE_NAME, resolveEmployeeSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const { session, shouldClearCookie } = await resolveEmployeeSession();
  if (shouldClearCookie) {
    const res = NextResponse.json({
      ...session,
      reason: "Your ApplyWizz print access is currently inactive.",
    });
    res.cookies.delete(EMP_COOKIE_NAME);
    return res;
  }

  return NextResponse.json(session);
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(EMP_COOKIE_NAME);
  return res;
}
