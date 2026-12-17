import { NextResponse } from "next/server";
import { getSystemStatus } from "@/lib/system-status";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const status = await getSystemStatus();
    return NextResponse.json(status);
  } catch (err) {
    console.error("GET /api/system/status error:", err);
    return NextResponse.json(
      { error: "Unable to read system status." },
      { status: 500 }
    );
  }
}
