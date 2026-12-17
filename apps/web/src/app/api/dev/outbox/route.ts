import { NextResponse } from "next/server";
import { isLocalMode } from "@/lib/db";
import { readLocalEmailOutbox } from "@/lib/local-db";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isLocalMode()) {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }
  return NextResponse.json({ emails: readLocalEmailOutbox() });
}
