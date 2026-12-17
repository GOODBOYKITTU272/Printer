import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyBearerSecret } from "@/lib/auth";
import { upsertAgentHeartbeat } from "@/lib/db";
import { failTimedOutPrintingJobs } from "@/lib/system-status";

const PrinterStatusSchema = z.object({
  online: z.boolean(),
  status: z.string(),
  detail: z.string(),
  paperOut: z.boolean().optional(),
  jammed: z.boolean().optional(),
  pageCount: z.number().int().nullable().optional(),
});

const HeartbeatSchema = z.object({
  agentId: z.string().min(1).max(80),
  pcName: z.string().min(1).max(120),
  hp: PrinterStatusSchema,
  epson: PrinterStatusSchema,
});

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

    const serverTime = await upsertAgentHeartbeat(parsed.data);
    await failTimedOutPrintingJobs();

    return NextResponse.json({ ok: true, serverTime });
  } catch (err) {
    console.error("POST /api/agent/heartbeat error:", err);
    return NextResponse.json({ error: "Heartbeat failed" }, { status: 500 });
  }
}
