"use client";

import React from "react";
import { Card, StatusBadge } from "@/components/ui/Primitives";
import type { AnalyticsSummary } from "@/lib/analytics";
import { formatRupeesFromPaise } from "@/lib/print-cost";
import { explainPrinterStatus } from "@/lib/format";
import type { SystemStatusResponse } from "@/types/print";

export function AnalyticsOverview({
  analytics,
}: {
  analytics: AnalyticsSummary;
}) {
  const { kpis } = analytics;
  const successRate =
    kpis.totalJobs > 0
      ? Math.round((kpis.completedJobs / kpis.totalJobs) * 100)
      : 100;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <Card className="space-y-1">
        <div className="text-xs font-medium text-[#64748B]">
          Pages printed
        </div>
        <div className="text-2xl font-semibold text-[#0F172A] tabular-nums">
          {kpis.totalPages.toLocaleString("en-IN")}
        </div>
        <div className="text-xs text-[#64748B] tabular-nums">
          <strong className="font-medium text-emerald-700">{kpis.completedJobs} jobs</strong>{" "}
          • {successRate}% success
        </div>
      </Card>

      <Card className="space-y-1">
        <div className="text-xs font-medium text-[#64748B]">
          Estimated spend
        </div>
        <div className="text-2xl font-semibold text-[#0F172A] tabular-nums">
          {formatRupeesFromPaise(kpis.estimatedCostPaise)}
        </div>
        <div className="text-xs text-[#64748B] tabular-nums">
          {kpis.bwPages} B&amp;W • {kpis.colorPages} Color
        </div>
      </Card>

      <Card className="space-y-1">
        <div className="text-xs font-medium text-[#64748B]">
          Paper saved (duplex)
        </div>
        <div className="text-2xl font-semibold text-emerald-700 tabular-nums">
          {kpis.paperSaved} sheets
        </div>
        <div className="text-xs text-[#64748B] tabular-nums">
          {kpis.sheetsUsed} physical sheets used
        </div>
      </Card>

      <Card className="space-y-1">
        <div className="text-xs font-medium text-[#64748B]">
          Active employees
        </div>
        <div className="text-2xl font-semibold text-[#0F172A] tabular-nums">
          {kpis.activeEmployees}
        </div>
        <div className="text-xs text-[#64748B]">
          Peak: <strong className="font-medium">{analytics.peakPeriodLabel}</strong>
        </div>
      </Card>
    </div>
  );
}

