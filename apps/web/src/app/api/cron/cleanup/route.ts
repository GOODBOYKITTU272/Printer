import { NextResponse } from "next/server";
import { verifyBearerSecret } from "@/lib/auth";
import { runExpirySweep } from "@/lib/db";
import { appendPrintLog } from "@/lib/sheets";

async function runCleanup() {
  const { expiredJobs, unloggedJobs } = await runExpirySweep();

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
  const result = await runCleanup();
  return NextResponse.json({ ok: true, ...result });
}

export async function POST(req: Request) {
  if (!verifyBearerSecret(req, "CRON_SECRET")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await runCleanup();
  return NextResponse.json({ ok: true, ...result });
}
