"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, ClipboardCheck, LogOut } from "lucide-react";
import { PrinterStatusCards } from "@/components/admin/AnalyticsWidgets";
import { ApplyWizzLogo } from "@/components/ui/ApplyWizzLogo";
import { Button, Card, StatusBadge } from "@/components/ui/Primitives";
import type {
  PrinterIssueRecord,
  ShiftChecklistRecord,
  ShiftName,
  SystemStatusResponse,
} from "@/types/print";

export default function OperatorConsolePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [actorEmail, setActorEmail] = useState("");
  const [shift, setShift] = useState<ShiftName>("morning");
  const [hpChecked, setHpChecked] = useState(true);
  const [epsonChecked, setEpsonChecked] = useState(true);
  const [paperChecked, setPaperChecked] = useState(true);
  const [consumablesChecked, setConsumablesChecked] = useState(true);
  const [notes, setNotes] = useState("");
  const [checklists, setChecklists] = useState<ShiftChecklistRecord[]>([]);
  const [issues, setIssues] = useState<PrinterIssueRecord[]>([]);
  const [systemStatus, setSystemStatus] = useState<SystemStatusResponse | null>(
    null
  );
  const [issuePrinter, setIssuePrinter] = useState<
    "hp_m208dw" | "epson_l8050" | "general"
  >("hp_m208dw");
  const [issueType, setIssueType] =
    useState<PrinterIssueRecord["issue_type"]>("paper_out");
  const [issueDesc, setIssueDesc] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [cRes, iRes, sRes] = await Promise.all([
        fetch("/api/operator/checklist", { cache: "no-store" }),
        fetch("/api/operator/issues", { cache: "no-store" }),
        fetch("/api/system/status", { cache: "no-store" }),
      ]);
      if (cRes.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (cRes.ok) {
        const c = await cRes.json();
        setActorEmail(c.actor?.email || "");
        setChecklists(c.checklists || []);
      }
      if (iRes.ok) {
        const i = await iRes.json();
        setIssues(i.issues || []);
      }
      if (sRes.ok) {
        setSystemStatus(await sRes.json());
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submitChecklist(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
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
      setMsg("Shift checklist saved ✓");
      setNotes("");
      await load();
    }
  }

  async function submitIssue(e: React.FormEvent) {
    e.preventDefault();
    if (!issueDesc.trim()) return;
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
      setMsg("Issue reported to Operations Admin ✓");
      await load();
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/session", { method: "DELETE" });
    router.replace("/admin/login");
  }

  return (
    <div className="min-h-[100dvh] bg-[#F5F5F5]">
      <header className="sticky top-0 z-20 bg-[#0B1D33] text-white px-4 py-3 flex items-center justify-between">
        <div>
          <ApplyWizzLogo dark subtitle="OPERATOR" />
          <div className="text-[11px] text-white/75">{actorEmail}</div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="px-3 py-1.5 rounded-full bg-white/10 text-xs font-semibold"
          >
            Print Portal
          </Link>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="px-3 py-1.5 rounded-full bg-white/10 text-xs font-semibold cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 inline mr-1" />
            Logout
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6 space-y-6">
        {loading ? (
          <Card className="py-10 text-center text-sm text-[#64748B]">
            Loading operator console...
          </Card>
        ) : (
          <>
            <PrinterStatusCards systemStatus={systemStatus} />

            {msg && (
              <Card className="border-[#29FE29] bg-[#29FE29]/15 text-xs font-bold text-[#15803D]">
                {msg}
              </Card>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card className="space-y-3">
                <h2 className="text-sm font-bold flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-[#2C76FF]" />
                  Daily Shift Checklist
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
                    <option value="morning">Morning Shift</option>
                    <option value="night">Night Shift</option>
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
                    placeholder="Shift handover notes (optional)"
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
                  Report Printer Issue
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
                    placeholder="Describe what happened..."
                    className="w-full p-3 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5]"
                  />

                  <Button type="submit" variant="danger" fullWidth>
                    Report Issue
                  </Button>
                </form>
              </Card>
            </div>

            {checklists.length > 0 && (
              <Card className="space-y-2 text-xs">
                <h3 className="font-bold">Recent Checklists</h3>
                {checklists.slice(0, 5).map((c) => (
                  <div
                    key={c.id}
                    className="py-1.5 border-t border-[#E2E8F0] flex justify-between"
                  >
                    <span>
                      {c.shift_date} • {c.shift} shift
                    </span>
                    <StatusBadge tone="success">Submitted</StatusBadge>
                  </div>
                ))}
              </Card>
            )}

            {issues.length > 0 && (
              <Card className="space-y-2 text-xs">
                <h3 className="font-bold">Recent Issues</h3>
                {issues.slice(0, 5).map((i) => (
                  <div
                    key={i.id}
                    className="py-1.5 border-t border-[#E2E8F0] flex justify-between"
                  >
                    <span>
                      {i.printer_id}: {i.description}
                    </span>
                    <StatusBadge
                      tone={i.status === "resolved" ? "success" : "error"}
                    >
                      {i.status}
                    </StatusBadge>
                  </div>
                ))}
              </Card>
            )}
          </>
        )}
      </main>
    </div>
  );
}
