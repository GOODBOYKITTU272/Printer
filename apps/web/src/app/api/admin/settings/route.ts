import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAudit } from "@/lib/audit";
import { resolveAdminActor } from "@/lib/auth";
import {
  getCostSettings,
  updateAdminAgentSettings,
  updateCostSettings,
} from "@/lib/db";
import { getRoleCapabilities } from "@/lib/permissions";

const SettingsSchema = z.object({
  bwFallbackToEpson: z.boolean().optional(),
  approvalPageThreshold: z.number().int().min(1).max(100).optional(),
  bwCostPaise: z.number().int().min(0).max(10_000).optional(),
  colorCostPaise: z.number().int().min(0).max(50_000).optional(),
  paperSheetPaise: z.number().int().min(0).max(5_000).optional(),
});

export async function GET() {
  const actor = await resolveAdminActor();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const costRates = await getCostSettings();
  return NextResponse.json({ costRates });
}

export async function POST(req: Request) {
  const actor = await resolveAdminActor();
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!getRoleCapabilities(actor.role).canChangePolicies) {
    return NextResponse.json(
      { error: "Only Super Admins can change printing policies." },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = SettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid settings." }, { status: 400 });
    }

    const {
      bwFallbackToEpson,
      approvalPageThreshold,
      bwCostPaise,
      colorCostPaise,
      paperSheetPaise,
    } = parsed.data;

    if (
      bwFallbackToEpson !== undefined ||
      approvalPageThreshold !== undefined
    ) {
      await updateAdminAgentSettings({
        bwFallbackToEpson,
        approvalPageThreshold,
      });
    }

    if (
      bwCostPaise !== undefined ||
      colorCostPaise !== undefined ||
      paperSheetPaise !== undefined
    ) {
      const current = await getCostSettings();
      await updateCostSettings(
        {
          bwCostPaise: bwCostPaise ?? current.bwCostPaise,
          colorCostPaise: colorCostPaise ?? current.colorCostPaise,
          paperSheetPaise: paperSheetPaise ?? current.paperSheetPaise,
        },
        actor.email
      );
    }

    await recordAudit({
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "update_settings",
      targetType: "settings",
      details: parsed.data,
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/admin/settings error:", err);
    return NextResponse.json(
      { error: "Failed to save settings." },
      { status: 500 }
    );
  }
}
