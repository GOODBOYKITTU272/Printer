import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  ALLOWED_MIMES,
  MAX_FILE_BYTES,
  MAX_SOURCE_PAGES,
} from "@/lib/constants";
import { getSignedUploadTarget, insertDraftJob } from "@/lib/db";
import { getAppUrl } from "@/lib/env";
import { buildStoragePath } from "@/lib/supabase";

const PrepareUploadSchema = z.object({
  fileName: z.string().min(1).max(200),
  fileMime: z.enum(ALLOWED_MIMES),
  fileSizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
  sourcePageCount: z.number().int().min(1).max(MAX_SOURCE_PAGES),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = PrepareUploadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            "Invalid file. Allowed: PDF or JPG/PNG/WEBP up to 25 MB and 100 pages.",
        },
        { status: 400 }
      );
    }

    const draftId = crypto.randomUUID();
    const storagePath = buildStoragePath(draftId, parsed.data.fileName);
    const expiresAt = new Date(Date.now() + 15 * 60_000).toISOString();

    await insertDraftJob({
      id: draftId,
      fileName: parsed.data.fileName,
      storagePath,
      fileMime: parsed.data.fileMime,
      fileSizeBytes: parsed.data.fileSizeBytes,
      sourcePageCount: parsed.data.sourcePageCount,
      expiresAt,
    });

    const signed = await getSignedUploadTarget(storagePath, getAppUrl(req));

    return NextResponse.json({
      draftId,
      storagePath,
      signedUrl: signed.signedUrl,
      token: signed.token,
    });
  } catch (err) {
    console.error("POST /api/uploads/prepare error:", err);
    return NextResponse.json(
      { error: "Failed to prepare file upload." },
      { status: 500 }
    );
  }
}
