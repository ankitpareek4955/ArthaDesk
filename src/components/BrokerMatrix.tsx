import { Zap } from "lucide-react";
import type { BrokerFilter, BrokerName, BrokerStats } from "../types/trading";
import { BROKER_THEMES, formatINR, formatPct } from "../utils/formatters";
import { BrokerBadge } from "./BrokerBadge";

interface BrokerMatrixProps {
  stats: BrokerStats[];
  activeFilter: BrokerFilter;
  onSelectBroker: (broker: BrokerName) => void;
  onSyncBroker?: (broker: BrokerName) => void;
  periodBadgeLabel?: string;
}

export function BrokerMatrix({
  stats,
  activeFilter,
  onSelectBroker,
  onSyncBroker,
  periodBadgeLabel,
}: BrokerMatrixProps) {
  const gridColsClass =
    stats.length <= 1
      ? "grid-cols-1"
      : stats.length === 2
      ? "grid-cols-1 sm:grid-cols-2"
      : stats.length === 3
      ? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"
      : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4";

  return (
    <section className={`grid gap-4 ${gridColsClass}`}>
      {stats.map((s) => {
        const theme = BROKER_THEMES[s.broker.broker_name];
        const isSelected = activeFilter === s.broker.broker_name;
        const isPnlPositive = s.netPnl >= 0;
        const isZeroActivity =
          s.tradeCount === 0 &&
          s.currentBalance === 0 &&
          s.depositedCapital === 0 &&
          s.withdrawals === 0;

        return (
          <div
            key={s.broker.id}
            onClick={() => onSelectBroker(s.broker.broker_name)}
            title={`Open ${s.broker.broker_name} Workspace`}
            className={`cursor-pointer rounded-2xl border p-5 shadow-sm transition dark:shadow-none ${
              isSelected
                ? "border-slate-900 bg-white ring-1 ring-slate-900/15 dark:border-emerald-400/50 dark:bg-slate-900 dark:ring-emerald-400/20"
                : isZeroActivity
                ? "border-slate-200/80 bg-white/80 hover:border-slate-300 hover:bg-white dark:border-white/10 dark:bg-slate-900/50 dark:hover:bg-slate-900/75"
                : `bg-white hover:bg-slate-50/70 dark:bg-slate-900/75 dark:hover:bg-slate-900 ${theme.cardRing}`
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <BrokerBadge
                broker={s.broker.broker_name}
                showPrimaryTag={s.broker.is_primary}
              />
              <div className="flex items-center gap-2">
                {onSyncBroker && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSyncBroker(s.broker.broker_name);
                    }}
                    title={`Sync ${s.broker.broker_name} (Free Report, Screenshot OCR, or 10s Snapshot)`}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-800 transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-700"
                  >
                    <Zap className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                    <span>Sync</span>
                  </button>
                )}
                <span
                  className={`font-num tabular-nums text-xs font-semibold ${
                    isZeroActivity
                      ? "text-slate-400 dark:text-slate-400"
                      : isPnlPositive
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {formatPct(s.roiPct)}
                </span>
              </div>
            </div>

            <div className="mt-4 flex items-baseline justify-between gap-2">
              <p
                className={`font-num tabular-nums text-xl font-semibold tracking-tight ${
                  isZeroActivity
                    ? "text-slate-500 dark:text-slate-400"
                    : "text-slate-900 dark:text-white"
                }`}
              >
                {formatINR(s.currentBalance)}
              </p>
              <span className="font-num tabular-nums text-xs text-slate-500 dark:text-slate-400">
                {s.winRatePct.toFixed(0)}% ({s.winDays}W/{s.lossDays}L)
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-y-2 border-t border-slate-100 pt-3 text-xs dark:border-white/10">
              <span className="text-slate-500 dark:text-slate-400">
                Capital In / Out
              </span>
              <span className="font-num tabular-nums text-right text-slate-700 dark:text-slate-200">
                {formatINR(s.depositedCapital, { compact: true })} /{" "}
                {formatINR(s.withdrawals, { compact: true })}
              </span>

              <span className="text-slate-500 dark:text-slate-400">
                Net Realized P&amp;L
                {periodBadgeLabel && periodBadgeLabel !== "ALL TIME" ? (
                  <span className="ml-1 font-num text-[10px] uppercase text-slate-400 dark:text-slate-400">
                    ({periodBadgeLabel})
                  </span>
                ) : null}
              </span>
              <span
                className={`font-num tabular-nums text-right font-semibold ${
                  isZeroActivity
                    ? "text-slate-500 dark:text-slate-400"
                    : isPnlPositive
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                }`}
              >
                {formatINR(s.netPnl, { showSign: true })}
              </span>

              <span className="text-slate-500 dark:text-slate-400">
                Charges Paid
              </span>
              <span
                className={`font-num tabular-nums text-right ${
                  isZeroActivity
                    ? "text-slate-500 dark:text-slate-400"
                    : "text-amber-700 dark:text-amber-300"
                }`}
              >
                -{formatINR(s.totalCharges)}
              </span>
            </div>
          </div>
        );
      })}
    </section>
  );
}
