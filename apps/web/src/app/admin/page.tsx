"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Download,
  LogOut,
  Monitor,
  QrCode,
  RefreshCw,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import { ApplyWizzLogo } from "@/components/ui/ApplyWizzLogo";
import { Button, Card, StatusBadge } from "@/components/ui/Primitives";
import { PRINTER_LABELS } from "@/lib/constants";
import { useVisibilityPoll } from "@/lib/use-visibility-poll";
import type { PrintJobRecord, SystemStatusResponse } from "@/types/print";

interface AdminEmployeeRow {
  email: string;
  name: string;
  employee_id: string;
  active: boolean;
}

export default function AdminDashboardPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<PrintJobRecord[]>([]);
  const [recent, setRecent] = useState<PrintJobRecord[]>([]);
  const [systemStatus, setSystemStatus] = useState<SystemStatusResponse | null>(
    null
  );
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [savingSetting, setSavingSetting] = useState(false);

  const [employees, setEmployees] = useState<AdminEmployeeRow[]>([]);
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newEmpId, setNewEmpId] = useState("");
  const [bulkText, setBulkText] = useState("");
  const [showBulk, setShowBulk] = useState(false);
  const [empFeedback, setEmpFeedback] = useState<string | null>(null);
  const [savingEmp, setSavingEmp] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const [res, empRes] = await Promise.all([
        fetch("/api/admin/dashboard", { cache: "no-store" }),
        fetch("/api/admin/employees", { cache: "no-store" }),
      ]);
      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setPending(data.pendingApprovals || []);
        setRecent(data.recentJobs || []);
        setSystemStatus(data.systemStatus || null);
      }
      if (empRes.ok) {
        const empData = await empRes.json();
        setEmployees(empData.employees || []);
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useVisibilityPoll(loadDashboard, 5000, true);

  async function handleApprove(id: string) {
    setBusyJobId(id);
    try {
      await fetch(`/api/admin/jobs/${id}/approve`, { method: "POST" });
      await loadDashboard();
    } finally {
      setBusyJobId(null);
    }
  }

  async function handleReject(id: string) {
    setBusyJobId(id);
    try {
      await fetch(`/api/admin/jobs/${id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Declined by Office Admin" }),
      });
      await loadDashboard();
    } finally {
      setBusyJobId(null);
    }
  }

  async function handleToggleFallback() {
    if (!systemStatus) return;
    setSavingSetting(true);
    try {
      await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bwFallbackToEpson: !systemStatus.bwFallbackToEpson,
        }),
      });
      await loadDashboard();
    } finally {
      setSavingSetting(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/login", { method: "DELETE" });
    router.replace("/admin/login");
  }

  async function handleAddEmployee(e: React.FormEvent) {
    e.preventDefault();
    setEmpFeedback(null);
    setSavingEmp(true);
    try {
      const res = await fetch("/api/admin/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: newEmail.trim(),
          name: newName.trim(),
          employeeId: newEmpId.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add employee.");
      setNewEmail("");
      setNewName("");
      setNewEmpId("");
      setEmpFeedback("Employee saved to Supabase ✓");
      await loadDashboard();
    } catch (err) {
      setEmpFeedback(err instanceof Error ? err.message : "Failed.");
    } finally {
      setSavingEmp(false);
    }
  }

  async function handleBulkImport() {
    setEmpFeedback(null);
    setSavingEmp(true);
    try {
      const res = await fetch("/api/admin/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bulkText }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import failed.");
      setBulkText("");
      setShowBulk(false);
      setEmpFeedback(`Imported ${data.count} employee(s) ✓`);
      await loadDashboard();
    } catch (err) {
      setEmpFeedback(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setSavingEmp(false);
    }
  }

  async function handleToggleEmployee(emp: AdminEmployeeRow) {
    await fetch("/api/admin/employees", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: emp.email, active: !emp.active }),
    });
    await loadDashboard();
  }

  if (loading) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center text-sm text-[#64748B]">
        Loading Admin Dashboard...
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#F5F5F5]">
      <header className="bg-[#0B1D33] text-white sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <ApplyWizzLogo dark subtitle="ADMIN" />
            <p className="text-xs text-white/70 mt-0.5">
              Approvals (&gt; {systemStatus?.approvalPageThreshold ?? 10} pages)
              &amp; ITS-WIFI Printer Health
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/admin/poster"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full bg-[#29FE29] text-[#1E1E1E] text-xs font-bold hover:bg-[#22E522]"
            >
              <QrCode className="w-4 h-4" />
              QR Poster
            </Link>
            <Button
              variant="secondary"
              onClick={() => void loadDashboard()}
              className="min-h-[40px] px-3.5 text-xs"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </Button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 text-xs font-semibold text-white/80 hover:text-white cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Card className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#64748B] inline-flex items-center gap-1.5">
                <Monitor className="w-4 h-4" />
                Windows Print PC
              </span>
              <StatusBadge tone={systemStatus?.agentOnline ? "success" : "error"}>
                {systemStatus?.agentOnline ? "Online" : "Offline"}
              </StatusBadge>
            </div>
            <div className="text-sm font-bold">
              {systemStatus?.pcName || "Not connected yet"}
            </div>
            <div className="text-xs text-[#64748B]">
              {systemStatus?.lastSeenAt
                ? `Last seen: ${new Date(systemStatus.lastSeenAt).toLocaleTimeString()}`
                : "Start windows-agent/agent.py on office PC"}
            </div>
          </Card>

          <Card className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#64748B]">
                HP LaserJet M208dw
              </span>
              <StatusBadge tone={systemStatus?.hp.online ? "success" : "error"}>
                {systemStatus?.hp.online ? "Ready" : "OFF"}
              </StatusBadge>
            </div>
            <div className="text-sm font-bold">
              B&amp;W + Auto Duplex ({systemStatus?.hpQueueCount ?? 0} queued)
            </div>
            <div className="text-xs text-[#64748B]">
              {systemStatus?.hp.detail || "No telemetry"}
            </div>
          </Card>

          <Card className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#64748B]">
                Epson EcoTank L8050
              </span>
              <StatusBadge
                tone={systemStatus?.epson.online ? "success" : "error"}
              >
                {systemStatus?.epson.online ? "Ready" : "OFF"}
              </StatusBadge>
            </div>
            <div className="text-sm font-bold">
              Color Single-sided ({systemStatus?.epsonQueueCount ?? 0} queued)
            </div>
            <div className="text-xs text-[#64748B]">
              {systemStatus?.epson.detail || "No telemetry"}
            </div>
          </Card>
        </section>

        <Card className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold">
              Allow Black &amp; White Fallback on Epson L8050
            </div>
            <div className="text-xs text-[#64748B]">
              If HP M208dw is offline, print B&amp;W single-sided jobs on Epson
              automatically.
            </div>
          </div>
          <Button
            variant={systemStatus?.bwFallbackToEpson ? "green" : "secondary"}
            disabled={savingSetting}
            onClick={() => void handleToggleFallback()}
          >
            {systemStatus?.bwFallbackToEpson ? "Fallback Enabled" : "Fallback Off"}
          </Button>
        </Card>

        <section className="space-y-3">
          <h2 className="text-sm font-bold">
            Pending Approvals ({pending.length})
          </h2>

          {pending.length === 0 ? (
            <Card className="text-center py-8 text-sm text-[#64748B]">
              No print jobs waiting for approval ✓
            </Card>
          ) : (
            <div className="space-y-3">
              {pending.map((job) => (
                <Card
                  key={job.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-[#FFDE59] bg-[#FFDE59]/20"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold truncate">
                        {job.file_name}
                      </span>
                      <StatusBadge tone="warning">
                        {job.total_print_pages} total pages
                      </StatusBadge>
                    </div>
                    <div className="text-xs text-[#475569]">
                      <strong>{job.employee_name || job.employee_email}</strong>{" "}
                      ({job.employee_email}) •{" "}
                      {job.color_mode === "color" ? "Color" : "B&W"} •{" "}
                      {PRINTER_LABELS[job.target_printer]} • {job.sides} •{" "}
                      {job.copies} {job.copies === 1 ? "copy" : "copies"}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="green"
                      disabled={busyJobId === job.id}
                      onClick={() => void handleApprove(job.id)}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Approve
                    </Button>
                    <Button
                      variant="danger"
                      disabled={busyJobId === job.id}
                      onClick={() => void handleReject(job.id)}
                    >
                      <XCircle className="w-4 h-4" />
                      Reject
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>

        {/* Employees Directory (Supabase) */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold inline-flex items-center gap-2">
              <Users className="w-4 h-4 text-[#2C76FF]" />
              Authorized Employees ({employees.filter((e) => e.active).length} active)
            </h2>
            <Button
              variant="secondary"
              onClick={() => setShowBulk((v) => !v)}
              className="min-h-[36px] px-3 text-xs"
            >
              {showBulk ? "Close Bulk Import" : "Bulk Paste Emails / CSV"}
            </Button>
          </div>

          <Card className="space-y-4">
            <form
              onSubmit={(e) => void handleAddEmployee(e)}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2"
            >
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="name@applywizz.ai"
                className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] text-sm"
              />
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Full Name"
                className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] text-sm"
              />
              <input
                type="text"
                value={newEmpId}
                onChange={(e) => setNewEmpId(e.target.value)}
                placeholder="Emp ID (e.g. AW-105)"
                className="min-h-[42px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] text-sm"
              />
              <Button type="submit" disabled={savingEmp}>
                <UserPlus className="w-4 h-4" />
                Add Employee
              </Button>
            </form>

            {showBulk && (
              <div className="space-y-2 pt-2 border-t border-[#E2E8F0]">
                <textarea
                  rows={4}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={"Paste lines: email,name,employeeId\nalex@applywizz.ai,Alex Sharma,AW-101\npriya@applywizz.ai,Priya Nair,AW-102"}
                  className="w-full p-3 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] text-xs font-mono"
                />
                <Button
                  type="button"
                  disabled={savingEmp || !bulkText.trim()}
                  onClick={() => void handleBulkImport()}
                >
                  Import Employees
                </Button>
              </div>
            )}

            {empFeedback && (
              <p className="text-xs font-semibold text-[#2C76FF]">
                {empFeedback}
              </p>
            )}

            <div className="divide-y divide-[#E2E8F0] max-h-64 overflow-y-auto text-xs">
              {employees.length === 0 ? (
                <div className="py-4 text-center text-[#64748B]">
                  No employees added yet. Add @applywizz.ai emails above.
                </div>
              ) : (
                employees.map((emp) => (
                  <div
                    key={emp.email}
                    className="py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-[#1E1E1E]">
                        {emp.email}
                      </span>
                      {(emp.name || emp.employee_id) && (
                        <span className="text-[#64748B] ml-2">
                          {emp.name} {emp.employee_id ? `(${emp.employee_id})` : ""}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleEmployee(emp)}
                      className={`px-3 py-1 rounded-full font-semibold cursor-pointer ${
                        emp.active
                          ? "bg-[#29FE29]/25 text-[#1E1E1E] border border-[#29FE29]"
                          : "bg-[#FF5C5C]/15 text-[#B91C1C]"
                      }`}
                    >
                      {emp.active ? "Active" : "Inactive"}
                    </button>
                  </div>
                ))
              )}
            </div>
          </Card>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">Recent Print History</h2>
            <a
              href="/api/admin/export-logs"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-[#E2E8F0] bg-white text-xs font-semibold text-[#1E1E1E] hover:bg-[#F5F5F5]"
            >
              <Download className="w-3.5 h-3.5 text-[#2C76FF]" />
              Export CSV
            </a>
          </div>
          <Card className="p-0 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F5F5F5] border-b border-[#E2E8F0] text-[#475569]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Employee</th>
                  <th className="px-4 py-3 font-semibold">File</th>
                  <th className="px-4 py-3 font-semibold">Pages</th>
                  <th className="px-4 py-3 font-semibold">Printer</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Time</th>
                  <th className="px-4 py-3 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {recent.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-6 text-center text-[#64748B]"
                    >
                      No print jobs recorded yet.
                    </td>
                  </tr>
                ) : (
                  recent.map((job) => (
                    <tr key={job.id}>
                      <td className="px-4 py-3 font-semibold">
                        {job.employee_email}
                      </td>
                      <td className="px-4 py-3 max-w-[180px] truncate">
                        {job.file_name}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {job.total_print_pages} ({job.copies}×)
                      </td>
                      <td className="px-4 py-3">
                        {job.color_mode === "color" ? "Epson Color" : "HP B&W"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          tone={
                            job.status === "completed"
                              ? "success"
                              : job.status === "pending_approval"
                                ? "warning"
                                : job.status === "failed" ||
                                    job.status === "rejected"
                                  ? "error"
                                  : "primary"
                          }
                        >
                          {job.status}
                        </StatusBadge>
                      </td>
                      <td className="px-4 py-3 text-[#64748B]">
                        {new Date(job.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        {job.status === "queued" ? (
                          <button
                            type="button"
                            disabled={busyJobId === job.id}
                            onClick={() => void handleReject(job.id)}
                            className="px-2.5 py-1 rounded-full bg-[#FF5C5C]/15 text-[#B91C1C] font-semibold hover:bg-[#FF5C5C]/25 cursor-pointer disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        ) : (
                          <span className="text-[#94A3B8]">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </Card>
        </section>
      </main>
    </div>
  );
}
