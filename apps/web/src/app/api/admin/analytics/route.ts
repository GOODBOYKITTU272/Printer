import { NextResponse } from "next/server";
import { buildAnalyticsSummary } from "@/lib/analytics";
import { resolveAdminActor } from "@/lib/auth";
import {
  getCostSettings,
  listAllEmployees,
  listJobsForAnalytics,
} from "@/lib/db";
import { getReportingBounds } from "@/lib/reporting-period";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const actor = await resolveAdminActor();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const bounds = getReportingBounds({
    range: url.searchParams.get("range"),
    startDate: url.searchParams.get("start"),
    endDate: url.searchParams.get("end"),
  });

  const [jobs, employees, costRates] = await Promise.all([
    listJobsForAnalytics(bounds.startIso, bounds.endIso),
    listAllEmployees(),
    getCostSettings(),
  ]);

  const analytics = buildAnalyticsSummary({
    jobs,
    employees: employees.map((e) => ({
      email: e.email,
      name: e.name,
      role: e.role,
      designation: e.designation,
    })),
    bounds,
    rates: costRates,
  });

  return NextResponse.json({
    bounds,
    costRates,
    analytics,
    actor,
  });
}
