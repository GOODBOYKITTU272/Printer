"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  UploadConfigScreen,
  type PreparedDraftState,
} from "@/components/employee/UploadConfigScreen";
import { useVisibilityPoll } from "@/lib/use-visibility-poll";
import type { EmployeeSessionInfo, SystemStatusResponse } from "@/types/print";

const VerifyPrintScreen = dynamic(
  () =>
    import("@/components/employee/VerifyPrintScreen").then(
      (mod) => mod.VerifyPrintScreen
    ),
  {
    loading: () => (
      <div className="min-h-[100dvh] flex items-center justify-center max-w-md mx-auto bg-[#F5F5F5] text-sm font-medium text-[#475569]">
        Loading verification step...
      </div>
    ),
  }
);

interface HomeFlowProps {
  initialSystemStatus: SystemStatusResponse | null;
  initialSession: EmployeeSessionInfo;
}

export function HomeFlow({
  initialSystemStatus,
  initialSession,
}: HomeFlowProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [draft, setDraft] = useState<PreparedDraftState | null>(null);
  const [systemStatus, setSystemStatus] = useState<SystemStatusResponse | null>(
    initialSystemStatus
  );
  const [session, setSession] = useState<EmployeeSessionInfo>(initialSession);

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/system/status", { cache: "no-store" });
      if (res.ok) {
        setSystemStatus(await res.json());
      }
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  useEffect(() => {
    if (initialSystemStatus) return;
    const timer = setTimeout(() => {
      void refreshStatus();
    }, 0);
    return () => clearTimeout(timer);
  }, [initialSystemStatus, refreshStatus]);

  useVisibilityPoll(refreshStatus, 10_000, true);

  if (step === 2 && draft) {
    return (
      <VerifyPrintScreen
        draft={draft}
        session={session}
        onSessionChange={setSession}
        onBack={() => setStep(1)}
        onResetAll={() => {
          setDraft(null);
          setStep(1);
        }}
      />
    );
  }

  return (
    <UploadConfigScreen
      systemStatus={systemStatus}
      initialDraft={draft}
      unlimitedPrinting={session.unlimitedPrinting}
      onContinue={(nextDraft) => {
        setDraft(nextDraft);
        setStep(2);
      }}
    />
  );
}
