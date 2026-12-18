import { NextResponse } from "next/server";
import { readEmployeeCookieEmail } from "@/lib/auth";
import { cancelPendingJobByEmployee } from "@/lib/db";
import { findActiveEmployee } from "@/lib/sheets";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const email = await readEmployeeCookieEmail();
  if (!email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const employee = await findActiveEmployee(email);
  if (!employee) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const cancelled = await cancelPendingJobByEmployee(id, employee.email);
  if (!cancelled) {
    return NextResponse.json(
      { error: "Request cannot be cancelled (already processed)." },
      { status: 404 }
    );
  }

  return NextResponse.json({
    ok: true,
    job: {
      id: cancelled.id,
      status: cancelled.status,
      rejectionReason: cancelled.rejection_reason,
    },
  });
}
