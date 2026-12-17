"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { XCircle } from "lucide-react";
import { AdminNavigation } from "@/components/admin/AdminNavigation";
import { PrinterStatusCards } from "@/components/admin/AnalyticsWidgets";
import { Button, Card, StatusBadge } from "@/components/ui/Primitives";
import { PRINTER_LABELS } from "@/lib/constants";
import { useVisibilityPoll } from "@/lib/use-visibility-poll";
import type {
  EmployeeRole,
  PrintJobRecord,
  SystemStatusResponse,
} from "@/types/print";

export default function AdminQueuePage() {
  const router = useRouter();
  const [actor, setActor] = useState<{ email: string; role: EmployeeRole }>({
    email: "",
    role: "super_admin",
  });
  const [jobs, setJobs] = useState<PrintJobRecord[]>([]);
  const [systemStatus, setSystemStatus] = useState<SystemStatusResponse | null>(
    null
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [qRes, dRes] = await Promise.all([
      fetch("/api/admin/queue", { cache: "no-store" }),
      fetch("/api/admin/dashboard", { cache: "no-store" }),
    ]);
    if (qRes.status === 401 || dRes.status === 401) {
      router.replace("/admin/login");
      return;
    }
    if (qRes.ok) {
      const q = await qRes.json();
      setJobs(q.jobs || []);
      setSystemStatus(q.systemStatus || null);
    }
    if (dRes.ok) {
      const d = await dRes.json();
      if (d.actor) setActor(d.actor);
    }
  }, [router]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  useVisibilityPoll(load, 4000, true);

  async function handleCancel(id: string) {
    setBusyId(id);
    try {
      await fetch(`/api/admin/jobs/${id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Cancelled by Admin from Live Queue" }),
      });
      await load();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="min-h-[100dvh] bg-[#F5F5F5]">
      <AdminNavigation actorEmail={actor.email} actorRole={actor.role} />
      <main className="max-w-5xl mx-auto px-4 py-6 space-y-5">
        <h1 className="text-lg font-bold">Live Queue ({jobs.length})</h1>
        <PrinterStatusCards systemStatus={systemStatus} />

        {jobs.length === 0 ? (
          <Card className="py-10 text-center text-sm text-[#64748B]">
            All printers are idle — queue is empty ✓
          </Card>
        ) : (
          <div className="space-y-2.5">
            {jobs.map((job) => (
              <Card
                key={job.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold truncate">
                      {job.file_name}
                    </span>
                    <StatusBadge
                      tone={job.status === "printing" ? "primary" : "warning"}
                    >
                      {job.status}
                    </StatusBadge>
                  </div>
                  <div className="text-xs text-[#64748B]">
                    {job.employee_email} • {PRINTER_LABELS[job.target_printer]}{" "}
                    • {job.total_print_pages} pages ({job.copies}×)
                  </div>
                </div>
                {job.status === "queued" && (
                  <Button
                    variant="danger"
                    disabled={busyId === job.id}
                    onClick={() => void handleCancel(job.id)}
                  >
                    <XCircle className="w-4 h-4" />
                    Cancel
                  </Button>
                )}
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
