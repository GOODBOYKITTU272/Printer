"use client";

import React from "react";
import { ALLOWED_EMAIL_DOMAIN } from "@/lib/constants";

/**
 * Strips @applywizz.ai when present so the input only displays the username prefix,
 * while preserving other domains so domain validation can still reject them.
 */
export function toEmailPrefix(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  const suffix = `@${ALLOWED_EMAIL_DOMAIN}`;
  if (trimmed.endsWith(suffix)) {
    return trimmed.slice(0, -suffix.length);
  }
  return raw;
}

/**
 * Resolves a username or pasted email into a normalized full email address.
 */
export function resolveWorkEmail(raw: string): string {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return "";
  if (cleaned.includes("@")) return cleaned;
  return `${cleaned}@${ALLOWED_EMAIL_DOMAIN}`;
}

interface WorkEmailInputProps {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  onEnter?: () => void;
  disabled?: boolean;
  placeholder?: string;
}

export function WorkEmailInput({
  id,
  value,
  onChange,
  onEnter,
  disabled = false,
  placeholder = "ramakrishna",
}: WorkEmailInputProps) {
  const displayValue = toEmailPrefix(value);

  return (
    <div className="min-w-0 flex-1 min-h-[44px] flex items-stretch rounded-xl border border-[#E2E8F0] bg-[#F5F5F5] focus-within:border-[#2C76FF] overflow-hidden">
      <input
        id={id}
        type="text"
        inputMode="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoComplete="username"
        disabled={disabled}
        value={displayValue}
        onChange={(e) => onChange(toEmailPrefix(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === "Enter" && onEnter) {
            e.preventDefault();
            onEnter();
          }
        }}
        placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent px-3.5 py-2 text-base text-[#1E1E1E] focus:outline-none"
      />
      <span className="inline-flex items-center px-3 bg-[#E2E8F0]/60 border-l border-[#E2E8F0] text-xs font-semibold text-[#475569] select-none shrink-0">
        @{ALLOWED_EMAIL_DOMAIN}
      </span>
    </div>
  );
}
