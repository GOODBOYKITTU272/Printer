import { NextResponse } from "next/server";
import { verifyBearerSecret } from "@/lib/auth";
import { runExpirySweep } from "@/lib/db";
import { sendPrintIssueEmail } from "@/lib/email";
import { getPublicPortalUrl } from "@/lib/env";
import { appendPrintLog } from "@/lib/sheets";

async function runCleanup(req: Request) {
  const { expiredJobs, unloggedJobs } = await runExpirySweep();
  const appUrl = getPublicPortalUrl(req);

  for (const job of expiredJobs) {
    if (job.status === "queued" || job.status === "pending_approval") {
      await sendPrintIssueEmail(
        {
          ...job,
          status: "expired",
          error_message:
            job.status === "pending_approval"
              ? "Admin approval request expired after 24 hours."
              : "Printer remained offline past the 2-hour queue window.",
        },
        appUrl
      );
    }
  }

  let retriedLogs = 0;
  for (const job of unloggedJobs) {
    const ok = await appendPrintLog(job);
    if (ok) retriedLogs++;
  }

  return { purgedCount: expiredJobs.length, retriedLogs };
}

export async function GET(req: Request) {
  if (!verifyBearerSecret(req, "CRON_SECRET")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await runCleanup(req);
  return NextResponse.json({ ok: true, ...result });
}

export async function POST(req: Request) {
  if (!verifyBearerSecret(req, "CRON_SECRET")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await runCleanup(req);
  return NextResponse.json({ ok: true, ...result });
}
