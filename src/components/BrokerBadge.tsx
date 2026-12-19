import type { BrokerName } from "../types/trading";
import { BROKER_THEMES } from "../utils/formatters";

interface BrokerBadgeProps {
  broker: BrokerName;
  showPrimaryTag?: boolean;
  size?: "sm" | "md";
}

export function BrokerBadge({
  broker,
  showPrimaryTag = false,
  size = "sm",
}: BrokerBadgeProps) {
  const theme = BROKER_THEMES[broker];
  const pad = size === "sm" ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-xs";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border font-medium ${pad} ${theme.badgeBg} ${theme.badgeText} ${theme.badgeBorder}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${theme.dotBg}`} />
      <span>{broker}</span>
      {showPrimaryTag && broker === "Groww" && (
        <span className="rounded border border-emerald-200 bg-emerald-100/80 px-1 py-0 text-[9px] font-bold uppercase tracking-wider text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
          Primary
        </span>
      )}
    </span>
  );
}
