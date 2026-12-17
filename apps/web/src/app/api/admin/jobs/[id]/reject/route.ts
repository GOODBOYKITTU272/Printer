import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { resolveAdminActor } from "@/lib/auth";
import { rejectPendingOrQueuedJob } from "@/lib/db";
import { sendPrintIssueEmail } from "@/lib/email";
import { getAppUrl } from "@/lib/env";
import { appendPrintLog } from "@/lib/sheets";

const RejectSchema = z.object({
  reason: z.string().max(240).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await resolveAdminActor();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const raw = await req.json().catch(() => ({}));
    const parsed = RejectSchema.safeParse(raw);
    const reason =
      (parsed.success ? parsed.data.reason?.trim() : undefined) ||
      "Declined by Office Admin";

    const updated = await rejectPendingOrQueuedJob(id, reason, actor.email);
    if (!updated) {
      return NextResponse.json(
        { error: "Job not found or already processed." },
        { status: 404 }
      );
    }

    await recordAudit({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "reject_job",
      targetType: "print_job",
      targetId: updated.id,
      details: { employeeEmail: updated.employee_email, reason },
    });

    await appendPrintLog(updated);
    void sendPrintIssueEmail(updated, getAppUrl(req));
    return NextResponse.json({ ok: true, job: updated });
  } catch (err) {
    console.error("POST /api/admin/jobs/[id]/reject error:", err);
    return NextResponse.json(
      { error: "Failed to reject job." },
      { status: 500 }
    );
  }
}
