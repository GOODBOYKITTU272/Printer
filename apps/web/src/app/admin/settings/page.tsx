"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AdminNavigation } from "@/components/admin/AdminNavigation";
import { Button, Card } from "@/components/ui/Primitives";
import type { EmployeeRole } from "@/types/print";

export default function AdminSettingsPage() {
  const router = useRouter();
  const [actor, setActor] = useState<{ email: string; role: EmployeeRole }>({
    email: "",
    role: "super_admin",
  });
  const [bwFallback, setBwFallback] = useState(false);
  const [threshold, setThreshold] = useState(10);
  const [bwPaise, setBwPaise] = useState(75);
  const [colorPaise, setColorPaise] = useState(350);
  const [paperPaise, setPaperPaise] = useState(40);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [dRes, sRes] = await Promise.all([
      fetch("/api/admin/dashboard", { cache: "no-store" }),
      fetch("/api/admin/settings", { cache: "no-store" }),
    ]);
    if (dRes.status === 401 || sRes.status === 401) {
      router.replace("/admin/login");
      return;
    }
    if (dRes.ok) {
      const d = await dRes.json();
      if (d.actor) setActor(d.actor);
      if (d.systemStatus) {
        setBwFallback(Boolean(d.systemStatus.bwFallbackToEpson));
        setThreshold(Number(d.systemStatus.approvalPageThreshold || 10));
      }
    }
    if (sRes.ok) {
      const s = await sRes.json();
      if (s.costRates) {
        setBwPaise(s.costRates.bwCostPaise);
        setColorPaise(s.costRates.colorCostPaise);
        setPaperPaise(s.costRates.paperSheetPaise);
      }
    }
  }, [router]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bwFallbackToEpson: bwFallback,
          approvalPageThreshold: threshold,
          bwCostPaise: bwPaise,
          colorCostPaise: colorPaise,
          paperSheetPaise: paperPaise,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Save failed");
      setMsg("Settings saved ✓");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-[100dvh] bg-[#F5F5F5]">
      <AdminNavigation actorEmail={actor.email} actorRole={actor.role} />
      <main className="max-w-3xl mx-auto px-4 py-6 space-y-5">
        <h1 className="text-lg font-bold">Printing Policies &amp; Cost Rates</h1>

        <Card>
          <form onSubmit={(e) => void saveSettings(e)} className="space-y-4">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
              <div>
                <div className="text-sm font-bold">
                  Allow B&amp;W Fallback on Epson L8050
                </div>
                <div className="text-xs text-[#64748B]">
                  When HP M208dw is offline, route B&amp;W single-sided jobs to
                  Epson.
                </div>
              </div>
              <input
                type="checkbox"
                checked={bwFallback}
                onChange={(e) => setBwFallback(e.target.checked)}
                className="w-5 h-5 accent-[#2C76FF]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-bold text-[#475569]">
                  Approval Page Limit (users &amp; operators)
                </span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={threshold}
                  onChange={(e) => setThreshold(Number(e.target.value))}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] text-sm"
                />
              </label>

              <label className="space-y-1">
                <span className="font-bold text-[#475569]">
                  B&amp;W Impression Cost (paise)
                </span>
                <input
                  type="number"
                  min={0}
                  value={bwPaise}
                  onChange={(e) => setBwPaise(Number(e.target.value))}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] text-sm"
                />
              </label>

              <label className="space-y-1">
                <span className="font-bold text-[#475569]">
                  Color Impression Cost (paise)
                </span>
                <input
                  type="number"
                  min={0}
                  value={colorPaise}
                  onChange={(e) => setColorPaise(Number(e.target.value))}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] text-sm"
                />
              </label>

              <label className="space-y-1">
                <span className="font-bold text-[#475569]">
                  A4 Paper Sheet Cost (paise)
                </span>
                <input
                  type="number"
                  min={0}
                  value={paperPaise}
                  onChange={(e) => setPaperPaise(Number(e.target.value))}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] text-sm"
                />
              </label>
            </div>

            {msg && (
              <p className="text-xs font-semibold text-[#2C76FF]">{msg}</p>
            )}

            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : "Save Policies"}
            </Button>
          </form>
        </Card>
      </main>
    </div>
  );
}
