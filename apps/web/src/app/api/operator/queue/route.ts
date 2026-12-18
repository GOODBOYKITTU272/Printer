import { NextResponse } from "next/server";
import { resolveAdminActor, resolveOperatorActor } from "@/lib/auth";
import { getAdminDashboardLists } from "@/lib/db";
import { canApprovePageCount } from "@/lib/permissions";
import { getSystemStatus } from "@/lib/system-status";

export const dynamic = "force-dynamic";

export async function GET() {
  const actor = (await resolveOperatorActor()) || (await resolveAdminActor());
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [dashboard, systemStatus] = await Promise.all([
    getAdminDashboardLists(),
    getSystemStatus(),
  ]);

  // Operators see only pending approval metadata (never normal employees' private job history or spend)
  const pendingApprovals = dashboard.pendingApprovals.map((j) => ({
    id: j.id,
    employeeEmail: j.employee_email,
    employeeName: j.employee_name,
    fileName: j.file_name,
    totalPrintPages: j.total_print_pages,
    copies: j.copies,
    selectedPageCount: j.selected_page_count,
    colorMode: j.color_mode,
    sides: j.sides,
    targetPrinter: j.target_printer,
    requestReason: j.request_reason,
    createdAt: j.created_at,
    canApprove: canApprovePageCount(actor.role, j.total_print_pages),
  }));

  return NextResponse.json({
    systemStatus,
    pendingApprovals,
  });
}
