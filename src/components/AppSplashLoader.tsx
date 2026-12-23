import { useEffect, useState } from "react";

interface AppSplashLoaderProps {
  visible: boolean;
  message?: string;
  subtleBackdrop?: boolean;
}

/**
 * Calm, minimalist Groww-inspired emerald progress ring splash & transition loader.
 */
export function AppSplashLoader({
  visible,
  message = "Loading your trading desk...",
  subtleBackdrop = false,
}: AppSplashLoaderProps) {
  const [rendered, setRendered] = useState(visible);

  useEffect(() => {
    if (visible) {
      setRendered(true);
      return;
    }
    const timer = window.setTimeout(() => setRendered(false), 320);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!rendered) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={message}
      className={`fixed inset-0 z-[10000] flex flex-col items-center justify-center transition-opacity duration-300 ease-out ${
        visible ? "opacity-100" : "pointer-events-none opacity-0"
      } ${
        subtleBackdrop
          ? "bg-white/85 backdrop-blur-sm dark:bg-[#0B1117]/85"
          : "bg-white dark:bg-[#0B1117]"
      }`}
    >
      <div className="relative flex h-20 w-20 items-center justify-center">
        {/* Static subtle track */}
        <svg
          className="h-20 w-20 -rotate-90"
          viewBox="0 0 80 80"
          aria-hidden="true"
        >
          <circle
            cx="40"
            cy="40"
            r="34"
            fill="none"
            className="stroke-[#E5E7EB] dark:stroke-white/[0.08]"
            strokeWidth="2.5"
          />
        </svg>

        {/* Rotating minimal emerald arc */}
        <svg
          className="absolute inset-0 h-20 w-20 animate-spin motion-reduce:animate-none"
          style={{ animationDuration: "1.15s" }}
          viewBox="0 0 80 80"
          aria-hidden="true"
        >
          <circle
            cx="40"
            cy="40"
            r="34"
            fill="none"
            stroke="#00B386"
            strokeWidth="2.75"
            strokeLinecap="round"
            strokeDasharray="68 150"
          />
        </svg>

        {/* Centered AD geometric mark */}
        <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#E5E7EB] bg-[#F7F9FB] shadow-xs dark:border-white/[0.08] dark:bg-[#151B23]">
          <svg
            viewBox="0 0 24 24"
            className="h-5 w-5"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M4 16L9.5 10.5L13 14L20 7"
              stroke="#00B386"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M15.5 7H20V11.5"
              stroke="#00B386"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>

      <div className="mt-5 flex flex-col items-center gap-1 text-center">
        <span className="font-display text-xs font-semibold tracking-[0.22em] text-[#111827] dark:text-slate-100">
          ARTHADESK
        </span>
        {message && (
          <p className="text-xs font-medium text-[#6B7280] dark:text-[#8B949E]">
            {message}
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * Lightweight shimmer skeleton tiles shown while syncing or switching workspaces.
 */
export function DashboardSkeleton() {
  return (
    <div
      className="space-y-6 animate-pulse motion-reduce:animate-none"
      aria-label="Loading desk metrics"
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.75fr)_minmax(300px,1fr)] lg:gap-8">
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-white/[0.08] dark:bg-[#151B23]"
              >
                <div className="flex items-center justify-between">
                  <div className="h-3 w-28 rounded bg-slate-200/80 dark:bg-white/[0.07]" />
                  <div className="h-7 w-7 rounded-lg bg-slate-100 dark:bg-white/[0.05]" />
                </div>
                <div className="mt-4 h-7 w-36 rounded bg-slate-200/90 dark:bg-white/[0.08]" />
                <div className="mt-4 h-3 w-full rounded bg-slate-100 dark:bg-white/[0.05]" />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="h-36 rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-white/[0.08] dark:bg-[#151B23]"
              >
                <div className="h-4 w-24 rounded bg-slate-200/80 dark:bg-white/[0.07]" />
                <div className="mt-4 h-6 w-32 rounded bg-slate-200/90 dark:bg-white/[0.08]" />
                <div className="mt-6 h-3 w-44 rounded bg-slate-100 dark:bg-white/[0.05]" />
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-5">
          <div className="h-56 rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-white/[0.08] dark:bg-[#151B23]">
            <div className="h-4 w-32 rounded bg-slate-200/80 dark:bg-white/[0.07]" />
            <div className="mt-5 h-24 w-full rounded-xl bg-slate-100 dark:bg-white/[0.05]" />
            <div className="mt-4 h-4 w-40 rounded bg-slate-100 dark:bg-white/[0.05]" />
          </div>
          <div className="h-64 rounded-2xl border border-[#E5E7EB] bg-white p-5 dark:border-white/[0.08] dark:bg-[#151B23]">
            <div className="h-4 w-28 rounded bg-slate-200/80 dark:bg-white/[0.07]" />
            <div className="mt-4 space-y-3">
              {[0, 1, 2, 3].map((row) => (
                <div
                  key={row}
                  className="h-9 w-full rounded-lg bg-slate-100 dark:bg-white/[0.05]"
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
