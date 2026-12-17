"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { ArrowLeft, Printer } from "lucide-react";
import { ApplyWizzLogo } from "@/components/ui/ApplyWizzLogo";
import { Button, Card } from "@/components/ui/Primitives";

export default function AdminPosterPage() {
  const router = useRouter();
  const [targetUrl, setTargetUrl] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    async function init() {
      const res = await fetch("/api/admin/login", { cache: "no-store" });
      const data = await res.json();
      if (!data.authenticated) {
        router.replace("/admin/login");
        return;
      }
      setAuthorized(true);

      const url = process.env.NEXT_PUBLIC_APP_URL || window.location.origin;
      setTargetUrl(url);
      const qr = await QRCode.toDataURL(url, {
        width: 520,
        margin: 2,
        color: { dark: "#0B1D33", light: "#FFFFFF" },
      });
      setQrDataUrl(qr);
    }
    void init();
  }, [router]);

  if (!authorized) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center text-sm text-[#64748B]">
        Loading Poster...
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#F5F5F5] p-4 sm:p-8">
      <div className="max-w-2xl mx-auto mb-6 flex items-center justify-between no-print">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#475569] hover:text-[#1E1E1E]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Admin
        </Link>
        <Button onClick={() => window.print()}>
          <Printer className="w-4 h-4" />
          Print A4 Poster
        </Button>
      </div>

      <Card className="max-w-xl mx-auto overflow-hidden p-0 border-2 border-[#0B1D33]">
        {/* Branded Navy Hero */}
        <div className="bg-[#0B1D33] text-white p-8 text-center space-y-3">
          <div className="flex justify-center">
            <ApplyWizzLogo dark subtitle="PRINT" />
          </div>
          <h1 className="text-4xl font-bold tracking-tight">Scan to Print</h1>
          <p className="text-sm text-white/80">
            Print from any phone or network — no Wi-Fi switch or drivers needed
          </p>
        </div>

        <div className="p-8 text-center space-y-6 bg-white">
          {qrDataUrl && (
            <div className="inline-block p-4 rounded-3xl border-2 border-[#2C76FF] bg-[#EFFBFF]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt="Apply Wizz QR Print Code"
                className="w-64 h-64 mx-auto rounded-xl"
              />
            </div>
          )}

          <div className="text-left bg-[#F5F5F5] border border-[#E2E8F0] rounded-2xl p-5 space-y-2.5 text-sm">
            <div className="font-bold text-[#1E1E1E]">
              How to print in 20 seconds:
            </div>
            <ol className="list-decimal pl-5 space-y-1.5 text-[#475569]">
              <li>Scan this QR code with your phone camera.</li>
              <li>
                Upload your <strong>PDF or Image</strong> and pick{" "}
                <strong>B&amp;W (HP M208dw)</strong> or{" "}
                <strong>Color (Epson L8050)</strong>.
              </li>
              <li>
                Verify your <strong>@applywizz.ai</strong> email once
                *(remembered 30 days)*.
              </li>
              <li>
                Track live queue ETA &amp; collect when emailed{" "}
                <strong>&ldquo;Print Ready!&rdquo;</strong> *(Over 10 pages
                requires Admin approval.)*
              </li>
            </ol>
          </div>

          <p className="text-xs font-mono text-[#64748B]">{targetUrl}</p>
        </div>
      </Card>
    </div>
  );
}
