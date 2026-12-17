"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { ApplyWizzLogo } from "@/components/ui/ApplyWizzLogo";
import { Button, Card } from "@/components/ui/Primitives";

export default function AdminLoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Invalid password.");
      }
      router.push("/admin");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-[100dvh] flex items-center justify-center px-4 bg-[#F5F5F5]">
      <Card className="w-full max-w-sm space-y-5 p-6">
        <div className="space-y-1.5">
          <ApplyWizzLogo subtitle="ADMIN" />
          <p className="text-xs text-[#64748B]">
            Approve &gt; 10 page jobs &amp; monitor ITS-WIFI printers
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="admin-password"
              className="block text-sm font-semibold"
            >
              Admin Password
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3.5" />
              <input
                id="admin-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter admin password"
                className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] text-base focus:outline-none focus:border-[#2C76FF]"
              />
            </div>
          </div>

          {error && (
            <p className="text-xs font-semibold text-[#B91C1C] bg-[#FF5C5C]/15 px-3 py-2 rounded-xl">
              {error}
            </p>
          )}

          <Button type="submit" fullWidth disabled={loading}>
            {loading ? "Signing in..." : "Sign In"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
