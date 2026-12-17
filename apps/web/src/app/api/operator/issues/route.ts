import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveAdminActor, resolveOperatorActor } from "@/lib/auth";
import {
  createPrinterIssue,
  listPrinterIssues,
  updatePrinterIssueStatus,
} from "@/lib/db";

export const dynamic = "force-dynamic";

const CreateIssueSchema = z.object({
  printerId: z.enum(["hp_m208dw", "epson_l8050", "general"]),
  issueType: z.enum([
    "paper_out",
    "ink_low",
    "toner_low",
    "jam",
    "offline",
    "other",
  ]),
  description: z.string().min(3).max(400),
});

const PatchIssueSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["acknowledged", "resolved"]),
});

export async function GET() {
  const actor = (await resolveOperatorActor()) || (await resolveAdminActor());
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const issues = await listPrinterIssues(40);
  return NextResponse.json({ issues });
}

export async function POST(req: Request) {
  const actor = (await resolveOperatorActor()) || (await resolveAdminActor());
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = CreateIssueSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid issue details." }, { status: 400 });
  }

  const issue = await createPrinterIssue({
    reportedBy: actor.email,
    printerId: parsed.data.printerId,
    issueType: parsed.data.issueType,
    description: parsed.data.description.trim(),
  });

  return NextResponse.json({ ok: true, issue });
}

export async function PATCH(req: Request) {
  const actor = (await resolveAdminActor()) || (await resolveOperatorActor());
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = PatchIssueSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update." }, { status: 400 });
  }

  const updated = await updatePrinterIssueStatus({
    id: parsed.data.id,
    status: parsed.data.status,
    actorEmail: actor.email,
  });

  if (!updated) {
    return NextResponse.json({ error: "Issue not found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, issue: updated });
}
