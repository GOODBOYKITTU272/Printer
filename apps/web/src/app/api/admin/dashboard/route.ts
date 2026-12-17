import { NextResponse } from "next/server";
import { resolveAdminActor } from "@/lib/auth";
import { getAdminDashboardLists } from "@/lib/db";
import { failTimedOutPrintingJobs, getSystemStatus } from "@/lib/system-status";

export const dynamic = "force-dynamic";

export async function GET() {
  const actor = await resolveAdminActor();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    await failTimedOutPrintingJobs();
    const [{ pendingApprovals, recentJobs }, systemStatus] = await Promise.all([
      getAdminDashboardLists(),
      getSystemStatus(),
    ]);

    return NextResponse.json({
      actor,
      pendingApprovals,
      recentJobs,
      systemStatus,
    });
  } catch (err) {
    console.error("GET /api/admin/dashboard error:", err);
    return NextResponse.json(
      { error: "Failed to load admin dashboard." },
      { status: 500 }
    );
  }
}
