import { Lock, Sparkles } from "lucide-react";

interface ProLockBadgeProps {
  onClick?: () => void;
  label?: string;
  compact?: boolean;
}

export function ProLockBadge({
  onClick,
  label = "PRO",
  compact = false,
}: ProLockBadgeProps) {
  const classes = `inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 font-semibold uppercase tracking-wider text-amber-700 dark:border-amber-400/35 dark:bg-amber-400/15 dark:text-amber-300 ${
    compact ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-0.5 text-[10px]"
  }`;

  if (onClick) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        title="Unlock with ArthaDesk Pro Pass"
        className={`${classes} transition hover:border-amber-400 hover:bg-amber-500/25`}
      >
        <Lock className="h-2.5 w-2.5 shrink-0" />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <span className={classes}>
      <Lock className="h-2.5 w-2.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
}

interface ProGateBannerProps {
  title: string;
  description: string;
  ctaLabel?: string;
  compact?: boolean;
  onUnlock: () => void;
}

export function ProGateBanner({
  title,
  description,
  ctaLabel = "Unlock Pro Pass (₹149 / 30d)",
  compact = false,
  onUnlock,
}: ProGateBannerProps) {
  return (
    <div
      className={`flex flex-col items-start justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 sm:flex-row sm:items-center ${
        compact ? "p-3" : "p-4"
      }`}
    >
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <ProLockBadge />
          <span className="text-xs font-semibold text-[#111827] dark:text-white">
            {title}
          </span>
        </div>
        <p className="text-xs text-[#6B7280] dark:text-slate-300">
          {description}
        </p>
      </div>
      <button
        type="button"
        onClick={onUnlock}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#00B386] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#009e77]"
      >
        <Sparkles className="h-3.5 w-3.5" />
        <span>{ctaLabel}</span>
      </button>
    </div>
  );
}
