import { NextResponse } from "next/server";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { EMP_COOKIE_NAME, readEmployeeCookieEmail } from "@/lib/auth";
import { MAX_COPIES, MAX_SOURCE_PAGES } from "@/lib/constants";
import {
  downloadStoredBytes,
  findDraftJob,
  findJobByIdempotencyKey,
  getJobQueueStats,
  markDraftFailedInvalidPdf,
  removeStoredObject,
  submitDraftToJob,
} from "@/lib/db";
import { sendAdminApprovalAlert } from "@/lib/email";
import { getAppUrl } from "@/lib/env";
import { parsePageRange, resolvePrintRouting } from "@/lib/page-range";
import { findActiveEmployee } from "@/lib/sheets";
import { getSystemStatus } from "@/lib/system-status";
import type { PrintJobRecord, QueueStats } from "@/types/print";

const CreateJobSchema = z.object({
  draftId: z.string().uuid(),
  idempotencyKey: z.string().min(8).max(100),
  colorMode: z.enum(["bw", "color"]),
  sides: z.enum(["single", "double"]),
  orientation: z.enum(["portrait", "landscape"]).default("portrait"),
  copies: z.number().int().min(1).max(MAX_COPIES),
  pageRange: z.string().max(120),
  queueIfOffline: z.boolean().optional(),
});

export function sanitizeJobForEmployee(
  job: PrintJobRecord,
  queueStats: QueueStats | null = null,
  printerOnline = true
) {
  return {
    id: job.id,
    fileName: job.file_name,
    sourcePageCount: job.source_page_count,
    pageRange: job.page_range,
    selectedPageCount: job.selected_page_count,
    copies: job.copies,
    totalPrintPages: job.total_print_pages,
    colorMode: job.color_mode,
    sides: job.sides,
    orientation: job.orientation || "portrait",
    targetPrinter: job.target_printer,
    requiresApproval: job.requires_approval,
    rejectionReason: job.rejection_reason,
    status: job.status,
    confirmedPages: job.confirmed_pages,
    errorMessage: job.error_message,
    createdAt: job.created_at,
    completedAt: job.completed_at,
    queueStats,
    printerOnline,
  };
}

export async function POST(req: Request) {
  try {
    const email = await readEmployeeCookieEmail();
    if (!email) {
      return NextResponse.json(
        { error: "Please verify your @applywizz.ai email with OTP first." },
        { status: 401 }
      );
    }

    const employee = await findActiveEmployee(email);
    if (!employee) {
      const res = NextResponse.json(
        { error: "Your Apply Wizz print access is inactive. Contact Admin." },
        { status: 403 }
      );
      res.cookies.delete(EMP_COOKIE_NAME);
      return res;
    }

    const body = await req.json();
    const parsed = CreateJobSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid print configuration." },
        { status: 400 }
      );
    }

    const {
      draftId,
      idempotencyKey,
      colorMode,
      sides,
      orientation,
      copies,
      pageRange,
      queueIfOffline = false,
    } = parsed.data;

    const existingByKey = await findJobByIdempotencyKey(
      idempotencyKey,
      employee.email
    );
    if (existingByKey) {
      const stats = await getJobQueueStats(existingByKey);
      return NextResponse.json({
        job: sanitizeJobForEmployee(existingByKey, stats),
      });
    }

    const draft = await findDraftJob(draftId);
    if (!draft || !draft.storage_path) {
      return NextResponse.json(
        { error: "Upload session expired. Please re-upload your document." },
        { status: 404 }
      );
    }

    const bytes = await downloadStoredBytes(draft.storage_path);
    if (!bytes) {
      return NextResponse.json(
        { error: "Uploaded file not found in storage. Please re-upload." },
        { status: 400 }
      );
    }

    let authoritativePageCount = 1;
    if (draft.file_mime === "application/pdf") {
      try {
        const pdf = await PDFDocument.load(bytes, { ignoreEncryption: false });
        authoritativePageCount = pdf.getPageCount();
      } catch {
        await removeStoredObject(draft.storage_path);
        await markDraftFailedInvalidPdf(draft.id, "Encrypted or corrupt PDF");
        return NextResponse.json(
          {
            error:
              "This PDF is password-protected or corrupt. Please unlock it and re-upload.",
          },
          { status: 400 }
        );
      }

      if (authoritativePageCount < 1 || authoritativePageCount > MAX_SOURCE_PAGES) {
        return NextResponse.json(
          {
            error: `PDF must be between 1 and ${MAX_SOURCE_PAGES} pages (found ${authoritativePageCount}).`,
          },
          { status: 400 }
        );
      }
    }

    const rangeCheck = parsePageRange(pageRange, authoritativePageCount);
    if (!rangeCheck.ok) {
      return NextResponse.json({ error: rangeCheck.error }, { status: 400 });
    }

    const systemStatus = await getSystemStatus();
    const routing = resolvePrintRouting({
      colorMode,
      requestedSides: sides,
      selectedPageCount: rangeCheck.count,
      copies,
      approvalThreshold: systemStatus.approvalPageThreshold,
      hpOnline: systemStatus.hp.online,
      epsonOnline: systemStatus.epson.online,
      bwFallbackToEpson: systemStatus.bwFallbackToEpson,
    });

    const targetOnline =
      systemStatus.agentOnline &&
      (routing.targetPrinter === "hp_m208dw"
        ? systemStatus.hp.online
        : systemStatus.epson.online);

    if (!targetOnline && !queueIfOffline) {
      const detail = !systemStatus.agentOnline
        ? "Office Windows Print PC is offline."
        : routing.targetPrinter === "hp_m208dw"
          ? `HP LaserJet M208dw is offline (${systemStatus.hp.detail}).`
          : `Epson L8050 is offline (${systemStatus.epson.detail}).`;
      return NextResponse.json(
        {
          error: `${detail} Turn it on or enable Queue & Email Me When Ready.`,
        },
        { status: 503 }
      );
    }

    const nextStatus = routing.requiresApproval ? "pending_approval" : "queued";
    const expiresAt = new Date(
      Date.now() + (routing.requiresApproval ? 24 * 60 : 120) * 60_000
    ).toISOString();

    const updatedJob = await submitDraftToJob({
      id: draft.id,
      idempotencyKey,
      employeeEmail: employee.email,
      employeeId: employee.employeeId,
      employeeName: employee.name,
      sourcePageCount: authoritativePageCount,
      pageRange: rangeCheck.normalized,
      selectedPageCount: rangeCheck.count,
      copies,
      totalPrintPages: routing.totalPrintPages,
      colorMode,
      sides: routing.effectiveSides,
      orientation,
      targetPrinter: routing.targetPrinter,
      requiresApproval: routing.requiresApproval,
      status: nextStatus,
      expiresAt,
    });

    if (routing.requiresApproval) {
      void sendAdminApprovalAlert(updatedJob, getAppUrl(req));
    }

    const queueStats = await getJobQueueStats(updatedJob);
    return NextResponse.json({
      job: sanitizeJobForEmployee(updatedJob, queueStats, targetOnline),
    });
  } catch (err) {
    console.error("POST /api/jobs error:", err);
    return NextResponse.json(
      { error: "Failed to submit print job." },
      { status: 500 }
    );
  }
}
