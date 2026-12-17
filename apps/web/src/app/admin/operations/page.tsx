"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ClipboardCheck } from "lucide-react";
import { AdminNavigation } from "@/components/admin/AdminNavigation";
import { Button, Card, StatusBadge } from "@/components/ui/Primitives";
import { PRINTER_LABELS } from "@/lib/constants";
import type {
  EmployeeRole,
  PrinterIssueRecord,
  ShiftChecklistRecord,
} from "@/types/print";

export default function AdminOperationsPage() {
  const router = useRouter();
  const [actor, setActor] = useState<{ email: string; role: EmployeeRole }>({
    email: "",
    role: "super_admin",
  });
  const [today, setToday] = useState("");
  const [checklists, setChecklists] = useState<ShiftChecklistRecord[]>([]);
  const [issues, setIssues] = useState<PrinterIssueRecord[]>([]);

  const load = useCallback(async () => {
    const [dRes, oRes] = await Promise.all([
      fetch("/api/admin/dashboard", { cache: "no-store" }),
      fetch("/api/admin/operations", { cache: "no-store" }),
    ]);
    if (dRes.status === 401 || oRes.status === 401) {
      router.replace("/admin/login");
      return;
    }
    if (dRes.ok) {
      const d = await dRes.json();
      if (d.actor) setActor(d.actor);
    }
    if (oRes.ok) {
      const o = await oRes.json();
      setToday(o.today || "");
      setChecklists(o.checklists || []);
      setIssues(o.issues || []);
    }
  }, [router]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  async function resolveIssue(id: string) {
    await fetch("/api/operator/issues", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: "resolved" }),
    });
    await load();
  }

  return (
    <div className="min-h-[100dvh] bg-[#F5F5F5]">
      <AdminNavigation actorEmail={actor.email} actorRole={actor.role} />
      <main className="max-w-5xl mx-auto px-4 py-6 space-y-6">
        <div>
          <h1 className="text-lg font-bold">Office Operations</h1>
          <p className="text-xs text-[#64748B]">
            Morning (Ranjith Kumar) &amp; Night (Raju Devulapally) shift
            checklists and printer issues • Today: {today || "—"}
          </p>
        </div>

        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
            Shift Checklists
          </h2>
          {checklists.length === 0 ? (
            <Card className="py-8 text-center text-xs text-[#64748B]">
              No shift checklists submitted yet.
            </Card>
          ) : (
            <div className="space-y-2">
              {checklists.map((c) => (
                <Card
                  key={c.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <ClipboardCheck className="w-4 h-4 text-[#2C76FF]" />
                    <div>
                      <div className="font-bold">
                        {c.operator_email} • {c.shift.toUpperCase()} SHIFT (
                        {c.shift_date})
                      </div>
                      <div className="text-[#64748B]">
                        HP: {c.hp_checked ? "✓" : "✗"} • Epson:{" "}
                        {c.epson_checked ? "✓" : "✗"} • Paper:{" "}
                        {c.paper_checked ? "✓" : "✗"} • Consumables:{" "}
                        {c.consumables_checked ? "✓" : "✗"}
                        {c.notes ? ` • "${c.notes}"` : ""}
                      </div>
                    </div>
                  </div>
                  <StatusBadge tone="success">Submitted</StatusBadge>
                </Card>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
            Printer Issues
          </h2>
          {issues.length === 0 ? (
            <Card className="py-8 text-center text-xs text-[#64748B]">
              No printer issues reported ✓
            </Card>
          ) : (
            <div className="space-y-2">
              {issues.map((issue) => (
                <Card
                  key={issue.id}
                  className="flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">
                        {issue.printer_id === "general"
                          ? "General"
                          : PRINTER_LABELS[issue.printer_id]}
                      </span>
                      <StatusBadge
                        tone={
                          issue.status === "resolved" ? "success" : "error"
                        }
                      >
                        {issue.status}
                      </StatusBadge>
                    </div>
                    <div className="text-[#475569] mt-0.5">
                      {issue.issue_type.replace("_", " ")} — {issue.description}
                    </div>
                    <div className="text-[11px] text-[#64748B]">
                      Reported by {issue.reported_by} •{" "}
                      {new Date(issue.created_at).toLocaleString()}
                    </div>
                  </div>
                  {issue.status !== "resolved" && (
                    <Button
                      variant="green"
                      onClick={() => void resolveIssue(issue.id)}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Mark Resolved
                    </Button>
                  )}
                </Card>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
