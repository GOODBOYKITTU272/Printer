import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/audit";
import { resolveAdminActor, resolveOperatorActor } from "@/lib/auth";
import { approvePendingJob, findJobById } from "@/lib/db";
import { canApprovePageCount } from "@/lib/permissions";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const actor = (await resolveAdminActor()) || (await resolveOperatorActor());
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const existing = await findJobById(id);
    if (!existing || existing.status !== "pending_approval") {
      return NextResponse.json(
        { error: "Job is no longer pending approval." },
        { status: 404 }
      );
    }

    if (!canApprovePageCount(actor.role, existing.total_print_pages)) {
      return NextResponse.json(
        {
          error:
            "Operators can approve up to 30 pages. Above 30 pages requires Manisha or Leadership approval.",
        },
        { status: 403 }
      );
    }

    const job = await approvePendingJob(id, actor.email);
    if (!job) {
      return NextResponse.json(
        { error: "Job is no longer pending approval." },
        { status: 404 }
      );
    }

    await recordAudit({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "approve_job",
      targetType: "print_job",
      targetId: job.id,
      details: {
        employeeEmail: job.employee_email,
        totalPrintPages: job.total_print_pages,
      },
    });

    return NextResponse.json({ ok: true, job });
  } catch (err) {
    console.error("POST /api/admin/jobs/[id]/approve error:", err);
    return NextResponse.json(
      { error: "Failed to approve job." },
      { status: 500 }
    );
  }
}
