export function BrandMark({ className = "h-8 w-8", title = "DevChat" }) {
  return (
    <div
      className={`relative inline-flex items-center justify-center overflow-hidden rounded-[22%] bg-[#141518] border border-[#2D3038] dark:bg-[#1D2027] dark:border-[#3A3F4D] flex-shrink-0 ${className}`}
      aria-label={title}
      title={title}
    >
      <svg viewBox="0 0 64 64" className="h-full w-full" role="img" aria-hidden="true">
        <path
          d="M18 22L28 32L18 42"
          fill="none"
          stroke="#F4F3EE"
          strokeWidth="4.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M35 42H46"
          fill="none"
          stroke="#3B82F6"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        <circle cx="48" cy="18" r="3.5" fill="#1D4ED8" />
      </svg>
    </div>
  );
}

export function BrandWordmark({ markClassName = "h-8 w-8", textClassName = "text-lg", dark = false }) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <BrandMark className={markClassName} />
      <span
        className={`font-display font-bold tracking-tight ${textClassName} ${
          dark ? "text-[#F4F3EE]" : "text-ink-primary"
        }`}
      >
        DevChat
      </span>
    </div>
  );
}
