import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { approvePendingJob } from "@/lib/db";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const job = await approvePendingJob(id);
    if (!job) {
      return NextResponse.json(
        { error: "Job is no longer pending approval." },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, job });
  } catch (err) {
    console.error("POST /api/admin/jobs/[id]/approve error:", err);
    return NextResponse.json(
      { error: "Failed to approve job." },
      { status: 500 }
    );
  }
}
