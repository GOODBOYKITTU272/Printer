import { NextResponse } from "next/server";
import { resolveAdminActor } from "@/lib/auth";
import { PRINTER_LABELS } from "@/lib/constants";
import { listJobsForAnalytics } from "@/lib/db";
import { getReportingBounds } from "@/lib/reporting-period";

export const dynamic = "force-dynamic";

function csvEscape(val: unknown): string {
  const s = String(val ?? "").replace(/"/g, '""');
  return `"${s}"`;
}

export async function GET(req: Request) {
  const actor = await resolveAdminActor();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const bounds = getReportingBounds({
    range: url.searchParams.get("range") || "all",
    startDate: url.searchParams.get("start"),
    endDate: url.searchParams.get("end"),
  });

  const allJobs = await listJobsForAnalytics(bounds.startIso, bounds.endIso);
  const jobs = allJobs.filter((job) => {
    const ts = job.completed_at || job.created_at;
    if (bounds.startIso && ts < bounds.startIso) return false;
    if (bounds.endIso && ts > bounds.endIso) return false;
    return true;
  });
  const header = [
    "Timestamp",
    "Job_ID",
    "Email",
    "Name",
    "Employee_ID",
    "File_Name",
    "Selected_Pages",
    "Copies",
    "Total_Print_Pages",
    "Mode",
    "Printer",
    "Sides",
    "Status",
    "Error_Or_Reason",
  ].join(",");

  const lines = jobs.map((job) =>
    [
      job.completed_at || job.created_at,
      job.id,
      job.employee_email,
      job.employee_name || "",
      job.employee_id || "",
      job.file_name,
      job.selected_page_count,
      job.copies,
      job.total_print_pages,
      job.color_mode === "color" ? "Color" : "Black & White",
      PRINTER_LABELS[job.target_printer] || job.target_printer,
      job.sides,
      job.status,
      job.rejection_reason || job.error_message || "",
    ]
      .map(csvEscape)
      .join(",")
  );

  const csv = [header, ...lines].join("\n");
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="applywizz-print-logs.csv"',
    },
  });
}
