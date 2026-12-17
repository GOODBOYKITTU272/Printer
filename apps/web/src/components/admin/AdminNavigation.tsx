"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  CheckSquare,
  ClipboardList,
  Layers,
  LogOut,
  QrCode,
  Settings,
  TrendingUp,
  Users,
} from "lucide-react";
import { ApplyWizzLogo } from "@/components/ui/ApplyWizzLogo";
import type { EmployeeRole } from "@/types/print";

interface AdminNavigationProps {
  actorEmail?: string;
  actorRole?: EmployeeRole;
}

export function AdminNavigation({
  actorEmail,
  actorRole = "super_admin",
}: AdminNavigationProps) {
  const pathname = usePathname();
  const router = useRouter();

  const navItems = [
    { href: "/admin", label: "Overview", icon: BarChart3, show: true },
    {
      href: "/admin/approvals",
      label: "Approvals",
      icon: CheckSquare,
      show: true,
    },
    { href: "/admin/queue", label: "Live Queue", icon: Layers, show: true },
    { href: "/admin/employees", label: "Employees", icon: Users, show: true },
    {
      href: "/admin/operations",
      label: "Operations",
      icon: ClipboardList,
      show: true,
    },
    {
      href: "/admin/reports",
      label: "Reports",
      icon: TrendingUp,
      show: true,
    },
    {
      href: "/admin/settings",
      label: "Settings",
      icon: Settings,
      show: actorRole === "super_admin",
    },
  ].filter((item) => item.show);

  async function handleLogout() {
    await Promise.all([
      fetch("/api/admin/login", { method: "DELETE" }),
      fetch("/api/auth/session", { method: "DELETE" }),
    ]);
    router.replace("/admin/login");
  }

  return (
    <header className="sticky top-0 z-30 bg-[#0B1D33] text-white shadow-sm no-print">
      <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <ApplyWizzLogo dark subtitle="SNAP ADMIN" />
          <div className="text-[11px] text-white/70 truncate">
            {actorEmail ? `${actorEmail} • ${actorRole.replace("_", " ")}` : "Scan. Print. Collect."}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/admin/poster"
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full bg-[#29FE29] text-[#1E1E1E] text-xs font-bold hover:brightness-95"
          >
            <QrCode className="w-3.5 h-3.5" />
            QR Poster
          </Link>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>
      </div>

      <nav
        aria-label="Admin sections"
        className="max-w-6xl mx-auto px-4 pb-2.5 flex items-center gap-1.5 overflow-x-auto"
      >
        {navItems.map((item) => {
          const active = pathname === item.href;
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
                active
                  ? "bg-[#2C76FF] text-white"
                  : "bg-white/10 text-white/80 hover:bg-white/20 hover:text-white"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
