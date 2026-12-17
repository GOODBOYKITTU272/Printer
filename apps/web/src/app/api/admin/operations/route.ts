import { NextResponse } from "next/server";
import { resolveAdminActor } from "@/lib/auth";
import {
  listAllEmployees,
  listPrinterIssues,
  listShiftChecklists,
} from "@/lib/db";
import { formatDateInOfficeTz } from "@/lib/reporting-period";

export const dynamic = "force-dynamic";

export async function GET() {
  const actor = await resolveAdminActor();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [checklists, issues, employees] = await Promise.all([
    listShiftChecklists(40),
    listPrinterIssues(50),
    listAllEmployees(),
  ]);

  const operators = employees.filter((e) => e.role === "operator");
  const today = formatDateInOfficeTz();

  return NextResponse.json({
    today,
    operators,
    checklists,
    issues,
  });
}
