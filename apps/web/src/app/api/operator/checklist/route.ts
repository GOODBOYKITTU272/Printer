import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveOperatorActor } from "@/lib/auth";
import { listShiftChecklists, upsertShiftChecklist } from "@/lib/db";
import { formatDateInOfficeTz } from "@/lib/reporting-period";

export const dynamic = "force-dynamic";

const ChecklistSchema = z.object({
  shift: z.enum(["morning", "night"]),
  hpChecked: z.boolean(),
  epsonChecked: z.boolean(),
  paperChecked: z.boolean(),
  consumablesChecked: z.boolean(),
  notes: z.string().max(400).optional(),
});

export async function GET() {
  const actor = await resolveOperatorActor();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const all = await listShiftChecklists(30);
  const mine =
    actor.role === "operator"
      ? all.filter((c) => c.operator_email === actor.email)
      : all;

  return NextResponse.json({
    today: formatDateInOfficeTz(),
    actor,
    checklists: mine,
  });
}

export async function POST(req: Request) {
  const actor = await resolveOperatorActor();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = ChecklistSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid checklist fields." },
      { status: 400 }
    );
  }

  const saved = await upsertShiftChecklist({
    operatorEmail: actor.email,
    shiftDate: formatDateInOfficeTz(),
    shift: parsed.data.shift,
    hpChecked: parsed.data.hpChecked,
    epsonChecked: parsed.data.epsonChecked,
    paperChecked: parsed.data.paperChecked,
    consumablesChecked: parsed.data.consumablesChecked,
    notes: parsed.data.notes?.trim() || "",
  });

  return NextResponse.json({ ok: true, checklist: saved });
}
