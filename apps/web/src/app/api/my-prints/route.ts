import { NextResponse } from "next/server";
import { EMP_COOKIE_NAME, readEmployeeCookieEmail } from "@/lib/auth";
import { getJobQueueStats, listEmployeePrintHistory } from "@/lib/db";
import { findActiveEmployee } from "@/lib/sheets";
import { failTimedOutPrintingJobs, getSystemStatus } from "@/lib/system-status";
import { sanitizeJobForEmployee } from "../jobs/route";

export const dynamic = "force-dynamic";

export async function GET() {
  const email = await readEmployeeCookieEmail();
  if (!email) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  const employee = await findActiveEmployee(email);
  if (!employee) {
    const res = NextResponse.json(
      { authenticated: false, error: "Access inactive." },
      { status: 403 }
    );
    res.cookies.delete(EMP_COOKIE_NAME);
    return res;
  }

  await failTimedOutPrintingJobs();
  const [jobs, sys] = await Promise.all([
    listEmployeePrintHistory(employee.email),
    getSystemStatus(),
  ]);

  const enriched = await Promise.all(
    jobs.map(async (job) => {
      const stats = await getJobQueueStats(job);
      const printerOnline =
        sys.agentOnline &&
        (job.target_printer === "hp_m208dw" ? sys.hp.online : sys.epson.online);
      return sanitizeJobForEmployee(job, stats, printerOnline);
    })
  );

  const inProgress = enriched.filter((j) =>
    ["pending_approval", "queued", "printing"].includes(j.status)
  );
  const delivered = enriched.filter((j) => j.status === "completed");
  const undelivered = enriched.filter((j) =>
    ["failed", "rejected", "expired"].includes(j.status)
  );

  return NextResponse.json({
    authenticated: true,
    email: employee.email,
    name: employee.name,
    inProgress,
    delivered,
    undelivered,
  });
}
