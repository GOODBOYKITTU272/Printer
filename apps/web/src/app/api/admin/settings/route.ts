import { NextResponse } from "next/server";
import { z } from "zod";
import { isAdminAuthenticated } from "@/lib/auth";
import { updateAdminAgentSettings } from "@/lib/db";

const SettingsSchema = z.object({
  bwFallbackToEpson: z.boolean().optional(),
  approvalPageThreshold: z.number().int().min(1).max(100).optional(),
});

export async function POST(req: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const parsed = SettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid settings." }, { status: 400 });
    }

    await updateAdminAgentSettings(parsed.data);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/admin/settings error:", err);
    return NextResponse.json(
      { error: "Failed to save settings." },
      { status: 500 }
    );
  }
}
