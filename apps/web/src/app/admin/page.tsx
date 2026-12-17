"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { AdminNavigation } from "@/components/admin/AdminNavigation";
import {
  AnalyticsOverview,
  EmployeeUsageTable,
  PrintModeChart,
  PrintVolumeChart,
  PrinterStatusCards,
} from "@/components/admin/AnalyticsWidgets";
import { ApprovalDialog } from "@/components/admin/ApprovalDialog";
import { Button, Card, StatusBadge } from "@/components/ui/Primitives";
import type { AnalyticsSummary } from "@/lib/analytics";
import { PRINTER_LABELS } from "@/lib/constants";
import type { ReportingRangeKey } from "@/lib/reporting-period";
import { useVisibilityPoll } from "@/lib/use-visibility-poll";
import type {
  EmployeeRole,
  PrinterIssueRecord,
  PrintJobRecord,
  ShiftChecklistRecord,
  SystemStatusResponse,
} from "@/types/print";

export default function AdminOverviewPage() {
  const router = useRouter();
  const [range, setRange] = useState<ReportingRangeKey>("month");
  const [loading, setLoading] = useState(true);
  const [actor, setActor] = useState<{ email: string; role: EmployeeRole }>({
    email: "",
    role: "super_admin",
  });
  const [pending, setPending] = useState<PrintJobRecord[]>([]);
  const [systemStatus, setSystemStatus] = useState<SystemStatusResponse | null>(
    null
  );
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [checklists, setChecklists] = useState<ShiftChecklistRecord[]>([]);
  const [issues, setIssues] = useState<PrinterIssueRecord[]>([]);
  const [todayDate, setTodayDate] = useState("");
  const [dialogJob, setDialogJob] = useState<PrintJobRecord | null>(null);
  const [dialogMode, setDialogMode] = useState<"approve" | "reject" | null>(
    null
  );
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [dashRes, analyticsRes, opsRes] = await Promise.all([
        fetch("/api/admin/dashboard", { cache: "no-store" }),
        fetch(`/api/admin/analytics?range=${range}`, { cache: "no-store" }),
        fetch("/api/admin/operations", { cache: "no-store" }),
      ]);
      if (dashRes.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (dashRes.ok) {
        const d = await dashRes.json();
        if (d.actor) setActor(d.actor);
        setPending(d.pendingApprovals || []);
        setSystemStatus(d.systemStatus || null);
      }
      if (analyticsRes.ok) {
        const a = await analyticsRes.json();
        setAnalytics(a.analytics || null);
      }
      if (opsRes.ok) {
        const o = await opsRes.json();
        setChecklists(o.checklists || []);
        setIssues(o.issues || []);
        setTodayDate(o.today || "");
      }
    } finally {
      setLoading(false);
    }
  }, [range, router]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useVisibilityPoll(loadAll, 8000, true);

  async function handleConfirmApprove(jobId: string) {
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/jobs/${jobId}/approve`, {
        method: "POST",
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Approval failed");
      }
      setDialogJob(null);
      setDialogMode(null);
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Approval failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmReject(jobId: string, reason: string) {
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/jobs/${jobId}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Decline failed");
      }
      setDialogJob(null);
      setDialogMode(null);
      await loadAll();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Decline failed");
    } finally {
      setBusy(false);
    }
  }

  const openIssues = issues.filter((i) => i.status !== "resolved");
  const todayChecklists = checklists.filter((c) => c.shift_date === todayDate);

  return (
    <div className="min-h-[100dvh] bg-[#F5F5F5]">
      <AdminNavigation actorEmail={actor.email} actorRole={actor.role} />

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {actionError && (
          <Card className="border-[#FF5C5C] bg-[#FF5C5C]/10 text-xs font-semibold text-[#B91C1C]">
            {actionError}
          </Card>
        )}

        {/* Row 1: Attention Alerts */}
        {(pending.length > 0 ||
          openIssues.length > 0 ||
          (systemStatus && (!systemStatus.agentOnline || !systemStatus.hp.online || !systemStatus.epson.online))) && (
          <div className="flex flex-wrap gap-2">
            {pending.length > 0 && (
              <StatusBadge tone="warning">
                <AlertTriangle className="w-3.5 h-3.5" />
                {pending.length} pending approval(s)
              </StatusBadge>
            )}
            {openIssues.length > 0 && (
              <StatusBadge tone="error">
                <AlertTriangle className="w-3.5 h-3.5" />
                {openIssues.length} open printer issue(s)
              </StatusBadge>
            )}
            {systemStatus && !systemStatus.agentOnline && (
              <StatusBadge tone="error">Office Print PC Offline</StatusBadge>
            )}
          </div>
        )}

        {/* Toolbar + Date Range Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-bold text-[#1E1E1E]">
              Management Overview
            </h1>
            <p className="text-xs text-[#64748B]">
              Real-time usage, expenditure, approvals, and shift operations.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-white p-1 gap-1 text-xs font-semibold">
              {(
                [
                  ["today", "Today"],
                  ["week", "This Week"],
                  ["month", "This Month"],
                  ["all", "All Time"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setRange(key)}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                    range === key
                      ? "bg-[#2C76FF] text-white"
                      : "text-[#64748B] hover:text-[#1E1E1E]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void loadAll()}
              aria-label="Refresh overview"
              className="w-9 h-9 rounded-xl border border-[#E2E8F0] bg-white flex items-center justify-center cursor-pointer hover:bg-[#F8FAFC]"
            >
              <RefreshCw className="w-4 h-4 text-[#475569]" />
            </button>
          </div>
        </div>

        {/* Row 2 & 3: Management KPIs & Charts */}
        {loading || !analytics ? (
          <Card className="py-10 text-center text-sm text-[#64748B]">
            Loading analytics...
          </Card>
        ) : (
          <>
            <AnalyticsOverview analytics={analytics} />
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="lg:col-span-2">
                <PrintVolumeChart analytics={analytics} />
              </div>
              <PrintModeChart analytics={analytics} />
            </div>
          </>
        )}

        {/* Row 4: Live Printer Status */}
        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
            Live Printers &amp; Print PC
          </h2>
          <PrinterStatusCards systemStatus={systemStatus} />
        </section>

        {/* Pending Approvals Quick Queue */}
        {pending.length > 0 && (
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                Pending Approvals ({pending.length})
              </h2>
              <Link
                href="/admin/approvals"
                className="text-xs font-bold text-[#2C76FF]"
              >
                Open Approvals →
              </Link>
            </div>
            <div className="space-y-2">
              {pending.map((job) => (
                <Card
                  key={job.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold truncate">
                        {job.file_name}
                      </span>
                      <StatusBadge tone="warning">
                        {job.total_print_pages} pages
                      </StatusBadge>
                    </div>
                    <div className="text-xs text-[#64748B]">
                      {job.employee_email} • {PRINTER_LABELS[job.target_printer]}
                      {job.request_reason ? ` • "${job.request_reason}"` : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="green"
                      onClick={() => {
                        setDialogJob(job);
                        setDialogMode("approve");
                      }}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Approve
                    </Button>
                    <Button
                      variant="danger"
                      onClick={() => {
                        setDialogJob(job);
                        setDialogMode("reject");
                      }}
                    >
                      <XCircle className="w-4 h-4" />
                      Decline
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          </section>
        )}

        {/* Row 5: Office Operations Summary */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
              Office Operations (Today: {todayDate || "—"})
            </h2>
            <Link
              href="/admin/operations"
              className="text-xs font-bold text-[#2C76FF]"
            >
              Manage Shifts &amp; Issues →
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Card className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <ClipboardCheck className="w-5 h-5 text-[#2C76FF]" />
                <div>
                  <div className="text-sm font-bold">Morning &amp; Night Shifts</div>
                  <div className="text-xs text-[#64748B]">
                    {todayChecklists.length} checklist(s) submitted today
                  </div>
                </div>
              </div>
              <StatusBadge
                tone={todayChecklists.length >= 2 ? "success" : "warning"}
              >
                {todayChecklists.length}/2 Done
              </StatusBadge>
            </Card>
            <Card className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-[#FF5C5C]" />
                <div>
                  <div className="text-sm font-bold">Printer Issues</div>
                  <div className="text-xs text-[#64748B]">
                    {openIssues.length} active issue(s) reported
                  </div>
                </div>
              </div>
              <StatusBadge tone={openIssues.length === 0 ? "success" : "error"}>
                {openIssues.length === 0 ? "All Clear" : `${openIssues.length} Open`}
              </StatusBadge>
            </Card>
          </div>
        </section>

        {/* Row 6: Employee Consumption */}
        {analytics && <EmployeeUsageTable analytics={analytics} />}
      </main>

      <ApprovalDialog
        job={dialogJob}
        mode={dialogMode}
        busy={busy}
        onClose={() => {
          setDialogJob(null);
          setDialogMode(null);
        }}
        onConfirmApprove={handleConfirmApprove}
        onConfirmReject={handleConfirmReject}
      />
    </div>
  );
}
