import { NextResponse } from "next/server";
import { readEmployeeCookieEmail } from "@/lib/auth";
import { findJobById, getJobQueueStats } from "@/lib/db";
import { failTimedOutPrintingJobs, getSystemStatus } from "@/lib/system-status";
import { sanitizeJobForEmployee } from "../route";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const email = await readEmployeeCookieEmail();
    if (!email) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    await failTimedOutPrintingJobs();

    const job = await findJobById(id, email);
    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    const [queueStats, sys] = await Promise.all([
      getJobQueueStats(job),
      getSystemStatus(),
    ]);

    const printerOnline =
      sys.agentOnline &&
      (job.target_printer === "hp_m208dw" ? sys.hp.online : sys.epson.online);

    return NextResponse.json({
      job: sanitizeJobForEmployee(job, queueStats, printerOnline),
    });
  } catch (err) {
    console.error("GET /api/jobs/[id] error:", err);
    return NextResponse.json(
      { error: "Unable to load print job status" },
      { status: 500 }
    );
  }
}
