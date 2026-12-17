import { NextResponse } from "next/server";
import { resolveAdminActor } from "@/lib/auth";
import { listQueueAndActiveJobs } from "@/lib/db";
import { getSystemStatus } from "@/lib/system-status";

export const dynamic = "force-dynamic";

export async function GET() {
  const actor = await resolveAdminActor();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [jobs, systemStatus] = await Promise.all([
    listQueueAndActiveJobs(),
    getSystemStatus(),
  ]);

  return NextResponse.json({ jobs, systemStatus });
}
