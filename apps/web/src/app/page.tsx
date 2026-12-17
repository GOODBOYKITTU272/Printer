"use client";

import React, { useEffect, useState } from "react";
import {
  UploadConfigScreen,
  type PreparedDraftState,
} from "@/components/employee/UploadConfigScreen";
import { VerifyPrintScreen } from "@/components/employee/VerifyPrintScreen";
import type { EmployeeSessionInfo, SystemStatusResponse } from "@/types/print";

export default function HomePage() {
  const [step, setStep] = useState<1 | 2>(1);
  const [draft, setDraft] = useState<PreparedDraftState | null>(null);
  const [systemStatus, setSystemStatus] = useState<SystemStatusResponse | null>(
    null
  );
  const [session, setSession] = useState<EmployeeSessionInfo>({
    authenticated: false,
    email: null,
    name: null,
    employeeId: null,
  });

  useEffect(() => {
    let active = true;

    async function loadInitial() {
      try {
        const [statusRes, sessionRes] = await Promise.all([
          fetch("/api/system/status", { cache: "no-store" }),
          fetch("/api/auth/session", { cache: "no-store" }),
        ]);
        if (!active) return;
        if (statusRes.ok) {
          setSystemStatus(await statusRes.json());
        }
        if (sessionRes.ok) {
          setSession(await sessionRes.json());
        }
      } catch {
        // Ignore transient startup network errors
      }
    }

    void loadInitial();
    const timer = setInterval(async () => {
      try {
        const res = await fetch("/api/system/status", { cache: "no-store" });
        if (active && res.ok) {
          setSystemStatus(await res.json());
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 10_000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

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
      onContinue={(nextDraft) => {
        setDraft(nextDraft);
        setStep(2);
      }}
    />
  );
}
