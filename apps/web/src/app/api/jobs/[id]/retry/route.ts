import { NextResponse } from "next/server";
import { z } from "zod";
import { readEmployeeCookieEmail } from "@/lib/auth";
import { getJobQueueStats, retryFailedJob } from "@/lib/db";
import { findActiveEmployee } from "@/lib/sheets";
import { getSystemStatus } from "@/lib/system-status";
import { sanitizeJobForEmployee } from "../../route";

const RetrySchema = z.object({
  fallbackToHpBw: z.boolean().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const email = await readEmployeeCookieEmail();
    if (!email) {
      return NextResponse.json(
        { error: "Please verify your @applywizz.ai email first." },
        { status: 401 }
      );
    }

    const employee = await findActiveEmployee(email);
    if (!employee) {
      return NextResponse.json(
        { error: "Your email is not active in the ApplyWizz Employees directory." },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const parsed = RetrySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid retry request." },
        { status: 400 }
      );
    }

    const { id } = await context.params;
    const outcome = await retryFailedJob({
      jobId: id,
      employeeEmail: employee.email,
      fallbackToHpBw: Boolean(parsed.data.fallbackToHpBw),
    });
    if (!outcome.ok) {
      return NextResponse.json(
        { error: outcome.error },
        { status: outcome.status }
      );
    }

    const [queueStats, sys] = await Promise.all([
      getJobQueueStats(outcome.job),
      getSystemStatus(),
    ]);
    const printerOnline =
      sys.agentOnline &&
      (outcome.job.target_printer === "hp_m208dw"
        ? sys.hp.online
        : sys.epson.online);

    return NextResponse.json(
      {
        ok: true,
        job: sanitizeJobForEmployee(outcome.job, queueStats, printerOnline),
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("POST /api/jobs/[id]/retry error:", err);
    return NextResponse.json(
      { error: "Failed to retry print job." },
      { status: 500 }
    );
  }
}
