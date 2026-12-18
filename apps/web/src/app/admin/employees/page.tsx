"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { AdminNavigation } from "@/components/admin/AdminNavigation";
import { Button, Card, StatusBadge } from "@/components/ui/Primitives";
import type { EmployeeRole, ShiftName } from "@/types/print";

interface EmployeeRow {
  email: string;
  name: string;
  employee_id: string;
  active: boolean;
  role: EmployeeRole;
  designation: string;
  shift: ShiftName | null;
}

export default function AdminEmployeesPage() {
  const router = useRouter();
  const [actor, setActor] = useState<{ email: string; role: EmployeeRole }>({
    email: "",
    role: "super_admin",
  });
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [search, setSearch] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newName, setNewName] = useState("");
  const [newEmpId, setNewEmpId] = useState("");
  const [bulkText, setBulkText] = useState("");
  const [showBulk, setShowBulk] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/employees", { cache: "no-store" });
    if (res.status === 401) {
      router.replace("/admin/login");
      return;
    }
    if (res.ok) {
      const d = await res.json();
      setEmployees(d.employees || []);
      if (d.actor) setActor(d.actor);
    }
  }, [router]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: newEmail,
          name: newName,
          employeeId: newEmpId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add employee.");
      setNewEmail("");
      setNewName("");
      setNewEmpId("");
      setFeedback("Employee added ✓");
      await load();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Error");
    } finally {
      setSaving(false);
    }
  }

  async function handleBulkImport() {
    if (!bulkText.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/employees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bulkText }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Import failed");
      setBulkText("");
      setShowBulk(false);
      setFeedback(`Imported ${data.count} employee(s) ✓ (existing roles & status preserved)`);
      await load();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Import error");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(emp: EmployeeRow) {
    await fetch("/api/admin/employees", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: emp.email, active: !emp.active }),
    });
    await load();
  }

  async function handleRoleChange(emp: EmployeeRow, role: EmployeeRole) {
    setFeedback(null);
    const res = await fetch("/api/admin/employees", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: emp.email,
        role,
        shift: role === "operator" ? emp.shift || "morning" : null,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setFeedback(d.error || "Role update failed");
      return;
    }
    await load();
  }

  const filtered = employees.filter(
    (e) =>
      e.email.includes(search.toLowerCase()) ||
      e.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="min-h-[100dvh] bg-[#F5F5F5]">
      <AdminNavigation actorEmail={actor.email} actorRole={actor.role} />
      <main className="max-w-5xl mx-auto px-4 py-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-bold">
            Employees ({employees.filter((e) => e.active).length} active)
          </h1>
          <Button variant="secondary" onClick={() => setShowBulk((v) => !v)}>
            {showBulk ? "Close Bulk Import" : "Bulk Paste Emails / CSV"}
          </Button>
        </div>

        <Card className="space-y-3">
          {showBulk && (
            <div className="space-y-2 pb-3 border-b border-[#E2E8F0]">
              <textarea
                rows={4}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder="email@applywizz.ai, Full Name, AW-105"
                className="w-full p-3 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] text-xs font-mono"
              />
              <Button disabled={saving} onClick={() => void handleBulkImport()}>
                Import Employees
              </Button>
            </div>
          )}

          <form
            onSubmit={(e) => void handleAdd(e)}
            className="grid grid-cols-1 sm:grid-cols-4 gap-2"
          >
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="name@applywizz.ai"
              className="min-h-[40px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] text-sm"
            />
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Full Name"
              className="min-h-[40px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] text-sm"
            />
            <input
              type="text"
              value={newEmpId}
              onChange={(e) => setNewEmpId(e.target.value)}
              placeholder="Emp ID"
              className="min-h-[40px] px-3 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] text-sm"
            />
            <Button type="submit" disabled={saving}>
              <UserPlus className="w-4 h-4" />
              Add Employee
            </Button>
          </form>

          {feedback && (
            <p className="text-xs font-semibold text-[#2C76FF]">{feedback}</p>
          )}

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by email or name..."
            className="w-full min-h-[38px] px-3 rounded-xl border border-[#E2E8F0] bg-white text-xs"
          />

          <div className="divide-y divide-[#E2E8F0] max-h-[520px] overflow-y-auto">
            {filtered.map((emp) => (
              <div
                key={emp.email}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-[#1E1E1E]">
                      {emp.email}
                    </span>
                    <StatusBadge
                      tone={
                        emp.role === "super_admin" ||
                        emp.role === "operations_admin"
                          ? "primary"
                          : emp.role === "operator"
                            ? "warning"
                            : "neutral"
                      }
                    >
                      {emp.role.replace("_", " ")}
                    </StatusBadge>
                  </div>
                  <div className="text-[#64748B]">
                    {emp.name} {emp.employee_id ? `(${emp.employee_id})` : ""} •{" "}
                    {emp.designation}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {actor.role === "super_admin" && (
                    <select
                      aria-label={`Role for ${emp.email}`}
                      value={emp.role}
                      onChange={(e) =>
                        void handleRoleChange(emp, e.target.value as EmployeeRole)
                      }
                      className="px-2 py-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold"
                    >
                      <option value="user">user</option>
                      <option value="operator">operator</option>
                      <option value="operations_admin">operations_admin</option>
                      <option value="super_admin">super_admin</option>
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(emp)}
                    className={`px-3 py-1 rounded-md text-xs font-medium border cursor-pointer ${
                      emp.active
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-red-50 text-red-700 border-red-200"
                    }`}
                  >
                    {emp.active ? "Active" : "Disabled"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </main>
    </div>
  );
}
