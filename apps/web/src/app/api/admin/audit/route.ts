import { NextResponse } from "next/server";
import { resolveAdminActor } from "@/lib/auth";
import { listAdminAuditLogs } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const actor = await resolveAdminActor();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const logs = await listAdminAuditLogs(60);
  return NextResponse.json({ logs });
}
