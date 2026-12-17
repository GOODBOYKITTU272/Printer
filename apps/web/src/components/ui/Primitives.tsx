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
    "inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-full text-sm font-semibold transition active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none cursor-pointer";

  const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
    primary: "bg-[#2C76FF] text-white hover:bg-[#1D63EB] shadow-sm",
    green: "bg-[#29FE29] text-[#1E1E1E] hover:bg-[#22E522] shadow-sm",
    secondary:
      "bg-white text-[#1E1E1E] border border-[#E2E8F0] hover:bg-[#F5F5F5]",
    danger: "bg-[#FF5C5C] text-white hover:bg-[#E84848]",
    ghost: "bg-transparent text-[#475569] hover:bg-[#F5F5F5]",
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
      className={`bg-white border border-[#E2E8F0] rounded-2xl p-4 ${className}`}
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
    success: "bg-[#29FE29]/25 text-[#1E1E1E] border border-[#29FE29]",
    warning: "bg-[#FFDE59]/50 text-[#1E1E1E] border border-[#FFDE59]",
    error: "bg-[#FF5C5C]/15 text-[#B91C1C] border border-[#FF5C5C]/40",
    neutral: "bg-[#F5F5F5] text-[#475569] border border-[#E2E8F0]",
    primary: "bg-[#EFFBFF] text-[#2C76FF] border border-[#2C76FF]/30",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${tones[tone]}`}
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
      className={`inline-flex rounded-full bg-[#F5F5F5] p-1 border border-[#E2E8F0] ${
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
            className={`min-h-[36px] px-3.5 py-1.5 rounded-full text-xs font-semibold transition cursor-pointer ${
              active
                ? "bg-[#2C76FF] text-white shadow-xs"
                : "text-[#475569] hover:text-[#1E1E1E]"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
