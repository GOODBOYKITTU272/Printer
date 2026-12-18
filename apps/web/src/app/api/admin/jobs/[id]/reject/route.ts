import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { resolveAdminActor, resolveOperatorActor } from "@/lib/auth";
import { findJobById, rejectPendingOrQueuedJob } from "@/lib/db";
import { sendPrintIssueEmail } from "@/lib/email";
import { getPublicPortalUrl } from "@/lib/env";
import { canApprovePageCount } from "@/lib/permissions";
import { appendPrintLog } from "@/lib/sheets";

const RejectSchema = z.object({
  reason: z.string().max(240).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const actor = (await resolveAdminActor()) || (await resolveOperatorActor());
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const existing = await findJobById(id);
    if (!existing) {
      return NextResponse.json(
        { error: "Job not found or already processed." },
        { status: 404 }
      );
    }

    if (!canApprovePageCount(actor.role, existing.total_print_pages)) {
      return NextResponse.json(
        {
          error:
            "Operators can only decline requests up to 30 pages. Above 30 pages requires Manisha or Leadership.",
        },
        { status: 403 }
      );
    }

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
    void sendPrintIssueEmail(updated, getPublicPortalUrl(req));
    return NextResponse.json({ ok: true, job: updated });
  } catch (err) {
    console.error("POST /api/admin/jobs/[id]/reject error:", err);
    return NextResponse.json(
      { error: "Failed to reject job." },
      { status: 500 }
    );
  }
}
