import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyBearerSecret } from "@/lib/auth";
import { PRINTER_LABELS } from "@/lib/constants";
import {
  completeOrFailJob,
  createPrinterIssue,
  hasOpenPrinterIssue,
} from "@/lib/db";
import {
  sendPrintIssueEmail,
  sendPrinterAlertEmail,
  sendPrintReadyEmail,
} from "@/lib/email";
import { getPublicPortalUrl } from "@/lib/env";
import { appendPrintLog } from "@/lib/sheets";

const CompleteSchema = z.object({
  status: z.enum(["completed", "failed"]),
  windowsJobId: z.string().max(120).nullable().optional(),
  confirmedPages: z.number().int().min(0).nullable().optional(),
  errorMessage: z.string().max(500).nullable().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyBearerSecret(req, "AGENT_API_KEY")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = CompleteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const updated = await completeOrFailJob({
      id,
      status: parsed.data.status,
      windowsJobId: parsed.data.windowsJobId,
      confirmedPages: parsed.data.confirmedPages,
      errorMessage: parsed.data.errorMessage,
    });

    if (!updated) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    await appendPrintLog(updated);

    const appUrl = getPublicPortalUrl(req);
    if (updated.status === "completed") {
      void sendPrintReadyEmail(updated, appUrl);
    } else if (updated.status === "failed") {
      void sendPrintIssueEmail(updated, appUrl);
      const alreadyOpen = await hasOpenPrinterIssue(
        updated.target_printer,
        "offline"
      );
      if (!alreadyOpen) {
        const detail =
          updated.error_message ||
          "Printer timed out or stalled mid-job (check paper/power).";
        await createPrinterIssue({
          reportedBy: "system-sensor@applywizz.ai",
          printerId: updated.target_printer,
          issueType: "offline",
          description: detail,
        });
        void sendPrinterAlertEmail({
          printerId: updated.target_printer,
          printerLabel: PRINTER_LABELS[updated.target_printer],
          issueType: "offline",
          detail,
          appUrl,
        });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/agent/jobs/[id]/complete error:", err);
    return NextResponse.json(
      { error: "Failed to complete job" },
      { status: 500 }
    );
  }
}
