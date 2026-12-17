"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, XCircle } from "lucide-react";
import { AdminNavigation } from "@/components/admin/AdminNavigation";
import { ApprovalDialog } from "@/components/admin/ApprovalDialog";
import { Button, Card, StatusBadge } from "@/components/ui/Primitives";
import { PRINTER_LABELS } from "@/lib/constants";
import { useVisibilityPoll } from "@/lib/use-visibility-poll";
import type { EmployeeRole, PrintJobRecord } from "@/types/print";

export default function AdminApprovalsPage() {
  const router = useRouter();
  const [actor, setActor] = useState<{ email: string; role: EmployeeRole }>({
    email: "",
    role: "super_admin",
  });
  const [pending, setPending] = useState<PrintJobRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogJob, setDialogJob] = useState<PrintJobRecord | null>(null);
  const [dialogMode, setDialogMode] = useState<"approve" | "reject" | null>(
    null
  );
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/dashboard", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/admin/login");
        return;
      }
      if (res.ok) {
        const d = await res.json();
        if (d.actor) setActor(d.actor);
        setPending(d.pendingApprovals || []);
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  useVisibilityPoll(load, 5000, true);

  async function confirmApprove(id: string) {
    setBusy(true);
    try {
      await fetch(`/api/admin/jobs/${id}/approve`, { method: "POST" });
      setDialogJob(null);
      setDialogMode(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function confirmReject(id: string, reason: string) {
    setBusy(true);
    try {
      await fetch(`/api/admin/jobs/${id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      setDialogJob(null);
      setDialogMode(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-[100dvh] bg-[#F5F5F5]">
      <AdminNavigation actorEmail={actor.email} actorRole={actor.role} />
      <main className="max-w-5xl mx-auto px-4 py-6 space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-lg font-bold">
            Pending Approvals ({pending.length})
          </h1>
        </div>

        {loading ? (
          <Card className="py-10 text-center text-sm text-[#64748B]">
            Loading approvals...
          </Card>
        ) : pending.length === 0 ? (
          <Card className="py-10 text-center text-sm text-[#64748B]">
            No print jobs waiting for approval ✓
          </Card>
        ) : (
          <div className="space-y-2.5">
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
                    {job.employee_name || job.employee_email} (
                    {job.employee_email}) • {PRINTER_LABELS[job.target_printer]}{" "}
                    • {job.color_mode.toUpperCase()} • {job.sides} •{" "}
                    {job.orientation}
                    {job.request_reason ? ` • "${job.request_reason}"` : ""}
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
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
        )}
      </main>

      <ApprovalDialog
        job={dialogJob}
        mode={dialogMode}
        busy={busy}
        onClose={() => {
          setDialogJob(null);
          setDialogMode(null);
        }}
        onConfirmApprove={confirmApprove}
        onConfirmReject={confirmReject}
      />
    </div>
  );
}
