"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  LogOut,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { PrinterStatusCards } from "@/components/admin/AnalyticsWidgets";
import { PrinterReconfirmDialog } from "@/components/operator/PrinterReconfirmDialog";
import { ApplyWizzLogo } from "@/components/ui/ApplyWizzLogo";
import { Button, Card, StatusBadge } from "@/components/ui/Primitives";
import { PRINTER_LABELS } from "@/lib/constants";
import { explainPrinterStatus } from "@/lib/format";
import type {
  PrinterId,
  PrinterIssueRecord,
  ShiftChecklistRecord,
  ShiftName,
  SystemStatusResponse,
} from "@/types/print";

interface OperatorPendingItem {
  id: string;
  employeeEmail: string;
  employeeName: string | null;
  fileName: string;
  totalPrintPages: number;
  copies: number;
  selectedPageCount: number;
  colorMode: "bw" | "color";
  sides: "single" | "double";
  targetPrinter: PrinterId;
  requestReason?: string | null;
  createdAt: string;
  canApprove: boolean;
}

export default function OperatorConsolePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [actorEmail, setActorEmail] = useState("");
  const [actorRole, setActorRole] = useState("");
  const [shift, setShift] = useState<ShiftName>("morning");
  const [hpChecked, setHpChecked] = useState(true);
  const [epsonChecked, setEpsonChecked] = useState(true);
  const [paperChecked, setPaperChecked] = useState(true);
  const [consumablesChecked, setConsumablesChecked] = useState(true);
  const [notes, setNotes] = useState("");
  const [checklists, setChecklists] = useState<ShiftChecklistRecord[]>([]);
  const [issues, setIssues] = useState<PrinterIssueRecord[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<OperatorPendingItem[]>(
    []
  );
  const [systemStatus, setSystemStatus] = useState<SystemStatusResponse | null>(
    null
  );
  const [issuePrinter, setIssuePrinter] = useState<
    "hp_m208dw" | "epson_l8050" | "general"
  >("hp_m208dw");
  const [issueType, setIssueType] =
    useState<PrinterIssueRecord["issue_type"]>("paper_out");
  const [issueDesc, setIssueDesc] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [focusedPrinter, setFocusedPrinter] = useState<PrinterId | null>(null);
  const [reconfirmPrinter, setReconfirmPrinter] = useState<PrinterId | null>(
    null
  );

  const load = useCallback(async (): Promise<SystemStatusResponse | null> => {
    try {
      const [cRes, iRes, qRes] = await Promise.all([
        fetch("/api/operator/checklist", { cache: "no-store" }),
        fetch("/api/operator/issues", { cache: "no-store" }),
        fetch("/api/operator/queue", { cache: "no-store" }),
      ]);
      if (cRes.status === 401) {
        const nextUrl = `${window.location.pathname}${window.location.search}`;
        const emailHint = new URLSearchParams(window.location.search).get(
          "email"
        );
        const loginUrl = `/admin/login?next=${encodeURIComponent(nextUrl)}${emailHint ? `&email=${encodeURIComponent(emailHint)}` : ""}`;
        router.replace(loginUrl);
        return null;
      }
      if (cRes.ok) {
        const c = await cRes.json();
        setActorEmail(c.actor?.email || "");
        setActorRole(c.actor?.role || "");
        if (c.actor?.shift === "morning" || c.actor?.shift === "night") {
          setShift(c.actor.shift);
        }
        setChecklists(c.checklists || []);
      }
      if (iRes.ok) {
        const i = await iRes.json();
        setIssues(i.issues || []);
      }
      if (qRes.ok) {
        const q = await qRes.json();
        const status = (q.systemStatus ?? null) as SystemStatusResponse | null;
        setSystemStatus(status);
        setPendingApprovals(q.pendingApprovals ?? []);
        return status;
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const t = setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const checkPrinter = params.get("checkPrinter");
      const response = params.get("response");
      if (checkPrinter === "hp_m208dw" || checkPrinter === "epson_l8050") {
        setFocusedPrinter(checkPrinter);
        if (response === "physically_on") {
          setReconfirmPrinter(checkPrinter);
        }
      }
      void load();
    }, 0);
    return () => clearTimeout(t);
  }, [load]);

  async function submitChecklist(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setErrMsg(null);
    const res = await fetch("/api/operator/checklist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        shift,
        hpChecked,
        epsonChecked,
        paperChecked,
        consumablesChecked,
        notes,
      }),
    });
    if (res.ok) {
      setMsg("Shift checklist & handover saved ✓");
      setNotes("");
      await load();
    } else {
      setErrMsg("Could not save checklist.");
    }
  }

  async function logQuickRefill() {
    setMsg(null);
    setErrMsg(null);
    const res = await fetch("/api/operator/checklist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        shift,
        hpChecked: true,
        epsonChecked: true,
        paperChecked: true,
        consumablesChecked: true,
        notes: "A4 paper tray refilled cleanly.",
      }),
    });
    if (res.ok) {
      setMsg("A4 Paper refill logged for shift ✓");
      await load();
    }
  }

  async function submitIssue(e: React.FormEvent) {
    e.preventDefault();
    if (!issueDesc.trim()) return;
    setMsg(null);
    setErrMsg(null);
    const res = await fetch("/api/operator/issues", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        printerId: issuePrinter,
        issueType,
        description: issueDesc,
      }),
    });
    if (res.ok) {
      setIssueDesc("");
      setMsg("Issue reported & escalated to Manisha ✓");
      await load();
    }
  }

  async function resolveIssue(id: string) {
    setBusyId(id);
    setErrMsg(null);
    try {
      const res = await fetch("/api/operator/issues", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status: "resolved" }),
      });
      if (res.ok) {
        setMsg("Printer issue marked resolved ✓");
        await load();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleApprovalDecision(
    jobId: string,
    decision: "approve" | "reject"
  ) {
    setBusyId(jobId);
    setMsg(null);
    setErrMsg(null);
    try {
      const res = await fetch(`/api/admin/jobs/${jobId}/${decision}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body:
          decision === "reject"
            ? JSON.stringify({ reason: "Declined by Office Operator" })
            : undefined,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrMsg(data.error || "Unable to process request.");
        return;
      }
      setMsg(
        decision === "approve"
          ? "Print job approved and sent to queue ✓"
          : "Print job declined and file purged ✓"
      );
      await load();
    } finally {
      setBusyId(null);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/session", { method: "DELETE" });
    router.replace("/admin/login");
  }

  async function handleConfirmedTurnedOn(printerId: PrinterId) {
    setBusyId(`turnon-${printerId}`);
    setMsg(null);
    setErrMsg(null);
    try {
      const openForPrinter = issues.filter(
        (i) => i.printer_id === printerId && i.status !== "resolved"
      );
      await Promise.all(
        openForPrinter.map((i) =>
          fetch("/api/operator/issues", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: i.id, status: "resolved" }),
          })
        )
      );
      const fresh = await load();
      const health = printerId === "hp_m208dw" ? fresh?.hp : fresh?.epson;
      const onlineNow = Boolean(fresh?.agentOnline && health?.online);
      const label = PRINTER_LABELS[printerId];
      if (onlineNow) {
        setMsg(`Confirmed! ${label} is back Online and Ready ✓`);
      } else {
        const diag = explainPrinterStatus(label, health, Boolean(fresh?.agentOnline));
        setErrMsg(
          `Noted you turned ${label} ON, but the portal still sees it Offline: ${diag.summary} ${diag.actionHint} If it is steady ON right now, tap "No — Printer IS ON Physically".`
        );
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleDiscrepancyConfirm(printerId: PrinterId, note: string) {
    setMsg(null);
    setErrMsg(null);
    const label = PRINTER_LABELS[printerId];
    const health =
      printerId === "hp_m208dw" ? systemStatus?.hp : systemStatus?.epson;
    const diag = explainPrinterStatus(
      label,
      health,
      Boolean(systemStatus?.agentOnline)
    );
    const report = [
      `Operator reconfirmed ${label} is physically ON (power, ITS Wi-Fi/cable & tray OK), but portal reports Offline.`,
      `Portal reason: ${diag.summary}`,
      note ? `Operator note: ${note}` : "",
    ]
      .filter(Boolean)
      .join(" ");

    const res = await fetch("/api/operator/issues", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        printerId,
        issueType: "offline",
        escalationTag: "discrepancy",
        description: report.slice(0, 395),
      }),
    });
    if (res.ok) {
      setReconfirmPrinter(null);
      setMsg(
        `Physical-ON mismatch escalated to Manisha & IT ✓ Next step: ${diag.actionHint}`
      );
      await load();
    } else {
      setErrMsg("Could not escalate mismatch right now.");
    }
  }

  const waitingCount =
    (systemStatus?.hpQueueCount ?? 0) + (systemStatus?.epsonQueueCount ?? 0);

  const printersNeedingCheck: PrinterId[] = (
    ["hp_m208dw", "epson_l8050"] as PrinterId[]
  ).filter((pid) => {
    const h = pid === "hp_m208dw" ? systemStatus?.hp : systemStatus?.epson;
    return !systemStatus?.agentOnline || !h?.online || focusedPrinter === pid;
  });

  return (
    <div className="min-h-[100dvh] bg-[#F5F5F5]">
      <header className="sticky top-0 z-20 bg-[#0B1D33] text-white border-b border-[#1A355A]">
        <div className="max-w-5xl mx-auto px-4 md:px-6 py-3 flex items-center justify-between gap-2">
          <div>
            <ApplyWizzLogo dark subtitle="OPERATOR" />
            <div className="text-[11px] text-white/75 mt-0.5">
              {actorEmail} {actorRole ? `• ${shift.toUpperCase()} SHIFT` : ""}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold"
            >
              Print Portal
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 inline mr-1" />
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 md:px-6 py-6 space-y-6">
        {loading ? (
          <Card className="py-10 text-center text-sm text-[#64748B]">
            Loading operator console...
          </Card>
        ) : (
          <>
            <PrinterStatusCards systemStatus={systemStatus} />

            {printersNeedingCheck.length > 0 && (
              <Card className="border-amber-200 bg-amber-50/70 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-amber-900">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    Printer Check &amp; Shift Feedback
                  </div>
                  <span className="text-[11px] text-amber-800">
                    Confirm physical state so employees are never stuck waiting
                  </span>
                </div>

                <div className="space-y-2.5">
                  {printersNeedingCheck.map((pid) => {
                    const label = PRINTER_LABELS[pid];
                    const health =
                      pid === "hp_m208dw"
                        ? systemStatus?.hp
                        : systemStatus?.epson;
                    const diag = explainPrinterStatus(
                      label,
                      health,
                      Boolean(systemStatus?.agentOnline)
                    );
                    const isOnlineNow = Boolean(
                      systemStatus?.agentOnline && health?.online
                    );

                    return (
                      <div
                        key={pid}
                        className="rounded-xl bg-white border border-amber-200 p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1">
                          <div className="font-bold text-[#0F172A] flex items-center gap-2">
                            <span>{label}</span>
                            <StatusBadge tone={isOnlineNow ? "success" : "error"}>
                              {isOnlineNow ? "Ready Now" : "Portal Sees Offline"}
                            </StatusBadge>
                          </div>
                          <p className="text-[#334155] font-medium">
                            {diag.summary}
                          </p>
                          {!isOnlineNow && (
                            <p className="text-[#64748B]">
                              Check: {diag.actionHint}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={busyId === `turnon-${pid}`}
                            onClick={() => void handleConfirmedTurnedOn(pid)}
                            className="text-xs px-3 py-1.5"
                          >
                            {busyId === `turnon-${pid}`
                              ? "Checking..."
                              : "Yes, It Was OFF — Turned ON"}
                          </Button>
                          {!isOnlineNow && (
                            <Button
                              type="button"
                              variant="danger"
                              onClick={() => setReconfirmPrinter(pid)}
                              className="text-xs px-3 py-1.5"
                            >
                              No — Printer IS ON Physically
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}

            {/* Live Queue Count + Quick Paper Refill */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Card className="p-3.5 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-bold uppercase text-[#64748B]">
                    Waiting Print Count
                  </div>
                  <div className="text-xl font-bold text-[#0B1D33] mt-0.5">
                    {waitingCount} {waitingCount === 1 ? "job" : "jobs"}
                  </div>
                </div>
                <Clock className="w-5 h-5 text-[#2C76FF]" />
              </Card>
              <Card className="p-3.5 flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-bold uppercase text-[#64748B]">
                    Approvals Waiting
                  </div>
                  <div className="text-xl font-bold text-[#0B1D33] mt-0.5">
                    {pendingApprovals.length}
                  </div>
                </div>
                <ShieldCheck className="w-5 h-5 text-[#2C76FF]" />
              </Card>
              <Card className="p-3.5 flex items-center justify-between gap-2">
                <div className="text-xs">
                  <div className="font-bold text-[#0B1D33]">A4 Tray Stock</div>
                  <div className="text-[#64748B]">Quick log after refill</div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void logQuickRefill()}
                  className="text-xs px-3 py-1.5"
                >
                  Log Refill
                </Button>
              </Card>
            </div>

            {msg && (
              <Card className="border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-800">
                {msg}
              </Card>
            )}
            {errMsg && (
              <Card className="border-red-200 bg-red-50 text-xs font-medium text-red-800">
                {errMsg}
              </Card>
            )}

            {/* Tiered Approvals Queue (11-30p actionable; >30p Manisha required) */}
            <Card className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#2C76FF]" />
                  Approval Queue (11–30 Pages Allowed for Operators)
                </h2>
                <span className="text-[11px] text-[#64748B]">
                  Above 30 pages requires Manisha / Leadership
                </span>
              </div>

              {pendingApprovals.length === 0 ? (
                <div className="text-xs text-[#64748B] py-4 text-center">
                  No print requests waiting for approval right now.
                </div>
              ) : (
                <div className="divide-y divide-[#E2E8F0]">
                  {pendingApprovals.map((job) => (
                    <div
                      key={job.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-bold text-[#1E1E1E] truncate">
                          {job.fileName} • {job.totalPrintPages} pages
                        </div>
                        <div className="text-[#64748B]">
                          {job.employeeName || job.employeeEmail} (
                          {job.employeeEmail}) •{" "}
                          {PRINTER_LABELS[job.targetPrinter]}
                        </div>
                        {job.requestReason && (
                          <div className="text-[#475569] italic">
                            &ldquo;{job.requestReason}&rdquo;
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {job.canApprove ? (
                          <>
                            <Button
                              type="button"
                              disabled={busyId === job.id}
                              onClick={() =>
                                void handleApprovalDecision(job.id, "approve")
                              }
                              className="px-3 py-1.5 text-xs"
                            >
                              Approve ({job.totalPrintPages}p)
                            </Button>
                            <Button
                              type="button"
                              variant="danger"
                              disabled={busyId === job.id}
                              onClick={() =>
                                void handleApprovalDecision(job.id, "reject")
                              }
                              className="px-3 py-1.5 text-xs"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Decline
                            </Button>
                          </>
                        ) : (
                          <StatusBadge tone="warning">
                            Above 30p • Escalated to Manisha
                          </StatusBadge>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card className="space-y-3">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-[#2C76FF]" />
                  Daily Shift Checklist &amp; Handover
                </h2>
                <form
                  onSubmit={(e) => void submitChecklist(e)}
                  className="space-y-3 text-xs"
                >
                  <select
                    value={shift}
                    onChange={(e) => setShift(e.target.value as ShiftName)}
                    className="w-full min-h-[38px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] font-semibold"
                  >
                    <option value="morning">
                      Morning Shift (Ranjith • 9 AM – 5 PM)
                    </option>
                    <option value="night">
                      Night Shift (Raju • 8 PM – 5 AM)
                    </option>
                  </select>

                  {[
                    ["HP LaserJet M208dw online & ready", hpChecked, setHpChecked],
                    [
                      "Epson EcoTank L8050 online & ready",
                      epsonChecked,
                      setEpsonChecked,
                    ],
                    ["A4 Paper trays loaded", paperChecked, setPaperChecked],
                    [
                      "Toner & ink levels checked",
                      consumablesChecked,
                      setConsumablesChecked,
                    ],
                  ].map(([label, checked, setter]) => (
                    <label
                      key={String(label)}
                      className="flex items-center gap-2.5 font-medium"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(checked)}
                        onChange={(e) =>
                          (setter as (v: boolean) => void)(e.target.checked)
                        }
                        className="w-4 h-4 accent-[#2C76FF]"
                      />
                      {String(label)}
                    </label>
                  ))}

                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Shift handover notes for next shift"
                    className="w-full min-h-[38px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5]"
                  />

                  <Button type="submit" fullWidth>
                    <CheckCircle2 className="w-4 h-4" />
                    Submit Checklist
                  </Button>
                </form>
              </Card>

              <Card className="space-y-3">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#FF5C5C]" />
                  Report &amp; Escalate Printer Issue to Manisha
                </h2>
                <form
                  onSubmit={(e) => void submitIssue(e)}
                  className="space-y-3 text-xs"
                >
                  <select
                    value={issuePrinter}
                    onChange={(e) =>
                      setIssuePrinter(
                        e.target.value as "hp_m208dw" | "epson_l8050" | "general"
                      )
                    }
                    className="w-full min-h-[38px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] font-semibold"
                  >
                    <option value="hp_m208dw">HP LaserJet M208dw</option>
                    <option value="epson_l8050">Epson EcoTank L8050</option>
                    <option value="general">General / Paper Stock</option>
                  </select>

                  <select
                    value={issueType}
                    onChange={(e) =>
                      setIssueType(
                        e.target.value as PrinterIssueRecord["issue_type"]
                      )
                    }
                    className="w-full min-h-[38px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] font-semibold"
                  >
                    <option value="paper_out">Out of Paper</option>
                    <option value="toner_low">Toner Low</option>
                    <option value="ink_low">Ink Low</option>
                    <option value="jam">Paper Jam</option>
                    <option value="offline">Printer Offline</option>
                    <option value="other">Other</option>
                  </select>

                  <textarea
                    rows={3}
                    required
                    value={issueDesc}
                    onChange={(e) => setIssueDesc(e.target.value)}
                    placeholder="Describe issue (also emails Manisha automatically)..."
                    className="w-full p-3 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5]"
                  />

                  <Button type="submit" variant="danger" fullWidth>
                    Report &amp; Escalate Issue
                  </Button>
                </form>
              </Card>
            </div>

            {checklists.length > 0 && (
              <Card className="space-y-2 text-xs">
                <h3 className="font-bold">
                  Cross-Shift Handover Notes (Morning &amp; Night)
                </h3>
                {checklists.slice(0, 8).map((c) => (
                  <div
                    key={c.id}
                    className="py-2 border-t border-[#E2E8F0] flex flex-wrap justify-between gap-2"
                  >
                    <div>
                      <span className="font-semibold text-[#1E1E1E]">
                        {c.shift_date} • {c.shift.toUpperCase()} ({c.operator_email})
                      </span>
                      {c.notes && (
                        <div className="text-[#475569] mt-0.5">{c.notes}</div>
                      )}
                    </div>
                    <StatusBadge tone="success">Submitted</StatusBadge>
                  </div>
                ))}
              </Card>
            )}

            {issues.length > 0 && (
              <Card className="space-y-2 text-xs">
                <h3 className="font-bold">Printer Issues &amp; Resolution</h3>
                {issues.slice(0, 8).map((i) => (
                  <div
                    key={i.id}
                    className="py-2 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-semibold">
                        {i.printer_id === "general"
                          ? "General"
                          : PRINTER_LABELS[i.printer_id]}
                        :
                      </span>{" "}
                      {i.description}
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        tone={i.status === "resolved" ? "success" : "error"}
                      >
                        {i.status}
                      </StatusBadge>
                      {i.status !== "resolved" && (
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busyId === i.id}
                          onClick={() => void resolveIssue(i.id)}
                          className="px-2.5 py-1 text-[11px]"
                        >
                          Mark Fixed
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </Card>
            )}
          </>
        )}
      </main>

      {reconfirmPrinter && (
        <PrinterReconfirmDialog
          printerId={reconfirmPrinter}
          systemStatus={systemStatus}
          onClose={() => setReconfirmPrinter(null)}
          onRecheckLive={load}
          onConfirmDiscrepancy={(note) =>
            handleDiscrepancyConfirm(reconfirmPrinter, note)
          }
        />
      )}
    </div>
  );
}
