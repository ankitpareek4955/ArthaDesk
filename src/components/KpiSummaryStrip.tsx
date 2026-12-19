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
    <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 sm:gap-5">
      {/* 1. Total Balance & Trading Capital */}
      <div
        ref={breakdownRef}
        className="relative flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900/75 dark:shadow-none"
      >
        <div>
          <div className="flex items-center justify-between gap-2 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <span>Balance &amp; Trading Capital</span>
            <button
              type="button"
              onClick={() => setShowBreakdown((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium normal-case text-slate-700 transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <span>{activeFilter === "ALL" ? "By Broker" : activeFilter}</span>
              <ChevronDown
                className={`h-3 w-3 transition-transform ${
                  showBreakdown ? "rotate-180" : ""
                }`}
              />
            </button>
          </div>

          <p className="font-num tabular-nums mt-3 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white xl:text-3xl">
            {formatINR(kpi.currentTotalBalance)}
          </p>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-medium dark:border-white/10">
          {timeframe !== "overall" && periodCapitalFlow !== undefined ? (
            <>
              <span className="font-num tabular-nums text-indigo-600 dark:text-indigo-300">
                Period Flow{" "}
                {formatINR(periodCapitalFlow, { showSign: true, decimals: 0 })}
              </span>
              <span className="font-num tabular-nums text-slate-600 dark:text-slate-300">
                Active Cap {formatINR(kpi.tradingCapital, { decimals: 0 })}
              </span>
            </>
          ) : (
            <>
              <span className="font-num tabular-nums text-indigo-600 dark:text-indigo-300">
                Cap {formatINR(kpi.tradingCapital, { decimals: 0 })}
              </span>
              <span className="font-num tabular-nums text-slate-600 dark:text-slate-300">
                Free {formatINR(kpi.availableFreeCash, { decimals: 0 })}
              </span>
            </>
          )}
        </div>

        {showBreakdown && (
          <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:shadow-2xl">
            <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Capital &amp; Balance by Broker
            </p>
            <div className="space-y-2.5">
              {brokerStats.map((s) => (
                <div
                  key={s.broker.id}
                  className="flex items-center justify-between text-xs"
                >
                  <BrokerBadge
                    broker={s.broker.broker_name}
                    showPrimaryTag={s.broker.is_primary}
                  />
                  <span className="font-num tabular-nums font-semibold text-slate-900 dark:text-white">
                    {formatINR(s.currentBalance, { decimals: 0 })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 2. Margin Deployed & Return on Margin (ROM %) */}
      <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900/75 dark:shadow-none">
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Margin Deployed &amp; ROI
            </span>
            <span
              className={`font-num tabular-nums shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                isRomProfit
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
              }`}
              title="Return on Margin = (Net Won After Taxes / Margin Used) × 100"
            >
              {formatPct(kpi.returnOnMarginPct)} ROM
            </span>
          </div>

          <p className="font-num tabular-nums mt-3 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white xl:text-3xl">
            {formatINR(kpi.totalMarginUsed)}
          </p>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-medium dark:border-white/10">
          <span className="font-num tabular-nums text-slate-600 dark:text-slate-300">
            Avg/Trade {formatINR(kpi.avgMarginPerTrade, { decimals: 0 })}
          </span>
          <span className="font-num tabular-nums text-slate-600 dark:text-slate-300">
            {kpi.tradeCount} trade{kpi.tradeCount === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      {/* 3. Net Won After Taxes */}
      <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900/75 dark:shadow-none">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Net Won After Taxes
              </span>
              <span className="font-num rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-slate-700 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-200">
                {periodBadgeLabel}
              </span>
            </div>
            <span
              className={`font-num tabular-nums shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                isProfit
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
              }`}
            >
              {formatPct(kpi.roiPct)} ROI
            </span>
          </div>

          <p
            className={`font-num tabular-nums mt-3 text-2xl font-semibold tracking-tight xl:text-3xl ${
              isProfit
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {formatINR(kpi.netTradingPnl, { showSign: true })}
          </p>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-medium dark:border-white/10">
          <span className="font-num tabular-nums text-slate-600 dark:text-slate-300">
            Gross {formatINR(kpi.grossTradingPnl, { showSign: true })}
          </span>
          <span className="font-num tabular-nums text-amber-700 dark:text-amber-300">
            Tax/Fees -{formatINR(kpi.totalCharges)}
          </span>
        </div>
      </div>

      {/* 4. Day Win Rate & Expectancy */}
      <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900/75 dark:shadow-none">
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Day Win Rate &amp; Expectancy
            </span>
            <span className="font-num tabular-nums text-xs text-slate-500 dark:text-slate-400">
              <strong className="text-emerald-600 dark:text-emerald-400">
                {kpi.winDays}W
              </strong>{" "}
              ·{" "}
              <strong className="text-rose-600 dark:text-rose-400">
                {kpi.lossDays}L
              </strong>
            </span>
          </div>

          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="font-num tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-white xl:text-3xl">
              {kpi.winRatePct.toFixed(1)}%
            </p>
            <div className="h-2 w-24 overflow-hidden rounded-full bg-rose-200 dark:bg-rose-500/25">
              <div
                className="h-full rounded-full bg-emerald-500 dark:bg-emerald-400"
                style={{ width: `${winBarPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-medium dark:border-white/10">
          <span className="font-num tabular-nums text-emerald-600 dark:text-emerald-400">
            Avg +{formatINR(kpi.avgWin, { decimals: 0 })}
          </span>
          <span className="font-num tabular-nums text-rose-600 dark:text-rose-400">
            Avg -{formatINR(kpi.avgLoss, { decimals: 0 })}
          </span>
        </div>
      </div>
    </section>
  );
}
