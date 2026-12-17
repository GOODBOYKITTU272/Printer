import { NextResponse } from "next/server";
import { isLocalMode } from "@/lib/db";
import {
  readLocalUploadedBytes,
  verifyLocalStorageToken,
  writeLocalUploadedBytes,
} from "@/lib/local-db";

export async function PUT(req: Request) {
  if (!isLocalMode()) {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }
  const url = new URL(req.url);
  const storagePath = url.searchParams.get("path") || "";
  const exp = url.searchParams.get("exp") || "";
  const sig = url.searchParams.get("sig") || "";

  if (!verifyLocalStorageToken(storagePath, "put", exp, sig)) {
    return NextResponse.json(
      { error: "Invalid or expired upload signature" },
      { status: 403 }
    );
  }

  const bytes = new Uint8Array(await req.arrayBuffer());
  writeLocalUploadedBytes(storagePath, bytes);
  return NextResponse.json({ ok: true, size: bytes.byteLength });
}

export async function GET(req: Request) {
  if (!isLocalMode()) {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }
  const url = new URL(req.url);
  const storagePath = url.searchParams.get("path") || "";
  const exp = url.searchParams.get("exp") || "";
  const sig = url.searchParams.get("sig") || "";

  if (!verifyLocalStorageToken(storagePath, "get", exp, sig)) {
    return NextResponse.json(
      { error: "Invalid or expired download signature" },
      { status: 403 }
    );
  }

  const bytes = readLocalUploadedBytes(storagePath);
  if (!bytes) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }

  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: { "Content-Type": "application/octet-stream" },
  });
}
