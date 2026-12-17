import { NextResponse } from "next/server";
import { verifyBearerSecret } from "@/lib/auth";
import {
  claimNextQueuedJob,
  completeOrFailJob,
  getSignedDownloadTarget,
} from "@/lib/db";
import { getAppUrl } from "@/lib/env";
import { getSystemStatus } from "@/lib/system-status";
import type { PrinterId } from "@/types/print";

export async function POST(req: Request) {
  if (!verifyBearerSecret(req, "AGENT_API_KEY")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const sys = await getSystemStatus();
    const onlinePrinters: PrinterId[] = [];
    if (sys.hp.online) onlinePrinters.push("hp_m208dw");
    if (sys.epson.online) onlinePrinters.push("epson_l8050");

    // Do not claim queued jobs for a printer that is currently switched off
    if (onlinePrinters.length === 0) {
      return NextResponse.json({ job: null });
    }

    const claimed = await claimNextQueuedJob(onlinePrinters);
    if (!claimed) {
      return NextResponse.json({ job: null });
    }

    if (!claimed.storage_path) {
      await completeOrFailJob({
        id: claimed.id,
        status: "failed",
        errorMessage: "Missing storage file path",
      });
      return NextResponse.json({ job: null });
    }

    const downloadUrl = await getSignedDownloadTarget(
      claimed.storage_path,
      getAppUrl(req),
      120
    );

    return NextResponse.json({
      job: {
        id: claimed.id,
        fileName: claimed.file_name,
        fileMime: claimed.file_mime,
        pageRange: claimed.page_range,
        copies: claimed.copies,
        colorMode: claimed.color_mode,
        sides:
          claimed.target_printer === "epson_l8050" ? "single" : claimed.sides,
        orientation: claimed.orientation || "portrait",
        pagesPerSheet: claimed.pages_per_sheet ?? 1,
        margins: claimed.margins ?? "default",
        scaleMode: claimed.scale_mode ?? "fit",
        scalePercent: claimed.scale_percent ?? 100,
        duplexEdge:
          claimed.target_printer === "epson_l8050" || claimed.sides === "single"
            ? "long"
            : claimed.duplex_edge ?? "long",
        collate: claimed.collate_copies ?? true,
        reverseOrder: claimed.reverse_order ?? false,
        targetPrinter: claimed.target_printer,
        downloadUrl,
      },
    });
  } catch (err) {
    console.error("POST /api/agent/claim error:", err);
    return NextResponse.json(
      { error: "Failed to claim print job" },
      { status: 500 }
    );
  }
}
