import React from "react";

export function ApplyWizzIcon({ size = 32 }: { size?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      width={size}
      height={size}
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="32" height="32" rx="8" fill="#0F172A" />
      <path
        d="M6.5 22L10.2 10H12.8L16.5 22H14L13.1 19H9.9L9 22H6.5ZM10.5 16.8H12.5L11.5 13.2L10.5 16.8Z"
        fill="#60A5FA"
      />
      <path
        d="M15.8 11.5H18.2L19.6 18.4L21.5 12H23.6L25.4 18.4L26.8 11.5H29.1L26.6 22H24.3L22.5 15.8L20.7 22H18.4L15.8 11.5Z"
        fill="#10B981"
      />
      <circle cx="26.5" cy="9.2" r="1.4" fill="#10B981" />
    </svg>
  );
}

export function ApplyWizzLogo({
  dark = false,
  subtitle = "SNAP",
}: {
  dark?: boolean;
  subtitle?: string;
}) {
  return (
    <div className="inline-flex items-center gap-2.5 min-w-0">
      <ApplyWizzIcon size={32} />
      <div className="min-w-0 leading-tight">
        <div
          className={`text-sm font-semibold tracking-tight truncate ${
            dark ? "text-white" : "text-[#0F172A]"
          }`}
        >
          ApplyWizz
          {subtitle && (
            <span
              className={`ml-1.5 font-semibold ${
                dark ? "text-[#34D399]" : "text-[#2563EB]"
              }`}
            >
              {subtitle}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
