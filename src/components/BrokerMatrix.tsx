import { useState } from "react";
import { Check, Edit3, Zap } from "lucide-react";
import type { BrokerFilter, BrokerName, BrokerStats } from "../types/trading";
import { BROKER_THEMES, formatINR, formatPct } from "../utils/formatters";
import { BrokerBadge } from "./BrokerBadge";

interface BrokerMatrixProps {
  stats: BrokerStats[];
  activeFilter: BrokerFilter;
  onSelectBroker: (filter: BrokerFilter) => void;
  onUpdateMargin: (brokerId: string, margin: number) => Promise<void>;
  onSyncBroker?: (broker: BrokerName) => void;
  periodBadgeLabel?: string;
}

export function BrokerMatrix({
  stats,
  activeFilter,
  onSelectBroker,
  onUpdateMargin,
  onSyncBroker,
  periodBadgeLabel,
}: BrokerMatrixProps) {
  const growwStats = stats.find((s) => s.broker.broker_name === "Groww");
  const [editingMargin, setEditingMargin] = useState(false);
  const [marginDraft, setMarginDraft] = useState("");

  const startMarginEdit = () => {
    if (!growwStats) return;
    setMarginDraft(String(growwStats.marginUtilized));
    setEditingMargin(true);
  };

  const saveMarginEdit = async () => {
    if (!growwStats) return;
    const val = Number(marginDraft);
    if (Number.isFinite(val) && val >= 0) {
      await onUpdateMargin(growwStats.broker.id, val);
    }
    setEditingMargin(false);
  };

  return (
    <section className="space-y-3">
      {/* Primary Groww Desk Strip */}
      {growwStats && (
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-emerald-200 bg-emerald-50/50 px-4 py-3.5 dark:border-[#00D09C]/30 dark:bg-[#0E1517] lg:flex-row lg:items-center">
          <div className="flex items-center gap-3">
            <BrokerBadge broker="Groww" showPrimaryTag size="md" />
            <div className="h-4 w-px bg-emerald-200 dark:bg-[#1E2A28]" />
            <span className="text-xs text-slate-600 dark:text-slate-400">
              {growwStats.tradeCount} executed entries · {growwStats.winRatePct.toFixed(0)}% win days
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:gap-8">
            <div>
              <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                Groww Balance
              </p>
              <p className="font-num mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">
                {formatINR(growwStats.currentBalance)}
              </p>
            </div>

            <div>
              <div className="flex items-center gap-1">
                <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                  Margin Used
                </p>
                {!editingMargin && (
                  <button
                    onClick={startMarginEdit}
                    className="text-slate-400 hover:text-emerald-600 dark:text-slate-500 dark:hover:text-[#00D09C]"
                    title="Edit margin utilized"
                  >
                    <Edit3 className="h-3 w-3" />
                  </button>
                )}
              </div>
              {editingMargin ? (
                <div className="mt-0.5 flex items-center gap-1">
                  <input
                    type="number"
                    value={marginDraft}
                    onChange={(e) => setMarginDraft(e.target.value)}
                    className="font-num w-24 rounded border border-emerald-400 bg-white px-1.5 py-0.5 text-xs text-slate-900 focus:outline-none dark:border-[#00D09C]/50 dark:bg-[#090B0F] dark:text-white"
                  />
                  <button
                    onClick={saveMarginEdit}
                    className="rounded bg-emerald-600 p-1 text-white dark:bg-[#00D09C] dark:text-[#06120E]"
                  >
                    <Check className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <p className="font-num mt-0.5 text-sm font-semibold text-amber-700 dark:text-amber-300">
                  {formatINR(growwStats.marginUtilized)}
                </p>
              )}
            </div>

            <div>
              <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                Available Cash
              </p>
              <p className="font-num mt-0.5 text-sm font-semibold text-emerald-700 dark:text-[#00D09C]">
                {formatINR(growwStats.availableCash)}
              </p>
            </div>

            <div>
              <p className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                Today&apos;s P&amp;L
              </p>
              <p
                className={`font-num mt-0.5 text-sm font-semibold ${
                  growwStats.todayNetPnl > 0
                    ? "text-emerald-600 dark:text-[#00D09C]"
                    : growwStats.todayNetPnl < 0
                    ? "text-red-600 dark:text-red-400"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                {formatINR(growwStats.todayNetPnl, { showSign: true })}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 4 Broker Matrix Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => {
          const theme = BROKER_THEMES[s.broker.broker_name];
          const isSelected = activeFilter === s.broker.broker_name;
          const isPnlPositive = s.netPnl >= 0;

          return (
            <div
              key={s.broker.id}
              onClick={() =>
                onSelectBroker(isSelected ? "ALL" : s.broker.broker_name)
              }
              className={`cursor-pointer rounded-xl border bg-white p-4 shadow-sm transition hover:bg-slate-50 dark:bg-[#10131A] dark:shadow-none dark:hover:bg-[#141821] ${
                isSelected
                  ? "border-slate-900 ring-1 ring-slate-900/20 dark:border-white/40 dark:ring-white/25"
                  : theme.cardRing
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
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition hover:brightness-110 ${theme.badgeBg} ${theme.badgeText} ${theme.badgeBorder}`}
                    >
                      <Zap className="h-2.5 w-2.5" />
                      <span>Sync</span>
                    </button>
                  )}
                  <span
                    className={`font-num text-xs font-semibold ${
                      isPnlPositive
                        ? "text-emerald-600 dark:text-[#00D09C]"
                        : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {formatPct(s.roiPct)}
                  </span>
                </div>
              </div>

              <div className="mt-3 flex items-baseline justify-between">
                <p className="font-num text-xl font-semibold text-slate-900 dark:text-white">
                  {formatINR(s.currentBalance)}
                </p>
                <span className="font-num text-[11px] text-slate-500 dark:text-slate-400">
                  {s.winRatePct.toFixed(0)}% ({s.winDays}W/{s.lossDays}L)
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-y-1.5 border-t border-slate-100 pt-2.5 text-[11px] dark:border-[#1A1F29]">
                <span className="text-slate-500">Capital In / Out</span>
                <span className="font-num text-right text-slate-700 dark:text-slate-300">
                  {formatINR(s.depositedCapital, { compact: true })} /{" "}
                  {formatINR(s.withdrawals, { compact: true })}
                </span>

                <span className="text-slate-500">
                  Net Realized P&amp;L
                  {periodBadgeLabel && periodBadgeLabel !== "ALL TIME" ? (
                    <span className="ml-1 font-num text-[9px] uppercase text-slate-400">
                      ({periodBadgeLabel})
                    </span>
                  ) : null}
                </span>
                <span
                  className={`font-num text-right font-semibold ${
                    isPnlPositive
                      ? "text-emerald-600 dark:text-[#00D09C]"
                      : "text-red-600 dark:text-red-400"
                  }`}
                >
                  {formatINR(s.netPnl, { showSign: true })}
                </span>

                <span className="text-slate-500">Charges Paid</span>
                <span className="font-num text-right text-amber-700 dark:text-amber-300/90">
                  -{formatINR(s.totalCharges)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