export function PrintVolumeChart({
  analytics,
}: {
  analytics: AnalyticsSummary;
}) {
  const buckets = analytics.volumeBuckets;
  const maxVal = Math.max(...buckets.map((b) => b.totalPages), 1);

  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[#1E1E1E]">
          Print Volume Trend (Pages)
        </h3>
        <span className="text-[11px] font-semibold text-[#64748B]">
          Peak: {analytics.peakPeriodLabel}
        </span>
      </div>

      {buckets.length === 0 ? (
        <div className="py-12 text-center text-xs text-[#64748B]">
          No completed print volume in this period yet.
        </div>
      ) : (
        <div className="h-44 flex items-end gap-2 pt-4 border-b border-[#E2E8F0] overflow-x-auto">
          {buckets.map((b) => {
            const bwH = Math.round((b.bwPages / maxVal) * 120);
            const colH = Math.round((b.colorPages / maxVal) * 120);
            return (
              <div
                key={b.label}
                className="flex-1 min-w-[34px] flex flex-col items-center justify-end gap-1 h-full"
              >
                <span className="text-[10px] font-bold text-[#475569] tabular-nums">
                  {b.totalPages}
                </span>
                <div className="w-full max-w-[30px] flex flex-col-reverse rounded-t-md overflow-hidden">
                  {b.bwPages > 0 && (
                    <div
                      style={{ height: `${Math.max(bwH, 4)}px` }}
                      className="bg-[#0B1D33]"
                      title={`B&W: ${b.bwPages}`}
                    />
                  )}
                  {b.colorPages > 0 && (
                    <div
                      style={{ height: `${Math.max(colH, 4)}px` }}
                      className="bg-[#2C76FF]"
                      title={`Color: ${b.colorPages}`}
                    />
                  )}
                </div>
                <span className="text-[10px] font-semibold text-[#64748B] truncate max-w-full">
                  {b.label}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex items-center gap-4 text-xs text-[#64748B]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-[#0B1D33]" />
          HP M208dw (B&amp;W)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs bg-[#2C76FF]" />
          Epson L8050 (Color)
        </span>
      </div>
    </Card>
  );
}

export function PrintModeChart({ analytics }: { analytics: AnalyticsSummary }) {
  const { hp, epson } = analytics.printerBreakdown;
  const total = Math.max(hp.pages + epson.pages, 1);
  const hpPct = Math.round((hp.pages / total) * 100);
  const epsonPct = 100 - hpPct;

  return (
    <Card className="space-y-4">
      <h3 className="text-sm font-bold text-[#1E1E1E]">
        Printer &amp; Mode Split
      </h3>

      <div className="space-y-3 text-xs">
        <div className="space-y-1">
          <div className="flex justify-between font-semibold">
            <span>HP LaserJet M208dw (B&amp;W)</span>
            <span>
              {hp.pages} pages ({hp.jobs} jobs)
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-[#EEF2F7] overflow-hidden">
            <div
              style={{ width: `${hp.pages > 0 ? hpPct : 0}%` }}
              className="h-full bg-[#0B1D33] rounded-full"
            />
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between font-semibold">
            <span>Epson EcoTank L8050 (Color)</span>
            <span>
              {epson.pages} pages ({epson.jobs} jobs)
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-[#EEF2F7] overflow-hidden">
            <div
              style={{ width: `${epson.pages > 0 ? epsonPct : 0}%` }}
              className="h-full bg-[#2C76FF] rounded-full"
            />
          </div>
        </div>
      </div>

      <div className="pt-3 border-t border-[#E2E8F0] grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-xl bg-[#F8FAFC] p-2.5">
          <div className="text-[#64748B]">Failed Jobs</div>
          <div className="font-bold text-[#1E1E1E]">
            {analytics.kpis.failedJobs}
          </div>
        </div>
        <div className="rounded-xl bg-[#F8FAFC] p-2.5">
          <div className="text-[#64748B]">Rejected Jobs</div>
          <div className="font-bold text-[#1E1E1E]">
            {analytics.kpis.rejectedJobs}
          </div>
        </div>
      </div>
    </Card>
  );
}

export function PrinterStatusCards({
  systemStatus,
}: {
  systemStatus: SystemStatusResponse | null;
}) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
      <Card className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[#64748B]">
            Windows Print PC
          </span>
          <StatusBadge tone={systemStatus?.agentOnline ? "success" : "error"}>
            {systemStatus?.agentOnline ? "Online" : "Offline"}
          </StatusBadge>
        </div>
        <div className="text-sm font-bold text-[#1E1E1E]">
          {systemStatus?.pcName || "Waiting for Office PC"}
        </div>
        <div className="text-xs text-[#64748B]">
          Last seen:{" "}
          {systemStatus?.lastSeenAt
            ? new Date(systemStatus.lastSeenAt).toLocaleTimeString()
            : "Never"}
        </div>
      </Card>

      <Card className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[#64748B]">
            HP LaserJet M208dw
          </span>
          <StatusBadge tone={systemStatus?.hp.online ? "success" : "error"}>
            {systemStatus?.hp.online ? "Ready" : "Offline"}
          </StatusBadge>
        </div>
        <div className="text-sm font-bold text-[#1E1E1E]">
          B&amp;W + Auto Duplex ({systemStatus?.hpQueueCount ?? 0} queued)
        </div>
        <div className="text-xs text-[#64748B]">
          {systemStatus && (!systemStatus.agentOnline || !systemStatus.hp.online)
            ? explainPrinterStatus(
                "HP LaserJet M208dw",
                systemStatus.hp,
                systemStatus.agentOnline
              ).summary
            : systemStatus?.hp.pageCount
              ? `Lifetime counter: ${systemStatus.hp.pageCount.toLocaleString("en-IN")} pages`
              : systemStatus?.hp.detail}
        </div>
      </Card>

      <Card className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-[#64748B]">
            Epson EcoTank L8050
          </span>
          <StatusBadge tone={systemStatus?.epson.online ? "success" : "error"}>
            {systemStatus?.epson.online ? "Ready" : "Offline"}
          </StatusBadge>
        </div>
        <div className="text-sm font-bold text-[#1E1E1E]">
          Color Single-sided ({systemStatus?.epsonQueueCount ?? 0} queued)
        </div>
        <div className="text-xs text-[#64748B]">
          {systemStatus && (!systemStatus.agentOnline || !systemStatus.epson.online)
            ? explainPrinterStatus(
                "Epson EcoTank L8050",
                systemStatus.epson,
                systemStatus.agentOnline
              ).summary
            : systemStatus?.epson.detail}
        </div>
      </Card>
    </div>
  );
}

export function EmployeeUsageTable({
  analytics,
}: {
  analytics: AnalyticsSummary;
}) {
  return (
    <Card className="p-0 overflow-hidden">
      <div className="px-4 py-3 border-b border-[#E2E8F0] flex items-center justify-between">
        <h3 className="text-sm font-bold text-[#1E1E1E]">
          Top Print Consumers
        </h3>
        <span className="text-xs text-[#64748B]">
          {analytics.topConsumers.length} active printer(s)
        </span>
      </div>
      {analytics.topConsumers.length === 0 ? (
        <div className="p-6 text-center text-xs text-[#64748B]">
          No completed print jobs in this period yet.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
              <tr>
                <th className="py-2.5 px-3">Rank</th>
                <th className="py-2.5 px-3">Employee</th>
                <th className="py-2.5 px-3">Role</th>
                <th className="py-2.5 px-3">Jobs</th>
                <th className="py-2.5 px-3">B&amp;W</th>
                <th className="py-2.5 px-3">Color</th>
                <th className="py-2.5 px-3">Total</th>
                <th className="py-2.5 px-3">Est. Spend</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {analytics.topConsumers.slice(0, 15).map((row, idx) => (
                <tr key={row.email} className="hover:bg-[#F8FAFC]">
                  <td className="py-2.5 px-3 font-bold">#{idx + 1}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-bold text-[#1E1E1E]">{row.name}</div>
                    <div className="text-[11px] text-[#64748B]">
                      {row.email}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <StatusBadge
                      tone={
                        row.role === "super_admin" ||
                        row.role === "operations_admin"
                          ? "primary"
                          : "neutral"
                      }
                    >
                      {row.role.replace("_", " ")}
                    </StatusBadge>
                  </td>
                  <td className="py-2.5 px-3 tabular-nums">{row.jobs}</td>
                  <td className="py-2.5 px-3 tabular-nums">{row.bwPages}</td>
                  <td className="py-2.5 px-3 tabular-nums">{row.colorPages}</td>
                  <td className="py-2.5 px-3 font-bold tabular-nums">
                    {row.totalPages}
                  </td>
                  <td className="py-2.5 px-3 font-semibold tabular-nums">
                    {formatRupeesFromPaise(row.estimatedCostPaise)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
