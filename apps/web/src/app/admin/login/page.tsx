"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, Lock, Mail } from "lucide-react";
import { ApplyWizzLogo } from "@/components/ui/ApplyWizzLogo";
import { Button, Card } from "@/components/ui/Primitives";
import {
  WorkEmailInput,
  resolveWorkEmail,
} from "@/components/ui/WorkEmailInput";
import { ALLOWED_EMAIL_DOMAIN } from "@/lib/constants";

export default function AdminLoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"otp" | "password">("otp");
  const [email, setEmail] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const rawEmail = new URLSearchParams(window.location.search).get("email");
    if (!rawEmail || !rawEmail.includes("@")) return;
    const t = setTimeout(() => setEmail(rawEmail), 0);
    return () => clearTimeout(t);
  }, []);

  async function handleSendOtp() {
    setError(null);
    const cleaned = resolveWorkEmail(email);
    if (!cleaned.endsWith(`@${ALLOWED_EMAIL_DOMAIN}`)) {
      setError(`Enter your official @${ALLOWED_EMAIL_DOMAIN} email.`);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleaned }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send OTP.");
      setOtpSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send OTP.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: resolveWorkEmail(email),
          otp: otp.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Invalid OTP.");

      const rawNext = new URLSearchParams(window.location.search).get("next");
      const safeNext =
        rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//")
          ? rawNext
          : null;

      if (data.canAccessAdmin) {
        router.replace(safeNext || "/admin");
      } else if (data.canAccessOperator) {
        const safeOpNext =
          safeNext && safeNext.startsWith("/operator") ? safeNext : "/operator";
        router.replace(safeOpNext);
      } else {
        setError(
          "Your account does not have Admin or Operator console permissions."
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setLoading(false);
    }
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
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
      if (!res.ok) throw new Error(data.error || "Invalid password");
      router.replace("/admin");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center p-4 bg-[#F5F5F5]">
      <Card className="w-full max-w-sm space-y-5 p-6">
        <div className="flex items-center justify-between">
          <ApplyWizzLogo subtitle="SNAP" />
          <Lock className="w-4 h-4 text-[#64748B]" />
        </div>

        <div>
          <h1 className="text-lg font-bold text-[#1E1E1E]">
            Admin &amp; Operator Sign In
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            Verify with your official <strong>@applywizz.ai</strong> email OTP.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1.5 bg-[#F1F5F9] p-1 rounded-xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode("otp");
              setError(null);
            }}
            className={`py-2 rounded-lg cursor-pointer ${
              mode === "otp" ? "bg-white shadow-xs text-[#0B1D33]" : "text-[#64748B]"
            }`}
          >
            <Mail className="w-3.5 h-3.5 inline mr-1" />
            Email OTP
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("password");
              setError(null);
            }}
            className={`py-2 rounded-lg cursor-pointer ${
              mode === "password"
                ? "bg-white shadow-xs text-[#0B1D33]"
                : "text-[#64748B]"
            }`}
          >
            <KeyRound className="w-3.5 h-3.5 inline mr-1" />
            Recovery Key
          </button>
        </div>

        {mode === "otp" ? (
          <div className="space-y-3">
            <div className="flex gap-2">
              <WorkEmailInput
                value={email}
                onChange={setEmail}
                onEnter={() => void handleSendOtp()}
              />
              <Button
                type="button"
                disabled={loading || !email.trim()}
                onClick={() => void handleSendOtp()}
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "OTP"}
              </Button>
            </div>

            {otpSent && (
              <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-3">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  placeholder="6-digit OTP"
                  className="w-full min-h-[44px] text-center font-mono text-lg font-bold tracking-[0.3em] rounded-xl border border-[#E2E8F0] bg-[#F5F5F5]"
                />
                <Button type="submit" fullWidth disabled={loading || otp.length !== 6}>
                  {loading ? "Verifying..." : "Unlock Console"}
                </Button>
              </form>
            )}
          </div>
        ) : (
          <form onSubmit={(e) => void handlePasswordSubmit(e)} className="space-y-4">
            <input
              type="password"
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter Admin Recovery Password"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] text-base focus:outline-none focus:border-[#2C76FF]"
            />
            <Button type="submit" fullWidth disabled={loading}>
              {loading ? "Signing in..." : "Sign In"}
            </Button>
          </form>
        )}

        {error && (
          <p className="text-xs font-medium text-[#FF5C5C]">{error}</p>
        )}

        <div className="text-center">
          <Link
            href="/"
            className="text-xs font-semibold text-[#64748B] hover:text-[#1E1E1E]"
          >
            ← Back to ApplyWizz Snap
          </Link>
        </div>
      </Card>
    </div>
  );
}
