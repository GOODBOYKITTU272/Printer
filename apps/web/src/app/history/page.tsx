"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  Mail,
  Plus,
  RotateCcw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { ApplyWizzLogo } from "@/components/ui/ApplyWizzLogo";
import { Button, Card, StatusBadge } from "@/components/ui/Primitives";
import {
  WorkEmailInput,
  resolveWorkEmail,
} from "@/components/ui/WorkEmailInput";
import { ALLOWED_EMAIL_DOMAIN, PRINTER_LABELS } from "@/lib/constants";
import { formatCount, formatRemainingMinutes } from "@/lib/format";
import { useVisibilityPoll } from "@/lib/use-visibility-poll";
import type { JobStatus, QueueStats } from "@/types/print";

interface HistoryJobItem {
  id: string;
  fileName: string;
  totalPrintPages: number;
  copies: number;
  colorMode: "bw" | "color";
  sides: "single" | "double";
  targetPrinter: "hp_m208dw" | "epson_l8050";
  status: JobStatus;
  rejectionReason: string | null;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
  expiresAt?: string | null;
  canRetry?: boolean;
  queueStats: QueueStats | null;
  printerOnline: boolean;
}

export default function MyPrintsHistoryPage() {
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [tab, setTab] = useState<
    "all" | "in_progress" | "delivered" | "undelivered"
  >("all");
  const [inProgress, setInProgress] = useState<HistoryJobItem[]>([]);
  const [delivered, setDelivered] = useState<HistoryJobItem[]>([]);
  const [undelivered, setUndelivered] = useState<HistoryJobItem[]>([]);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // Login form state when unauthenticated
  const [emailInput, setEmailInput] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [busyAuth, setBusyAuth] = useState(false);
  const otpInputRef = useRef<HTMLInputElement>(null);

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetch("/api/my-prints", { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        setAuthenticated(false);
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setAuthenticated(true);
      setUserEmail(data.email || "");
      setInProgress(data.inProgress || []);
      setDelivered(data.delivered || []);
      setUndelivered(data.undelivered || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  useVisibilityPoll(loadHistory, 3000, authenticated);

  async function handleSendOtp() {
    setAuthError(null);
    const cleaned = resolveWorkEmail(emailInput);
    if (!cleaned.endsWith(`@${ALLOWED_EMAIL_DOMAIN}`)) {
      setAuthError(`Enter your official @${ALLOWED_EMAIL_DOMAIN} email.`);
      return;
    }
    setBusyAuth(true);
    try {
      const res = await fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleaned }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send OTP.");
      setOtpSent(true);
      setTimeout(() => otpInputRef.current?.focus(), 100);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "OTP error.");
    } finally {
      setBusyAuth(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setBusyAuth(true);
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: resolveWorkEmail(emailInput),
          otp: otp.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Invalid OTP.");
      await loadHistory();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Verify error.");
    } finally {
      setBusyAuth(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/session", { method: "DELETE" });
    setAuthenticated(false);
    setInProgress([]);
    setDelivered([]);
    setUndelivered([]);
  }

  async function handleCancelPending(jobId: string) {
    setActionMsg(null);
    const res = await fetch(`/api/jobs/${jobId}/cancel`, { method: "POST" });
    if (res.ok) {
      await loadHistory();
    }
  }

  async function handleRetryJob(jobId: string, fallbackToHpBw: boolean) {
    setActionMsg(null);
    setRetryingJobId(jobId);
    try {
      const res = await fetch(`/api/jobs/${jobId}/retry`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fallbackToHpBw }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionMsg(data.error || "Unable to retry job.");
      } else {
        setTab("in_progress");
      }
      await loadHistory();
    } catch {
      setActionMsg("Could not reach server to retry.");
    } finally {
      setRetryingJobId(null);
    }
  }

  const visibleJobs =
    tab === "in_progress"
      ? inProgress
      : tab === "delivered"
        ? delivered
        : tab === "undelivered"
          ? undelivered
          : [...inProgress, ...delivered, ...undelivered];

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#F8FAFC]">
      <header className="sticky top-0 z-20 bg-[#0B1D33] text-white border-b border-[#1A355A]">
        <div className="max-w-5xl mx-auto w-full px-4 md:px-8 py-3 flex items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1 min-h-[34px] px-2 -ml-2 text-xs font-semibold text-white/90 hover:text-white whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            New Print
          </Link>
          <ApplyWizzLogo dark subtitle="MY PRINTS" />
          {authenticated ? (
            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Logout"
              className="min-h-[34px] px-2 text-xs text-white/80 hover:text-white cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          ) : (
            <span className="w-8" />
          )}
        </div>
      </header>

      <main className="flex-1 max-w-5xl mx-auto w-full px-4 md:px-8 py-5 space-y-4">
        {loading ? (
          <Card className="py-10 text-center text-sm text-[#64748B]">
            Loading your print history...
          </Card>
        ) : !authenticated ? (
          <Card className="space-y-4 max-w-md mx-auto">
            <div>
              <h1 className="text-base font-bold text-[#1E1E1E]">
                Sign in to view My Prints
              </h1>
              <p className="text-xs text-[#64748B] mt-1">
                See your live queue ETA, delivered prints, and failed jobs with
                your @applywizz.ai email.
              </p>
            </div>

            <div className="flex gap-2">
              <WorkEmailInput
                value={emailInput}
                onChange={setEmailInput}
                onEnter={() => {
                  if (!busyAuth && emailInput.trim()) {
                    void handleSendOtp();
                  }
                }}
              />
              <Button
                type="button"
                disabled={busyAuth || !emailInput.trim()}
                onClick={() => void handleSendOtp()}
              >
                {busyAuth ? <Loader2 className="w-4 h-4 animate-spin" /> : "Send OTP"}
              </Button>
            </div>

            {otpSent && (
              <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-3">
                <input
                  ref={otpInputRef}
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  placeholder="Enter 6-digit OTP"
                  className="w-full min-h-[44px] text-center font-mono text-lg font-bold tracking-[0.35em] rounded-xl border border-[#E2E8F0] bg-[#F5F5F5]"
                />
                <Button type="submit" fullWidth disabled={busyAuth || otp.length !== 6}>
                  Unlock My Prints
                </Button>
              </form>
            )}

            {authError && (
              <p className="text-xs font-semibold text-[#B91C1C] bg-[#FF5C5C]/15 px-3 py-2 rounded-xl">
                {authError}
              </p>
            )}
          </Card>
        ) : (
          <>
            <div className="flex items-center justify-between text-xs text-[#64748B] px-1">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E1E1E]">
                <Mail className="w-3.5 h-3.5 text-[#2C76FF]" />
                {userEmail}
              </span>
              <span>30-day session active</span>
            </div>

            {/* Status Filters */}
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {[
                { key: "all", label: `All (${inProgress.length + delivered.length + undelivered.length})` },
                { key: "in_progress", label: `In Progress (${inProgress.length})` },
                { key: "delivered", label: `Delivered (${delivered.length})` },
                { key: "undelivered", label: `Undelivered (${undelivered.length})` },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key as typeof tab)}
                  className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium tabular-nums cursor-pointer border transition-colors duration-150 ${
                    tab === t.key
                      ? "bg-[#2563EB] text-white border-[#2563EB]"
                      : "bg-white text-[#475569] border-[#E2E8F0] hover:bg-slate-50"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {actionMsg && (
              <p className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">
                {actionMsg}
              </p>
            )}

            {visibleJobs.length === 0 ? (
              <Card className="py-10 text-center space-y-3">
                <p className="text-sm text-[#64748B]">No print jobs here yet.</p>
                <Link
                  href="/"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#2C76FF] text-white text-xs font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  Print a Document
                </Link>
              </Card>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {visibleJobs.map((job) => (
                  <Card key={job.id} className="p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate text-[#1E1E1E]">
                          {job.fileName}
                        </div>
                        <div className="text-xs text-[#64748B]">
                          {PRINTER_LABELS[job.targetPrinter]} •{" "}
                          {formatCount(job.totalPrintPages, "page")} •{" "}
                          {job.colorMode === "color" ? "Color" : "B&W"} (
                          {job.sides})
                        </div>
                      </div>

                      {job.status === "completed" ? (
                        <StatusBadge tone="success">
                          <CheckCircle2 className="w-3 h-3" />
                          Delivered
                        </StatusBadge>
                      ) : job.status === "pending_approval" ? (
                        <StatusBadge tone="warning">
                          <Clock className="w-3 h-3" />
                          Approval
                        </StatusBadge>
                      ) : job.status === "queued" || job.status === "printing" ? (
                        <StatusBadge tone="primary">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          {job.queueStats
                            ? `#${job.queueStats.queuePosition} • ~${job.queueStats.etaSeconds}s`
                            : "In Queue"}
                        </StatusBadge>
                      ) : (
                        <StatusBadge tone="error">
                          <XCircle className="w-3 h-3" />
                          {job.status === "rejected" ? "Declined" : "Undelivered"}
                        </StatusBadge>
                      )}
                    </div>

                    {(job.rejectionReason || job.errorMessage) && (
                      <div className="text-xs text-[#B91C1C] bg-[#FF5C5C]/10 px-2.5 py-1.5 rounded-lg flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{job.rejectionReason || job.errorMessage}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
                      <div className="flex items-center gap-2">
                        <span>
                          {new Date(job.completedAt || job.createdAt).toLocaleString()}
                        </span>
                        {job.status === "completed" && (
                          <span className="inline-flex items-center gap-1 text-[#15803D] font-medium">
                            <ShieldCheck className="w-3 h-3" />
                            File deleted
                          </span>
                        )}
                        {job.status === "failed" && job.canRetry && (
                          <span className="text-[#2C76FF] font-medium">
                            • Kept{" "}
                            {formatRemainingMinutes(job.expiresAt) || "15 min"}{" "}
                            for retry
                          </span>
                        )}
                        {job.status === "failed" && !job.canRetry && (
                          <span className="text-[#64748B]">
                            • File deleted for privacy
                          </span>
                        )}
                      </div>

                      {job.status === "pending_approval" && (
                        <button
                          type="button"
                          onClick={() => void handleCancelPending(job.id)}
                          className="font-bold text-[#B91C1C] hover:underline cursor-pointer"
                        >
                          Cancel Request
                        </button>
                      )}

                      {job.status === "failed" && job.canRetry && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={retryingJobId === job.id}
                            onClick={() => void handleRetryJob(job.id, false)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium cursor-pointer disabled:opacity-50 transition-colors duration-150"
                          >
                            <RotateCcw className="w-3 h-3" />
                            {retryingJobId === job.id ? "Retrying..." : "Retry"}
                          </button>
                          {job.targetPrinter === "epson_l8050" && (
                            <button
                              type="button"
                              disabled={retryingJobId === job.id}
                              onClick={() => void handleRetryJob(job.id, true)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F1F5F9] hover:bg-slate-200 text-[#0F172A] border border-[#E2E8F0] font-medium cursor-pointer disabled:opacity-50 transition-colors duration-150"
                            >
                              Try HP B&amp;W
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
