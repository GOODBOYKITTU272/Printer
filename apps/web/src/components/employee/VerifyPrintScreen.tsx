"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  History,
  Loader2,
  Mail,
  Printer,
  XCircle,
} from "lucide-react";
import { ApplyWizzLogo } from "@/components/ui/ApplyWizzLogo";
import { PrintConfirmationDialog } from "@/components/employee/PrintConfirmationDialog";
import { Button, Card, StatusBadge } from "@/components/ui/Primitives";
import {
  WorkEmailInput,
  resolveWorkEmail,
} from "@/components/ui/WorkEmailInput";
import { ALLOWED_EMAIL_DOMAIN, PRINTER_LABELS } from "@/lib/constants";
import { formatCount, formatEta } from "@/lib/format";
import { getTimeBasedPrintMessage } from "@/lib/greetings";
import { useVisibilityPoll } from "@/lib/use-visibility-poll";
import type { EmployeeSessionInfo, JobStatus, QueueStats } from "@/types/print";
import type { PreparedDraftState } from "./UploadConfigScreen";

interface SubmittedJobState {
  id: string;
  fileName: string;
  status: JobStatus;
  requiresApproval: boolean;
  targetPrinter: "hp_m208dw" | "epson_l8050";
  totalPrintPages: number;
  rejectionReason: string | null;
  errorMessage: string | null;
  confirmedPages: number | null;
  completedAt?: string | null;
  queueStats?: QueueStats | null;
  printerOnline?: boolean;
}

interface VerifyPrintScreenProps {
  draft: PreparedDraftState;
  session: EmployeeSessionInfo;
  onSessionChange: (next: EmployeeSessionInfo) => void;
  onBack: () => void;
  onResetAll: () => void;
}

