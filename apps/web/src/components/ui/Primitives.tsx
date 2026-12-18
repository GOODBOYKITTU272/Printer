import React from "react";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "green" | "secondary" | "danger" | "ghost";
  fullWidth?: boolean;
}

export function Button({
  variant = "primary",
  fullWidth = false,
  className = "",
  children,
  ...props
}: ButtonProps) {
  const base =
    "inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium transition-colors duration-150 disabled:opacity-50 disabled:pointer-events-none cursor-pointer";

  const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
    primary: "bg-[#2563EB] text-white hover:bg-[#1D4ED8]",
    green: "bg-[#15803D] text-white hover:bg-[#166534]",
    secondary:
      "bg-white text-[#0F172A] border border-[#CBD5E1] hover:bg-[#F8FAFC]",
    danger: "bg-[#DC2626] text-white hover:bg-[#B91C1C]",
    ghost: "bg-transparent text-[#475569] hover:bg-[#F1F5F9]",
  };

  return (
    <button
      className={`${base} ${variants[variant]} ${fullWidth ? "w-full" : ""} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Card({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`bg-white border border-[#E2E8F0] rounded-xl p-4 ${className}`}
    >
      {children}
    </div>
  );
}

export function StatusBadge({
  tone,
  children,
}: {
  tone: "success" | "warning" | "error" | "neutral" | "primary";
  children: React.ReactNode;
}) {
  const tones = {
    success: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    warning: "bg-amber-50 text-amber-800 border border-amber-200",
    error: "bg-red-50 text-red-700 border border-red-200",
    neutral: "bg-slate-100 text-slate-600 border border-slate-200",
    primary: "bg-blue-50 text-blue-700 border border-blue-200",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-xs font-medium tabular-nums ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function SegmentedToggle<T extends string>({
  options,
  value,
  onChange,
  disabled = false,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
  disabled?: boolean;
}) {
  return (
    <div
      className={`inline-flex rounded-lg bg-[#F1F5F9] p-1 border border-[#E2E8F0] ${
        disabled ? "opacity-60 pointer-events-none" : ""
      }`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            disabled={disabled}
            onClick={() => onChange(opt.value)}
            className={`min-h-[32px] px-3 py-1 rounded-md text-xs font-medium transition-colors duration-150 cursor-pointer ${
              active
                ? "bg-white text-[#0F172A] border border-[#CBD5E1]"
                : "text-[#64748B] hover:text-[#0F172A]"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
