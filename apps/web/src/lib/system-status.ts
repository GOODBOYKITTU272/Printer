import {
  AGENT_STALE_SECONDS,
  DEFAULT_APPROVAL_PAGE_THRESHOLD,
} from "@/lib/constants";
import {
  expireTimedOutPrintingJobs,
  getPrinterQueueCounts,
  readLatestAgentState,
} from "@/lib/db";
import type { PrinterHealth, SystemStatusResponse } from "@/types/print";

const DEFAULT_OFFLINE_PRINTER: PrinterHealth = {
  online: false,
  status: "unknown",
  detail: "Waiting for office Windows Print Agent",
};

export async function getSystemStatus(): Promise<SystemStatusResponse> {
  const [data, queueCounts] = await Promise.all([
    readLatestAgentState(),
    getPrinterQueueCounts(),
  ]);

  if (!data) {
    return {
      agentOnline: false,
      pcName: null,
      lastSeenAt: null,
      hp: DEFAULT_OFFLINE_PRINTER,
      epson: DEFAULT_OFFLINE_PRINTER,
      bwFallbackToEpson: false,
      approvalPageThreshold: DEFAULT_APPROVAL_PAGE_THRESHOLD,
      ...queueCounts,
    };
  }

  const lastSeenMs = new Date(data.last_seen_at).getTime();
  const agentOnline = Date.now() - lastSeenMs <= AGENT_STALE_SECONDS * 1000;

  return {
    agentOnline,
    pcName: data.pc_name || null,
    lastSeenAt: data.last_seen_at,
    hp: agentOnline
      ? (data.hp_status as PrinterHealth)
      : { ...DEFAULT_OFFLINE_PRINTER, detail: "Office Print PC is offline" },
    epson: agentOnline
      ? (data.epson_status as PrinterHealth)
      : { ...DEFAULT_OFFLINE_PRINTER, detail: "Office Print PC is offline" },
    bwFallbackToEpson: Boolean(data.bw_fallback_to_epson),
    approvalPageThreshold:
      Number(data.approval_page_threshold) || DEFAULT_APPROVAL_PAGE_THRESHOLD,
    ...queueCounts,
  };
}

export async function failTimedOutPrintingJobs(): Promise<void> {
  await expireTimedOutPrintingJobs();
}
