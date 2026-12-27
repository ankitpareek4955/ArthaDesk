import { useEffect, useState } from "react";
import { ArrowUpRight, Check, Edit3, Zap } from "lucide-react";
import type { BrokerFilter, BrokerName, BrokerStats } from "../types/trading";
import { BROKER_THEMES, formatINR, formatPct } from "../utils/formatters";
import { BrokerBadge } from "./BrokerBadge";
import { ProLockBadge } from "./ProLockBadge";

interface BrokerMatrixProps {
  stats: BrokerStats[];
  activeFilter: BrokerFilter;
  onToggleBrokerFilter: (broker: BrokerName) => void;
  onOpenBrokerFocus?: (broker: BrokerName) => void;
  onUpdateMargin?: (brokerId: string, margin: number) => Promise<void>;
  onSyncBroker?: (broker: BrokerName) => void;
  periodBadgeLabel?: string;
  compactGrid?: boolean;
  isProActive?: boolean;
  onRequirePro?: (
    triggerFeature?: string,
    triggerDescription?: string,
  ) => void;
}

export function BrokerMatrix({
  stats,
  activeFilter,
  onToggleBrokerFilter,
  onOpenBrokerFocus,
  onUpdateMargin,
  onSyncBroker,
  periodBadgeLabel,
  compactGrid = false,
  isProActive = true,
  onRequirePro,
}: BrokerMatrixProps) {
  // Show the expanded single-broker telemetry strip ONLY when a single broker is actively filtered
  const focusedBrokerStats =
    activeFilter !== "ALL"
      ? stats.find((s) => s.broker.broker_name === activeFilter) ?? null
      : null;

  const [editingMargin, setEditingMargin] = useState(false);
  const [marginDraft, setMarginDraft] = useState("");

  useEffect(() => {
    setEditingMargin(false);
  }, [activeFilter]);

  const startMarginEdit = () => {
    if (!focusedBrokerStats) return;
    setMarginDraft(String(focusedBrokerStats.marginUtilized));
    setEditingMargin(true);
  };

  const saveMarginEdit = async () => {
    if (!focusedBrokerStats || !onUpdateMargin) return;
    const val = Number(marginDraft);
    if (Number.isFinite(val) && val >= 0) {
      await onUpdateMargin(focusedBrokerStats.broker.id, val);
    }
    setEditingMargin(false);
  };

  const gridColsClass = compactGrid
    ? stats.length <= 1
      ? "grid-cols-1"
      : "grid-cols-1 sm:grid-cols-2"
    : stats.length <= 1
    ? "grid-cols-1"
    : stats.length === 2
    ? "grid-cols-1 sm:grid-cols-2"
    : stats.length === 3
    ? "grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"
    : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4";

  return (
    <section className="space-y-4">
      {/* Expanded Single-Broker Strip (Hidden when All Brokers is selected) */}
      {focusedBrokerStats && (
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#00B386]/35 bg-[#00B386]/[0.04] px-5 py-4 transition-colors duration-200 dark:border-[#00B386]/30 dark:bg-[#111827] lg:flex-row lg:items-center">
          <div className="flex flex-wrap items-center gap-3">
            <BrokerBadge
              broker={focusedBrokerStats.broker.broker_name}
              showPrimaryTag={focusedBrokerStats.broker.is_primary}
              size="md"
            />
            <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {focusedBrokerStats.tradeCount} executed entries ·{" "}
              {focusedBrokerStats.winRatePct.toFixed(0)}% win days
            </span>
            {onOpenBrokerFocus && (
              <button
                type="button"
                onClick={() =>
                  onOpenBrokerFocus(focusedBrokerStats.broker.broker_name)
                }
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-800 transition hover:bg-slate-100 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <span>Open Broker Focus</span>
                <ArrowUpRight className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:gap-8">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {focusedBrokerStats.broker.broker_name} Balance
              </p>
              <p className="font-num tabular-nums mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                {formatINR(focusedBrokerStats.currentBalance)}
              </p>
            </div>

            <div>
              <div className="flex items-center gap-1.5">
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Margin Used
                </p>
                {onUpdateMargin && !editingMargin && (
                  <button
                    type="button"
                    onClick={startMarginEdit}
                    className="text-slate-400 transition hover:text-emerald-600 dark:hover:text-emerald-300"
                    title="Edit margin utilized"
                  >
                    <Edit3 className="h-3 w-3" />
                  </button>
                )}
              </div>
              {editingMargin ? (
                <div className="mt-1 flex items-center gap-1">
                  <input
                    type="number"
                    value={marginDraft}
                    onChange={(e) => setMarginDraft(e.target.value)}
                    className="font-num w-24 rounded-md border border-emerald-400 bg-white px-2 py-0.5 text-xs text-slate-900 focus:outline-none dark:border-emerald-500/50 dark:bg-slate-950 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={saveMarginEdit}
                    className="rounded-md bg-emerald-600 p-1 text-white dark:bg-emerald-500 dark:text-slate-950"
                  >
                    <Check className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <p className="font-num tabular-nums mt-0.5 text-sm font-semibold text-amber-700 dark:text-amber-300">
                  {formatINR(focusedBrokerStats.marginUtilized)}
                </p>
              )}
            </div>

            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Available Cash
              </p>
              <p className="font-num tabular-nums mt-0.5 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                {formatINR(focusedBrokerStats.availableCash)}
              </p>
            </div>

            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Today&apos;s P&amp;L
              </p>
              <p
                className={`font-num tabular-nums mt-0.5 text-sm font-semibold ${
                  focusedBrokerStats.todayNetPnl > 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : focusedBrokerStats.todayNetPnl < 0
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                {formatINR(focusedBrokerStats.todayNetPnl, { showSign: true })}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Compact 2x2 Broker Card Grid (< md) */}
      <div className="grid grid-cols-2 gap-3 md:hidden">
        {stats.map((s) => {
          const isSelected = activeFilter === s.broker.broker_name;
          const isPnlPositive = s.netPnl >= 0;
          const lockedSecondary = !isProActive && !s.broker.is_primary;
          const theme = BROKER_THEMES[s.broker.broker_name];

          return (
            <button
              key={`mob-b-${s.broker.id}`}
              type="button"
              onClick={() => {
                if (lockedSecondary && onRequirePro) {
                  onRequirePro("Unlock Multi-Broker Desk");
                  return;
                }
                onToggleBrokerFilter(s.broker.broker_name);
              }}
              className={`flex min-h-[120px] flex-col justify-between rounded-2xl border p-3.5 text-left transition active:scale-[0.98] ${
                isSelected
                  ? "border-blue-500 bg-white ring-1 ring-blue-500/20 dark:border-blue-400/70 dark:bg-[#111827]"
                  : "border-slate-200/80 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-[#1F2937] dark:bg-[#111827]"
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-num text-[10px] font-bold text-white"
                  style={{ backgroundColor: theme.hex }}
                >
                  {s.broker.broker_name.slice(0, 2).toUpperCase()}
                </span>
                {lockedSecondary ? (
                  <ProLockBadge compact />
                ) : (
                  <span
                    className={`h-2 w-2 rounded-full ${
                      s.tradeCount > 0
                        ? isPnlPositive
                          ? "bg-emerald-500"
                          : "bg-rose-500"
                        : "bg-slate-300 dark:bg-slate-600"
                    }`}
                  />
                )}
              </div>

              <div className="mt-2.5 min-w-0">
                <p className="truncate text-[13px] font-semibold text-slate-900 dark:text-white">
                  {s.broker.broker_name}
                </p>
                <p
                  className={`font-num tabular-nums mt-0.5 truncate text-[14px] font-bold ${
                    s.tradeCount === 0
                      ? "text-slate-500 dark:text-slate-400"
                      : isPnlPositive
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {formatINR(s.netPnl, { showSign: true, decimals: 0 })}
                </p>
                <p className="font-num tabular-nums truncate text-[11px] text-slate-500 dark:text-slate-400">
                  Bal {formatINR(s.currentBalance, { decimals: 0, compact: true })}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Broker Cards Grid (Desktop >= md) */}
      <div className={`hidden md:grid gap-4 ${gridColsClass}`}>
        {stats.map((s) => {
          const isSelected = activeFilter === s.broker.broker_name;
          const isPnlPositive = s.netPnl >= 0;
          const isZeroActivity =
            s.tradeCount === 0 &&
            s.currentBalance === 0 &&
            s.depositedCapital === 0 &&
            s.withdrawals === 0;

          const lockedSecondary = !isProActive && !s.broker.is_primary;

          return (
            <div
              key={s.broker.id}
              onClick={() => {
                if (lockedSecondary && onRequirePro) {
                  onRequirePro("Unlock Multi-Broker Desk");
                  return;
                }
                onToggleBrokerFilter(s.broker.broker_name);
              }}
              title={
                lockedSecondary
                  ? "Multi-broker tracking requires ArthaDesk Pro"
                  : isSelected
                  ? "Click to reset to All Brokers"
                  : `Filter dashboard by ${s.broker.broker_name}`
              }
              className={`cursor-pointer rounded-2xl border p-4 sm:p-5 transition-colors duration-200 ${
                lockedSecondary
                  ? "border-slate-200/75 bg-white/90 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-amber-400/60 dark:border-[#1F2937] dark:bg-[#111827]/85"
                  : isSelected
                  ? "border-blue-500 bg-white ring-1 ring-blue-500/20 shadow-[0_1px_2px_rgba(37,99,235,0.08)] dark:border-blue-400/70 dark:bg-[#111827]"
                  : isZeroActivity
                  ? "border-slate-200/75 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 dark:border-[#1F2937] dark:bg-[#111827] dark:hover:border-slate-700"
                  : "border-slate-200/75 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 dark:border-[#1F2937] dark:bg-[#111827] dark:hover:border-slate-700"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <BrokerBadge
                    broker={s.broker.broker_name}
                    showPrimaryTag={s.broker.is_primary}
                  />
                  {lockedSecondary && (
                    <ProLockBadge
                      compact
                      onClick={() => onRequirePro?.("Unlock Multi-Broker Desk")}
                    />
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {onSyncBroker && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!isProActive && onRequirePro) {
                          onRequirePro(
                            lockedSecondary
                              ? "Unlock Multi-Broker Desk"
                              : "Unlock Broker Sync & Auto-Import",
                          );
                          return;
                        }
                        onSyncBroker(s.broker.broker_name);
                      }}
                      title={
                        !isProActive
                          ? "Broker Sync & Auto-Import requires ArthaDesk Pro"
                          : `Sync ${s.broker.broker_name} (Report, Screenshot OCR, or 10s Snapshot)`
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-800 transition hover:bg-slate-200 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700"
                    >
                      <Zap className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                      <span>{!isProActive ? "Sync" : "Sync"}</span>
                      {!isProActive && <ProLockBadge compact />}
                    </button>
                  )}
                  <span
                    className={`font-num tabular-nums rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${
                      isZeroActivity
                        ? "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-300"
                        : isPnlPositive
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300"
                        : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300"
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
                      ? "text-slate-600 dark:text-slate-300"
                      : "text-slate-900 dark:text-white"
                  }`}
                >
                  {formatINR(s.currentBalance)}
                </p>
                <span className="font-num tabular-nums text-xs text-slate-500 dark:text-slate-400">
                  {s.winRatePct.toFixed(0)}% ({s.winDays}W/{s.lossDays}L)
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-y-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-700/60">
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
                      ? "text-slate-500 dark:text-slate-300"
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

              {onOpenBrokerFocus && (
                <div className="mt-3 flex justify-end border-t border-slate-100 pt-2.5 dark:border-slate-800/80">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenBrokerFocus(s.broker.broker_name);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 transition hover:text-emerald-600 dark:text-emerald-400 dark:hover:text-emerald-300"
                  >
                    <span>Open Broker Focus</span>
                    <ArrowUpRight className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
