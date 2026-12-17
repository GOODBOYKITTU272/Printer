import { NextResponse } from "next/server";
import { recordAudit } from "@/lib/audit";
import { resolveAdminActor } from "@/lib/auth";
import { approvePendingJob } from "@/lib/db";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const actor = await resolveAdminActor();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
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
