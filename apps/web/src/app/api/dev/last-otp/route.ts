import { NextResponse } from "next/server";
import { isLocalMode } from "@/lib/db";
import { readLastLocalOtp } from "@/lib/local-db";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isLocalMode()) {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }
  const data = readLastLocalOtp();
  if (!data) {
    return NextResponse.json({ error: "No OTP recorded yet" }, { status: 404 });
  }
  return NextResponse.json(data);
}
