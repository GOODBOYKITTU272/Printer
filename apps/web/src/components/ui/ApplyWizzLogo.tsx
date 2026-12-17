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
      <rect width="32" height="32" rx="8" fill="#1E1E1E" />
      <path
        d="M6.5 22L10.2 10H12.8L16.5 22H14L13.1 19H9.9L9 22H6.5ZM10.5 16.8H12.5L11.5 13.2L10.5 16.8Z"
        fill="#2C76FF"
      />
      <path
        d="M15.8 11.5H18.2L19.6 18.4L21.5 12H23.6L25.4 18.4L26.8 11.5H29.1L26.6 22H24.3L22.5 15.8L20.7 22H18.4L15.8 11.5Z"
        fill="#29FE29"
      />
      <circle cx="26.5" cy="9.2" r="1.4" fill="#29FE29" />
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
          className={`text-sm font-bold tracking-tight truncate ${
            dark ? "text-white" : "text-[#1E1E1E]"
          }`}
        >
          APPLYWIZZ
          {subtitle && (
            <span
              className={`ml-1.5 font-semibold ${
                dark ? "text-[#29FE29]" : "text-[#2C76FF]"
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