export function VerifyPrintScreen({
  draft,
  session,
  onSessionChange,
  onBack,
  onResetAll,
}: VerifyPrintScreenProps) {
  const [email, setEmail] = useState(session.email || "");
  const [otpSent, setOtpSent] = useState(false);
  const [otpDigits, setOtpDigits] = useState(["", "", "", "", "", ""]);
  const [cooldown, setCooldown] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedJob, setSubmittedJob] = useState<SubmittedJobState | null>(
    null
  );
  const [elapsedTick, setElapsedTick] = useState<{
    jobId: string;
    seconds: number;
  } | null>(null);

  const idempotencyKeyRef = useRef<string>("");
  const otpInputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const submittedJobStatus = submittedJob?.status ?? null;
  const submittedJobId = submittedJob?.id ?? null;
  const printingElapsedSec =
    submittedJobId && elapsedTick?.jobId === submittedJobId
      ? elapsedTick.seconds
      : 0;

  useEffect(() => {
    if (
      !submittedJobId ||
      (submittedJobStatus !== "printing" && submittedJobStatus !== "queued")
    ) {
      return;
    }
    const timer = setInterval(() => {
      setElapsedTick((prev) => ({
        jobId: submittedJobId,
        seconds: prev && prev.jobId === submittedJobId ? prev.seconds + 1 : 1,
      }));
    }, 1000);
    return () => clearInterval(timer);
  }, [submittedJobId, submittedJobStatus]);

  useEffect(() => {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`;
    }
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const jobIdToPoll = submittedJob?.id || null;
  const shouldPollJob = Boolean(
    submittedJob &&
      !["completed", "failed", "rejected", "expired"].includes(
        submittedJob.status
      )
  );

  const pollSubmittedJob = useCallback(async () => {
    if (!jobIdToPoll) return;
    try {
      const res = await fetch(`/api/jobs/${jobIdToPoll}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.job) {
        setSubmittedJob(data.job);
      }
    } catch {
      // Ignore transient poll errors
    }
  }, [jobIdToPoll]);

  useVisibilityPoll(pollSubmittedJob, 1500, shouldPollJob);

  async function handleSendOtp() {
    setErrorMsg(null);
    const cleaned = resolveWorkEmail(email);
    if (!cleaned.endsWith(`@${ALLOWED_EMAIL_DOMAIN}`)) {
      setErrorMsg(`Please enter your official @${ALLOWED_EMAIL_DOMAIN} email.`);
      return;
    }

    setSendingOtp(true);
    try {
      const res = await fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: cleaned }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not send OTP.");
      }
      setOtpSent(true);
      setCooldown(30);
      setOtpDigits(["", "", "", "", "", ""]);
      setTimeout(() => otpInputsRef.current[0]?.focus(), 100);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to send OTP.");
    } finally {
      setSendingOtp(false);
    }
  }

  async function handleVerifyOtpOnly(overrideOtp?: string) {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const otp = (overrideOtp ?? otpDigits.join("")).trim();
      if (otp.length !== 6) {
        throw new Error("Enter the 6-digit OTP sent to your email.");
      }

      const verifyRes = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: resolveWorkEmail(email), otp }),
      });
      const verifyData = await verifyRes.json();
      if (!verifyRes.ok) {
        throw new Error(verifyData.error || "Invalid verification code.");
      }

      onSessionChange({
        authenticated: true,
        email: verifyData.email,
        name: verifyData.name,
        employeeId: verifyData.employeeId,
        role: verifyData.role || "user",
        designation: verifyData.designation || null,
        shift: verifyData.shift || null,
        unlimitedPrinting: Boolean(verifyData.unlimitedPrinting),
        canAccessAdmin: Boolean(verifyData.canAccessAdmin),
        canAccessOperator: Boolean(verifyData.canAccessOperator),
      });
      setConfirmOpen(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to verify OTP."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmPrint(requestReason?: string) {
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const jobRes = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: draft.draftId,
          idempotencyKey: idempotencyKeyRef.current,
          colorMode: draft.colorMode,
          sides: draft.sides,
          orientation: draft.orientation,
          pagesPerSheet: draft.pagesPerSheet,
          margins: draft.margins,
          scaleMode: draft.scaleMode,
          scalePercent: draft.scalePercent,
          duplexEdge: draft.duplexEdge,
          collate: draft.collate,
          reverseOrder: draft.reverseOrder,
          detectedPaperSize: draft.detectedPaperSize || undefined,
          copies: draft.copies,
          pageRange: draft.pageRangeInput,
          queueIfOffline: draft.queueIfOffline,
          requestReason,
        }),
      });
      const jobData = await jobRes.json();
      if (!jobRes.ok) {
        if (jobRes.status === 401 || jobRes.status === 403) {
          onSessionChange({
            authenticated: false,
            email: null,
            name: null,
            employeeId: null,
            role: "user",
            designation: null,
            shift: null,
            unlimitedPrinting: false,
            canAccessAdmin: false,
            canAccessOperator: false,
          });
        }
        throw new Error(jobData.error || "Unable to submit print job.");
      }

      setConfirmOpen(false);
      setSubmittedJob(jobData.job);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to submit print job."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelSubmitted() {
    if (!submittedJob) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/jobs/${submittedJob.id}/cancel`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to cancel print request.");
      }
      setSubmittedJob((prev) =>
        prev
          ? {
              ...prev,
              status: "rejected",
              rejectionReason: "Cancelled by employee",
            }
          : prev
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to cancel print request."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSwitchEmail() {
    await fetch("/api/auth/session", { method: "DELETE" });
    onSessionChange({
      authenticated: false,
      email: null,
      name: null,
      employeeId: null,
      role: "user",
      designation: null,
      shift: null,
      unlimitedPrinting: false,
      canAccessAdmin: false,
      canAccessOperator: false,
    });
    setEmail("");
    setOtpSent(false);
    setOtpDigits(["", "", "", "", "", ""]);
    setErrorMsg(null);
  }

  function handleOtpChange(index: number, val: string) {
    const digitsOnly = val.replace(/\D/g, "");
    if (!digitsOnly) {
      const next = [...otpDigits];
      next[index] = "";
      setOtpDigits(next);
      return;
    }

    if (digitsOnly.length > 1) {
      const next = [...otpDigits];
      for (let i = 0; i < 6; i++) {
        next[i] = digitsOnly[i] || "";
      }
      setOtpDigits(next);
      otpInputsRef.current[Math.min(digitsOnly.length, 5)]?.focus();
      const joined = next.join("");
      if (joined.length === 6 && !submitting) {
        void handleVerifyOtpOnly(joined);
      }
      return;
    }

    const next = [...otpDigits];
    next[index] = digitsOnly;
    setOtpDigits(next);
    if (index < 5) {
      otpInputsRef.current[index + 1]?.focus();
    }
    const joined = next.join("");
    if (joined.length === 6 && !submitting) {
      void handleVerifyOtpOnly(joined);
    }
  }

  const isCompleted = submittedJob?.status === "completed";
  const isTerminal =
    submittedJob &&
    ["completed", "failed", "rejected", "expired"].includes(submittedJob.status);

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#F8FAFC]">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-[#0B1D33] text-white border-b border-[#1A355A]">
        <div className="max-w-5xl mx-auto w-full px-4 md:px-8 py-3 flex items-center justify-between gap-2">
          {!submittedJob ? (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 -ml-2 rounded-lg text-xs font-medium text-white/85 hover:text-white hover:bg-white/10 cursor-pointer transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              Back
            </button>
          ) : (
            <ApplyWizzLogo dark subtitle="SNAP" />
          )}

          {!submittedJob && <ApplyWizzLogo dark subtitle="SNAP" />}

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Link
              href="/history"
              className="inline-flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white transition-colors duration-150 whitespace-nowrap shrink-0"
            >
              <History className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              My Prints
            </Link>
            {!submittedJob && (
              <span className="text-xs font-medium text-white/70 tabular-nums whitespace-nowrap shrink-0">2/2</span>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl mx-auto w-full px-4 md:px-8 py-5 pb-24">
        <div
          className={
            !submittedJob
              ? "grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
              : "max-w-2xl mx-auto space-y-4"
          }
        >
        {/* Job Summary Pill */}
        {!isCompleted && (
          <div className={!submittedJob ? "min-w-0 lg:col-span-5" : "min-w-0"}>
          <Card className="p-4 space-y-2.5">
            <div className="text-sm font-bold truncate text-[#1E1E1E]">
              {draft.fileName}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <StatusBadge tone="primary">
                {draft.colorMode === "color" ? "Color" : "B&W"} •{" "}
                {draft.targetPrinter === "epson_l8050"
                  ? "Epson L8050"
                  : "HP M208dw"}
              </StatusBadge>
              <StatusBadge tone="neutral">
                {draft.sides === "double" ? "Double-sided" : "Single-sided"}
              </StatusBadge>
              <StatusBadge tone="neutral">
                {draft.orientation === "landscape" ? "Landscape" : "Portrait"}
              </StatusBadge>
              <StatusBadge tone="neutral">A4</StatusBadge>
              {draft.pagesPerSheet > 1 && (
                <StatusBadge tone="primary">
                  {draft.pagesPerSheet}/sheet
                </StatusBadge>
              )}
              <StatusBadge tone="neutral">
                {draft.scaleMode === "actual"
                  ? "100% Scale"
                  : draft.scaleMode === "custom"
                    ? `${draft.scalePercent}% Scale`
                    : draft.scaleMode === "shrink"
                      ? "Shrink Oversized"
                      : "Fit to Page"}
              </StatusBadge>
              <StatusBadge tone="neutral">
                {draft.normalizedRange === "all"
                  ? formatCount(draft.sourcePageCount, "page")
                  : `Pages ${draft.normalizedRange}`}
              </StatusBadge>
              <StatusBadge tone="neutral">
                {draft.copies} {draft.copies === 1 ? "copy" : "copies"}
              </StatusBadge>
              {draft.requiresApproval && (
                <StatusBadge tone="warning">
                  Needs Approval ({formatCount(draft.totalPrintPages, "page")})
                </StatusBadge>
              )}
            </div>
          </Card>
          </div>
        )}

        {/* Auth / OTP Card */}
        {!submittedJob && (
          <div className="min-w-0 lg:col-span-7">
          <Card className="space-y-4">
            <h2 className="text-xs font-semibold text-[#475569]">
              Verify work email
            </h2>

            {session.authenticated ? (
              <div className="rounded-lg bg-blue-50/70 border border-blue-200 p-3.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2 className="w-5 h-5 text-[#2563EB] shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#2563EB]">
                      Verified employee
                    </div>
                    <div className="text-sm font-semibold text-[#0F172A] truncate">
                      {session.email}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSwitchEmail()}
                  className="text-xs font-medium text-[#2563EB] hover:underline shrink-0 cursor-pointer"
                >
                  Switch
                </button>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <label
                    htmlFor="employee-email"
                    className="block text-sm font-semibold text-[#1E1E1E]"
                  >
                    Official Email ID
                  </label>
                  <div className="flex gap-2">
                    <WorkEmailInput
                      id="employee-email"
                      value={email}
                      onChange={setEmail}
                      onEnter={() => {
                        if (email.trim() && cooldown === 0 && !sendingOtp) {
                          void handleSendOtp();
                        }
                      }}
                    />
                    <Button
                      type="button"
                      disabled={sendingOtp || cooldown > 0 || !email.trim()}
                      onClick={() => void handleSendOtp()}
                      className="shrink-0 px-4"
                    >
                      {sendingOtp ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : cooldown > 0 ? (
                        `${cooldown}s`
                      ) : otpSent ? (
                        "Resend"
                      ) : (
                        "Send OTP"
                      )}
                    </Button>
                  </div>
                </div>

                {otpSent && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#475569] inline-flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-[#2563EB]" />
                        Enter 6-digit OTP
                      </span>
                      <span className="text-emerald-700 font-medium">
                        Code sent
                      </span>
                    </div>

                    <div className="grid grid-cols-6 gap-2">
                      {otpDigits.map((digit, i) => (
                        <input
                          key={i}
                          ref={(el) => {
                            otpInputsRef.current[i] = el;
                          }}
                          type="text"
                          inputMode="numeric"
                          autoComplete={i === 0 ? "one-time-code" : "off"}
                          maxLength={6}
                          value={digit}
                          onChange={(e) => handleOtpChange(i, e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Backspace" && !digit && i > 0) {
                              otpInputsRef.current[i - 1]?.focus();
                            } else if (
                              e.key === "Enter" &&
                              otpDigits.join("").length === 6 &&
                              !submitting
                            ) {
                              e.preventDefault();
                              void handleVerifyOtpOnly();
                            }
                          }}
                          className="h-11 text-center font-mono text-lg font-semibold tabular-nums rounded-lg border border-[#CBD5E1] bg-white focus:outline-none focus:border-[#2563EB]"
                        />
                      ))}
                    </div>
                    <p className="text-xs text-[#64748B]">
                      Verified once — remembered for 30 days on this device.
                    </p>
                  </div>
                )}
              </>
            )}

            {errorMsg && (
              <p
                role="alert"
                className="text-xs font-semibold text-[#B91C1C] bg-[#FF5C5C]/15 border border-[#FF5C5C]/40 px-3 py-2 rounded-xl"
              >
                {errorMsg}
              </p>
            )}
          </Card>
          </div>
        )}

        {/* Dedicated PRINT DONE Screen */}
        {isCompleted && submittedJob && (() => {
          const greeting = getTimeBasedPrintMessage(
            session.name || session.email || email || "there",
            PRINTER_LABELS[submittedJob.targetPrinter]
          );
          return (
          <div className="space-y-4">
            <Card className="p-6 text-center space-y-2.5">
              <div className="mx-auto w-11 h-11 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="inline-flex px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                Print completed
              </div>
              <h1 className="text-xl font-semibold tracking-tight text-[#0F172A]">
                {greeting.headline}
              </h1>
              <p className="text-sm text-[#475569]">
                {greeting.message}
              </p>
            </Card>

            <Card className="space-y-2.5 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">Document</span>
                <span className="font-semibold truncate max-w-[200px]">
                  {submittedJob.fileName}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">Printer</span>
                <span className="font-semibold">
                  {PRINTER_LABELS[submittedJob.targetPrinter]}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#64748B]">Total Printed</span>
                <span className="font-semibold">
                  {formatCount(submittedJob.totalPrintPages, "page")}
                </span>
              </div>
              <div className="pt-2 border-t border-[#E2E8F0] text-xs text-[#64748B] flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#2C76FF] shrink-0" />
                <span>
                  Confirmation emailed to{" "}
                  <strong>{session.email || email}</strong> • File deleted from
                  storage.
                </span>
              </div>
            </Card>
          </div>
          );
        })()}

        {/* Active Queue / ETA / Approval / Error Status */}
        {submittedJob && !isCompleted && (
          <Card aria-live="polite" className="space-y-3.5">
            <h2 className="text-xs font-semibold text-[#475569]">
              Queue &amp; status
            </h2>

            <div className="space-y-3 text-sm">
              <div className="flex items-center gap-2 text-emerald-700 font-medium">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>@applywizz.ai email verified</span>
              </div>

              {submittedJob.status === "pending_approval" && (
                <div className="space-y-2.5 text-amber-950 bg-amber-50 border border-amber-200 p-3.5 rounded-lg font-medium">
                  <div className="flex items-start gap-2.5">
                    <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                    <div>
                      <div className="font-semibold tabular-nums">
                        Waiting for approval ({submittedJob.totalPrintPages}{" "}
                        pages)
                      </div>
                      <div className="text-xs text-amber-900/80 mt-0.5">
                        Printing starts automatically once approved. Feel free
                        to return to your desk — an email notification will be
                        sent when ready.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleCancelSubmitted()}
                    className="text-xs font-semibold text-red-700 hover:underline cursor-pointer disabled:opacity-50"
                  >
                    Cancel request
                  </button>
                </div>
              )}

              {(submittedJob.status === "queued" ||
                submittedJob.status === "printing") && (
                <div className="space-y-3">
                  {submittedJob.printerOnline === false ? (
                    <div className="rounded-lg bg-amber-50 border border-amber-200 p-3.5 space-y-1">
                      <div className="font-semibold text-amber-950 flex items-center gap-2">
                        <Printer className="w-4 h-4 text-amber-700" />
                        Waiting for {PRINTER_LABELS[submittedJob.targetPrinter]}{" "}
                        to come online
                      </div>
                      <p className="text-xs text-amber-900/80">
                        Your job is queued for 2 hours and will print once the
                        printer is online. Confirmation will be emailed to{" "}
                        <strong>{session.email || email}</strong>.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-lg bg-blue-50/70 border border-blue-200 p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 font-semibold text-[#2563EB]">
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                          <span>
                            {submittedJob.status === "printing"
                              ? `Printing on ${PRINTER_LABELS[submittedJob.targetPrinter]}`
                              : `In queue (#${submittedJob.queueStats?.queuePosition ?? 1})`}
                          </span>
                        </div>
                        {submittedJob.status === "printing" && printingElapsedSec >= 15 ? (
                          <span className="font-mono text-xs font-medium tabular-nums px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                            Waiting {printingElapsedSec}s
                          </span>
                        ) : (
                          submittedJob.queueStats && (
                            <span className="font-mono text-xs font-medium tabular-nums px-2 py-0.5 rounded-md bg-white text-[#0F172A] border border-[#E2E8F0]">
                              ETA {formatEta(submittedJob.queueStats.etaSeconds)}
                            </span>
                          )
                        )}
                      </div>

                      {submittedJob.status === "printing" && printingElapsedSec >= 15 ? (
                        <div className="text-xs text-amber-900">
                          Taking longer than usual — waiting for{" "}
                          {PRINTER_LABELS[submittedJob.targetPrinter]} to respond.
                          Check paper tray or power if nothing prints.
                        </div>
                      ) : (
                        submittedJob.queueStats && (
                          <div className="text-xs text-[#475569] tabular-nums">
                            {submittedJob.queueStats.jobsAhead === 0
                              ? "Position 1 in queue — starting next."
                              : `${submittedJob.queueStats.jobsAhead} jobs (${submittedJob.queueStats.pagesAhead} pages) ahead in queue.`}
                          </div>
                        )
                      )}

                      <div className="text-xs text-[#64748B] flex items-center gap-1.5 pt-1.5 border-t border-blue-200">
                        <Mail className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                        <span>
                          You may close this page — we will email{" "}
                          <strong>{session.email || email}</strong> once
                          completed.
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {submittedJob.status === "rejected" && (
                <div className="flex items-start gap-2.5 text-[#0F172A] bg-red-50 border border-red-200 p-3.5 rounded-lg">
                  <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-red-800">
                      Request declined by admin
                    </div>
                    {submittedJob.rejectionReason && (
                      <div className="text-xs text-[#475569] mt-0.5">
                        {submittedJob.rejectionReason}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {(submittedJob.status === "failed" ||
                submittedJob.status === "expired") && (
                <div className="flex items-start gap-2.5 text-[#0F172A] bg-red-50 border border-red-200 p-3.5 rounded-lg">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-red-800">
                      Print did not complete
                    </div>
                    <div className="text-xs text-[#475569] mt-0.5">
                      {submittedJob.errorMessage ||
                        "Job failed or expired. Check paper or printer power."}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </Card>
        )}
        </div>
      </main>

      {/* Sticky Bottom Action */}
      <footer className="sticky bottom-0 z-20 bg-white/95 backdrop-blur border-t border-[#E2E8F0]">
        <div className="max-w-5xl mx-auto px-4 md:px-8 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))] space-y-2">
        {!submittedJob ? (
          <Button
            fullWidth
            variant={session.authenticated ? "green" : "primary"}
            disabled={
              submitting ||
              (!session.authenticated &&
                (!otpSent || otpDigits.join("").length !== 6))
            }
            onClick={() => {
              if (!session.authenticated) {
                void handleVerifyOtpOnly();
              } else {
                setConfirmOpen(true);
              }
            }}
            className="min-h-[48px] text-base"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Verifying...
              </>
            ) : session.authenticated ? (
              draft.requiresApproval && !session.unlimitedPrinting ? (
                "Review Approval Request"
              ) : (
                "Confirm & Print"
              )
            ) : (
              "Verify Email"
            )}
          </Button>
        ) : (
          <div className="flex gap-2">
            <Link
              href="/history"
              className="flex-1 inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-lg border border-[#CBD5E1] bg-white text-sm font-medium text-[#0F172A] hover:bg-[#F8FAFC] transition-colors duration-150"
            >
              <History className="w-4 h-4 text-[#2563EB]" />
              My Prints
            </Link>
            <Button
              variant={isTerminal ? "primary" : "secondary"}
              onClick={onResetAll}
              className="flex-1 min-h-[42px]"
            >
              Print Another
            </Button>
          </div>
        )}
        </div>
      </footer>

      <PrintConfirmationDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        draft={draft}
        session={session}
        submitting={submitting}
        onConfirm={(reason) => void handleConfirmPrint(reason)}
      />
    </div>
  );
}
