"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { AdminNavigation } from "@/components/admin/AdminNavigation";
import {
  AnalyticsOverview,
  EmployeeUsageTable,
} from "@/components/admin/AnalyticsWidgets";
import { Card, StatusBadge } from "@/components/ui/Primitives";
import type { AnalyticsSummary } from "@/lib/analytics";
import { PRINTER_LABELS } from "@/lib/constants";
import type { ReportingRangeKey } from "@/lib/reporting-period";
import type { EmployeeRole, PrintJobRecord } from "@/types/print";

export default function AdminReportsPage() {
  const router = useRouter();
  const [range, setRange] = useState<ReportingRangeKey>("month");
  const [actor, setActor] = useState<{ email: string; role: EmployeeRole }>({
    email: "",
    role: "super_admin",
  });
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [recentJobs, setRecentJobs] = useState<PrintJobRecord[]>([]);
  const [filterEmail, setFilterEmail] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");

  const load = useCallback(async () => {
    const [aRes, dRes] = await Promise.all([
      fetch(`/api/admin/analytics?range=${range}`, { cache: "no-store" }),
      fetch("/api/admin/dashboard", { cache: "no-store" }),
    ]);
    if (aRes.status === 401 || dRes.status === 401) {
      router.replace("/admin/login");
      return;
    }
    if (aRes.ok) {
      const a = await aRes.json();
      setAnalytics(a.analytics || null);
      if (a.actor) setActor(a.actor);
    }
    if (dRes.ok) {
      const d = await dRes.json();
      setRecentJobs(d.recentJobs || []);
    }
  }, [range, router]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const filteredJobs = recentJobs.filter((j) => {
    if (filterStatus !== "all" && j.status !== filterStatus) return false;
    if (
      filterEmail.trim() &&
      !j.employee_email.toLowerCase().includes(filterEmail.trim().toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  return (
    <div className="min-h-[100dvh] bg-[#F5F5F5]">
      <AdminNavigation actorEmail={actor.email} actorRole={actor.role} />
      <main className="max-w-6xl mx-auto px-4 py-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-lg font-bold">Analytics &amp; Print Reports</h1>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-white p-1 gap-1 text-xs font-semibold">
              {(["today", "week", "month", "all"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setRange(k)}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer capitalize ${
                    range === k ? "bg-[#2C76FF] text-white" : "text-[#64748B]"
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>
            <a
              href={`/api/admin/export-logs?range=${range}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#E2E8F0] bg-white text-xs font-semibold text-[#1E1E1E] hover:bg-[#F8FAFC]"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </a>
          </div>
        </div>

        {analytics && (
          <>
            <AnalyticsOverview analytics={analytics} />
            <EmployeeUsageTable analytics={analytics} />
          </>
        )}

        <Card className="p-0 overflow-hidden">
          <div className="p-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold">Filtered Print Logs</h2>
            <div className="flex gap-2">
              <input
                type="search"
                value={filterEmail}
                onChange={(e) => setFilterEmail(e.target.value)}
                placeholder="Filter by employee..."
                className="px-3 py-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs"
              />
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold"
              >
                <option value="all">All statuses</option>
                <option value="completed">completed</option>
                <option value="failed">failed</option>
                <option value="rejected">rejected</option>
                <option value="queued">queued</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                <tr>
                  <th className="py-2.5 px-3">Employee</th>
                  <th className="py-2.5 px-3">File</th>
                  <th className="py-2.5 px-3">Printer</th>
                  <th className="py-2.5 px-3">Pages</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredJobs.map((j) => (
                  <tr key={j.id}>
                    <td className="py-2 px-3 font-medium">{j.employee_email}</td>
                    <td className="py-2 px-3 max-w-[200px] truncate">
                      {j.file_name}
                    </td>
                    <td className="py-2 px-3">
                      {PRINTER_LABELS[j.target_printer]}
                    </td>
                    <td className="py-2 px-3">{j.total_print_pages}</td>
                    <td className="py-2 px-3">
                      <StatusBadge
                        tone={
                          j.status === "completed"
                            ? "success"
                            : j.status === "failed" || j.status === "rejected"
                              ? "error"
                              : "warning"
                        }
                      >
                        {j.status}
                      </StatusBadge>
                    </td>
                    <td className="py-2 px-3 text-[#64748B]">
                      {new Date(j.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </main>
    </div>
  );
}
