import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type {
  BoardTimeframe,
  BrokerFilter,
  BrokerStats,
  KpiSummary,
} from "../types/trading";
import { formatINR, formatPct } from "../utils/formatters";
import { BrokerBadge } from "./BrokerBadge";

interface KpiSummaryStripProps {
  kpi: KpiSummary;
  brokerStats: BrokerStats[];
  activeFilter: BrokerFilter;
  timeframe?: BoardTimeframe;
  periodBadgeLabel?: string;
  periodCapitalFlow?: number;
}

export function KpiSummaryStrip({
  kpi,
  brokerStats,
  activeFilter,
  timeframe = "overall",
  periodBadgeLabel = "ALL TIME",
  periodCapitalFlow,
}: KpiSummaryStripProps) {
  const [showBreakdown, setShowBreakdown] = useState(false);
  const breakdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showBreakdown) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        breakdownRef.current &&
        !breakdownRef.current.contains(e.target as Node)
      ) {
        setShowBreakdown(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowBreakdown(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [showBreakdown]);

  const isProfit = kpi.netTradingPnl >= 0;
  const isRomProfit = kpi.returnOnMarginPct >= 0;
  const winBarPct = kpi.tradingDays > 0 ? kpi.winRatePct : 0;

  return (
    <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {/* 1. Total Balance & Trading Capital */}
      <div
        ref={breakdownRef}
        className="relative rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1C212C] dark:bg-[#10131A] dark:shadow-none"
      >
        <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-slate-500">
          <span>Balance &amp; Trading Capital</span>
          <button
            type="button"
            onClick={() => setShowBreakdown((v) => !v)}
            className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium normal-case text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/25 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/20"
          >
            <span>{activeFilter === "ALL" ? "By Broker" : activeFilter}</span>
            <ChevronDown
              className={`h-3 w-3 transition-transform ${
                showBreakdown ? "rotate-180" : ""
              }`}
            />
          </button>
        </div>

        <p className="font-num mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          {formatINR(kpi.currentTotalBalance)}
        </p>

        <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-xs dark:border-[#1A1F29]">
          {timeframe !== "overall" && periodCapitalFlow !== undefined ? (
            <>
              <span className="font-num text-indigo-600 dark:text-indigo-300">
                Period Flow{" "}
                {formatINR(periodCapitalFlow, { showSign: true, decimals: 0 })}
              </span>
              <span className="font-num text-slate-500 dark:text-slate-400">
                Active Cap {formatINR(kpi.tradingCapital, { decimals: 0 })}
              </span>
            </>
          ) : (
            <>
              <span className="font-num text-indigo-600 dark:text-indigo-300">
                Cap {formatINR(kpi.tradingCapital, { decimals: 0 })}
              </span>
              <span className="font-num text-slate-500 dark:text-slate-400">
                Free {formatINR(kpi.availableFreeCash, { decimals: 0 })}
              </span>
            </>
          )}
        </div>

        {showBreakdown && (
          <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-[#262D3D] dark:bg-[#131720] dark:shadow-2xl">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Capital &amp; Balance by Broker
            </p>
            <div className="space-y-2">
              {brokerStats.map((s) => (
                <div
                  key={s.broker.id}
                  className="flex items-center justify-between text-xs"
                >
                  <BrokerBadge
                    broker={s.broker.broker_name}
                    showPrimaryTag={s.broker.is_primary}
                  />
                  <span className="font-num font-semibold text-slate-900 dark:text-white">
                    {formatINR(s.currentBalance, { decimals: 0 })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 2. Margin Deployed & Return on Margin (ROM %) */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1C212C] dark:bg-[#10131A] dark:shadow-none">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Margin Deployed &amp; ROI
          </span>
          <span
            className={`font-num rounded px-1.5 py-0.5 text-[11px] font-semibold ${
              isRomProfit
                ? "bg-emerald-50 text-emerald-700 dark:bg-[#00D09C]/12 dark:text-[#00D09C]"
                : "bg-red-50 text-red-700 dark:bg-red-500/12 dark:text-red-400"
            }`}
            title="Return on Margin = (Net Won After Taxes / Margin Used) × 100"
          >
            {formatPct(kpi.returnOnMarginPct)} ROM
          </span>
        </div>

        <p className="font-num mt-2 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          {formatINR(kpi.totalMarginUsed)}
        </p>

        <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-xs dark:border-[#1A1F29]">
          <span className="font-num text-slate-600 dark:text-slate-300">
            Avg/Trade {formatINR(kpi.avgMarginPerTrade, { decimals: 0 })}
          </span>
          <span className="font-num text-slate-500 dark:text-slate-400">
            {kpi.tradeCount} trade{kpi.tradeCount === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      {/* 3. Net Won After Taxes */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1C212C] dark:bg-[#10131A] dark:shadow-none">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Net Won After Taxes
            </span>
            <span className="font-num rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-slate-600 dark:border-[#232936] dark:bg-[#151922] dark:text-slate-400">
              {periodBadgeLabel}
            </span>
          </div>
          <span
            className={`font-num rounded px-1.5 py-0.5 text-[11px] font-semibold ${
              isProfit
                ? "bg-emerald-50 text-emerald-700 dark:bg-[#00D09C]/12 dark:text-[#00D09C]"
                : "bg-red-50 text-red-700 dark:bg-red-500/12 dark:text-red-400"
            }`}
          >
            {formatPct(kpi.roiPct)} ROI
          </span>
        </div>

        <p
          className={`font-num mt-2 text-2xl font-semibold tracking-tight ${
            isProfit
              ? "text-emerald-600 dark:text-[#00D09C]"
              : "text-red-600 dark:text-red-400"
          }`}
        >
          {formatINR(kpi.netTradingPnl, { showSign: true })}
        </p>

        <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-xs dark:border-[#1A1F29]">
          <span className="font-num text-slate-600 dark:text-slate-300">
            Gross {formatINR(kpi.grossTradingPnl, { showSign: true })}
          </span>
          <span className="font-num text-amber-700 dark:text-amber-300/90">
            Tax/Fees -{formatINR(kpi.totalCharges)}
          </span>
        </div>
      </div>

      {/* 4. Day Win Rate & Expectancy */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-[#1C212C] dark:bg-[#10131A] dark:shadow-none">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Day Win Rate &amp; Expectancy
          </span>
          <span className="font-num text-[11px] text-slate-500 dark:text-slate-400">
            <strong className="text-emerald-600 dark:text-[#00D09C]">
              {kpi.winDays}W
            </strong>{" "}
            ·{" "}
            <strong className="text-red-600 dark:text-red-400">
              {kpi.lossDays}L
            </strong>
          </span>
        </div>

        <div className="mt-2 flex items-baseline justify-between">
          <p className="font-num text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
            {kpi.winRatePct.toFixed(1)}%
          </p>
          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-red-200 dark:bg-red-500/30">
            <div
              className="h-full rounded-full bg-emerald-500 dark:bg-[#00D09C]"
              style={{ width: `${winBarPct}%` }}
            />
          </div>
        </div>

        <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-xs dark:border-[#1A1F29]">
          <span className="font-num text-emerald-600 dark:text-[#00D09C]">
            Avg +{formatINR(kpi.avgWin, { decimals: 0 })}
          </span>
          <span className="font-num text-red-600 dark:text-red-400">
            Avg -{formatINR(kpi.avgLoss, { decimals: 0 })}
          </span>
        </div>
      </div>
    </section>
  );
}
