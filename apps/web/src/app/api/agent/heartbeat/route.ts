import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyBearerSecret } from "@/lib/auth";
import { PRINTER_LABELS } from "@/lib/constants";
import {
  createPrinterIssue,
  hasOpenPrinterIssue,
  upsertAgentHeartbeat,
} from "@/lib/db";
import { sendPrinterAlertEmail } from "@/lib/email";
import { getPublicPortalUrl } from "@/lib/env";
import { explainPrinterStatus } from "@/lib/format";
import { failTimedOutPrintingJobs } from "@/lib/system-status";
import type { PrinterHealth, PrinterId } from "@/types/print";

const PrinterStatusSchema = z.object({
  online: z.boolean(),
  status: z.string(),
  detail: z.string(),
  paperOut: z.boolean().optional(),
  jammed: z.boolean().optional(),
  tonerLow: z.boolean().optional(),
  pageCount: z.number().int().nullable().optional(),
});

const HeartbeatSchema = z.object({
  agentId: z.string().min(1).max(80),
  pcName: z.string().min(1).max(120),
  hp: PrinterStatusSchema,
  epson: PrinterStatusSchema,
});

async function handleHardwareTransition(params: {
  printerId: PrinterId;
  prev: PrinterHealth | null;
  next: PrinterHealth;
  appUrl: string;
}) {
  const printerLabel = PRINTER_LABELS[params.printerId];
  const diagnosis = explainPrinterStatus(printerLabel, params.next, true);
  const checks: Array<{
    triggered: boolean;
    wasTriggered: boolean;
    issueType: "paper_out" | "jam" | "offline";
    detail: string;
  }> = [
    {
      triggered: Boolean(params.next.paperOut),
      wasTriggered: Boolean(params.prev?.paperOut),
      issueType: "paper_out",
      detail: `${diagnosis.summary} ${diagnosis.actionHint}`.trim(),
    },
    {
      triggered: Boolean(params.next.jammed),
      wasTriggered: Boolean(params.prev?.jammed),
      issueType: "jam",
      detail: `${diagnosis.summary} ${diagnosis.actionHint}`.trim(),
    },
    {
      triggered:
        !params.next.online &&
        !params.next.paperOut &&
        !params.next.jammed,
      wasTriggered:
        params.prev !== null &&
        !params.prev.online &&
        !params.prev.paperOut &&
        !params.prev.jammed,
      issueType: "offline",
      detail: `${diagnosis.summary} ${diagnosis.actionHint}`.trim(),
    },
  ];

  for (const c of checks) {
    if (!c.triggered || c.wasTriggered) continue;
    const alreadyOpen = await hasOpenPrinterIssue(params.printerId, c.issueType);
    if (alreadyOpen) continue;

    await createPrinterIssue({
      reportedBy: "system-sensor@applywizz.ai",
      printerId: params.printerId,
      issueType: c.issueType,
      description: c.detail,
    });
    await sendPrinterAlertEmail({
      printerId: params.printerId,
      printerLabel,
      issueType: c.issueType,
      detail: c.detail,
      appUrl: params.appUrl,
    });
  }
}

export async function POST(req: Request) {
  if (!verifyBearerSecret(req, "AGENT_API_KEY")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = HeartbeatSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid heartbeat payload" },
        { status: 400 }
      );
    }

    const { serverTime, prevHp, prevEpson } = await upsertAgentHeartbeat(
      parsed.data
    );
    await failTimedOutPrintingJobs();

    const appUrl = getPublicPortalUrl(req);
    await Promise.all([
      handleHardwareTransition({
        printerId: "hp_m208dw",
        prev: prevHp,
        next: parsed.data.hp,
        appUrl,
      }),
      handleHardwareTransition({
        printerId: "epson_l8050",
        prev: prevEpson,
        next: parsed.data.epson,
        appUrl,
      }),
    ]);

    return NextResponse.json({ ok: true, serverTime });
  } catch (err) {
    console.error("POST /api/agent/heartbeat error:", err);
    return NextResponse.json({ error: "Heartbeat failed" }, { status: 500 });
  }
}
