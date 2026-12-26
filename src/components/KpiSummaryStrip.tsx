import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Award,
  ChevronDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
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
  columns?: 2 | 4;
  onFocusBrokers?: () => void;
  onOpenRecords?: () => void;
  onFocusAnalytics?: () => void;
}

export function KpiSummaryStrip({
  kpi,
  brokerStats,
  activeFilter,
  timeframe = "overall",
  periodBadgeLabel = "ALL TIME",
  periodCapitalFlow,
  columns = 4,
  onFocusBrokers,
  onOpenRecords,
  onFocusAnalytics,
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

  const gridClass =
    columns === 2
      ? "grid grid-cols-1 gap-4 sm:grid-cols-2"
      : "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4";

  const cardClass =
    "h-full flex flex-col justify-between rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5 transition-all duration-200 hover:-translate-y-[1px] hover:border-slate-300 hover:shadow-md dark:border-white/[0.08] dark:bg-[#151B23] dark:hover:border-white/[0.16] dark:hover:shadow-black/30";

  const netTintClass = isProfit
    ? "bg-gradient-to-br from-[#00B386]/[0.05] via-white to-white dark:from-[#00B386]/[0.07] dark:via-[#151B23] dark:to-[#151B23]"
    : "bg-gradient-to-br from-[#EB5B3C]/[0.05] via-white to-white dark:from-[#F26D5B]/[0.07] dark:via-[#151B23] dark:to-[#151B23]";

  return (
    <section className={gridClass}>
      {/* 1. Balance & Trading Capital */}
      <div
        ref={breakdownRef}
        onClick={() => onFocusBrokers?.()}
        className={`relative ${cardClass} ${onFocusBrokers ? "cursor-pointer" : ""}`}
      >
        <div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#00B386]/10 text-[#00B386]">
                <Wallet className="h-4 w-4" />
              </span>
              <span className="truncate text-xs font-medium text-[#6B7280] dark:text-[#8B949E]">
                Total Desk Balance
              </span>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowBreakdown((v) => !v);
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#E5E7EB] bg-[#F7F9FB] px-2.5 py-0.5 text-[11px] font-medium text-[#111827] transition hover:border-slate-300 dark:border-white/[0.08] dark:bg-[#0D1117] dark:text-slate-200 dark:hover:border-white/[0.16]"
            >
              <span>{activeFilter === "ALL" ? "By Broker" : activeFilter}</span>
              <ChevronDown
                className={`h-3 w-3 transition-transform ${
                  showBreakdown ? "rotate-180" : ""
                }`}
              />
            </button>
          </div>

          <p className="font-num tabular-nums mt-3.5 text-2xl font-semibold tracking-tight text-[#111827] dark:text-white xl:text-[26px]">
            {formatINR(kpi.currentTotalBalance)}
          </p>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#E5E7EB] pt-3 text-xs dark:border-white/[0.08]">
          {timeframe !== "overall" && periodCapitalFlow !== undefined ? (
            <>
              <span className="font-num tabular-nums truncate text-[#6B7280] dark:text-[#8B949E]">
                Period Flow{" "}
                <strong className="font-semibold text-[#111827] dark:text-slate-200">
                  {formatINR(periodCapitalFlow, { showSign: true, decimals: 0 })}
                </strong>
              </span>
              <span className="font-num tabular-nums shrink-0 text-[#6B7280] dark:text-[#8B949E]">
                Cap {formatINR(kpi.tradingCapital, { decimals: 0 })}
              </span>
            </>
          ) : (
            <>
              <span className="font-num tabular-nums truncate text-[#6B7280] dark:text-[#8B949E]">
                Cap{" "}
                <strong className="font-semibold text-[#111827] dark:text-slate-200">
                  {formatINR(kpi.tradingCapital, { decimals: 0 })}
                </strong>
              </span>
              <span className="font-num tabular-nums shrink-0 text-[#6B7280] dark:text-[#8B949E]">
                Free {formatINR(kpi.availableFreeCash, { decimals: 0 })}
              </span>
            </>
          )}
        </div>

        {showBreakdown && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 rounded-2xl border border-[#E5E7EB] bg-white p-3.5 shadow-xl dark:border-white/[0.1] dark:bg-[#151B23]"
          >
            <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] dark:text-[#8B949E]">
              Balance by Broker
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
                  <span className="font-num tabular-nums font-semibold text-[#111827] dark:text-white">
                    {formatINR(s.currentBalance, { decimals: 0 })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 2. Margin Deployed & ROM % */}
      <div
        onClick={() => onOpenRecords?.()}
        className={`${cardClass} ${onOpenRecords ? "cursor-pointer" : ""}`}
      >
        <div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
                <Activity className="h-4 w-4" />
              </span>
              <span className="truncate text-xs font-medium text-[#6B7280] dark:text-[#8B949E]">
                Margin Deployed
              </span>
            </div>
            <span
              className={`font-num tabular-nums shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                isRomProfit
                  ? "bg-[#00B386]/10 text-[#00B386]"
                  : "bg-[#EB5B3C]/10 text-[#EB5B3C] dark:text-[#F26D5B]"
              }`}
              title="Return on Margin = (Net Won After Taxes / Margin Used) × 100"
            >
              {formatPct(kpi.returnOnMarginPct)} ROM
            </span>
          </div>

          <p className="font-num tabular-nums mt-3.5 text-2xl font-semibold tracking-tight text-[#111827] dark:text-white xl:text-[26px]">
            {formatINR(kpi.totalMarginUsed)}
          </p>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#E5E7EB] pt-3 text-xs dark:border-white/[0.08]">
          <span className="font-num tabular-nums truncate text-[#6B7280] dark:text-[#8B949E]">
            Avg/Trade{" "}
            <strong className="font-semibold text-[#111827] dark:text-slate-200">
              {formatINR(kpi.avgMarginPerTrade, { decimals: 0 })}
            </strong>
          </span>
          <span className="font-num tabular-nums shrink-0 text-[#6B7280] dark:text-[#8B949E]">
            {kpi.tradeCount} trade{kpi.tradeCount === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      {/* 3. Net Won After Taxes */}
      <div
        onClick={() => onFocusAnalytics?.()}
        className={`${cardClass} ${netTintClass} ${onFocusAnalytics ? "cursor-pointer" : ""}`}
      >
        <div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                  isProfit
                    ? "bg-[#00B386]/10 text-[#00B386]"
                    : "bg-[#EB5B3C]/10 text-[#EB5B3C] dark:text-[#F26D5B]"
                }`}
              >
                <TrendingUp className="h-4 w-4" />
              </span>
              <span className="truncate text-xs font-medium text-[#6B7280] dark:text-[#8B949E]">
                Net Won After Tax
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <span className="hidden rounded-full bg-[#F7F9FB] px-2 py-0.5 font-num text-[10px] font-medium text-[#6B7280] dark:bg-[#0D1117] dark:text-[#8B949E] sm:inline">
                {periodBadgeLabel}
              </span>
              <span
                className={`font-num tabular-nums rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  isProfit
                    ? "bg-[#00B386]/10 text-[#00B386]"
                    : "bg-[#EB5B3C]/10 text-[#EB5B3C] dark:text-[#F26D5B]"
                }`}
              >
                {formatPct(kpi.roiPct)} ROI
              </span>
            </div>
          </div>

          <p
            className={`font-num tabular-nums mt-3.5 text-2xl font-semibold tracking-tight xl:text-[26px] ${
              isProfit
                ? "text-[#00B386]"
                : "text-[#EB5B3C] dark:text-[#F26D5B]"
            }`}
          >
            {formatINR(kpi.netTradingPnl, { showSign: true })}
          </p>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#E5E7EB] pt-3 text-xs dark:border-white/[0.08]">
          <span className="font-num tabular-nums truncate text-[#6B7280] dark:text-[#8B949E]">
            Gross {formatINR(kpi.grossTradingPnl, { showSign: true })}
          </span>
          <span className="font-num tabular-nums shrink-0 text-amber-700 dark:text-amber-300">
            Fees -{formatINR(kpi.totalCharges)}
          </span>
        </div>
      </div>

      {/* 4. Day Win Rate & Expectancy */}
      <div
        onClick={() => onFocusAnalytics?.()}
        className={`${cardClass} ${onFocusAnalytics ? "cursor-pointer" : ""}`}
      >
        <div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <Award className="h-4 w-4" />
              </span>
              <span className="truncate text-xs font-medium text-[#6B7280] dark:text-[#8B949E]">
                Day Win Rate
              </span>
            </div>

            <span className="font-num tabular-nums shrink-0 text-xs text-[#6B7280] dark:text-[#8B949E]">
              <strong className="font-semibold text-[#00B386]">
                {kpi.winDays}W
              </strong>{" "}
              ·{" "}
              <strong className="font-semibold text-[#EB5B3C] dark:text-[#F26D5B]">
                {kpi.lossDays}L
              </strong>
            </span>
          </div>

          <div className="mt-3.5 flex items-center justify-between gap-3">
            <p className="font-num tabular-nums text-2xl font-semibold tracking-tight text-[#111827] dark:text-white xl:text-[26px]">
              {kpi.winRatePct.toFixed(1)}%
            </p>
            <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[#EB5B3C]/20 dark:bg-[#F26D5B]/20">
              <div
                className="h-full rounded-full bg-[#00B386] transition-all duration-300"
                style={{ width: `${winBarPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#E5E7EB] pt-3 text-xs dark:border-white/[0.08]">
          <span className="font-num tabular-nums font-medium text-[#00B386]">
            Avg +{formatINR(kpi.avgWin, { decimals: 0 })}
          </span>
          <span className="font-num tabular-nums font-medium text-[#EB5B3C] dark:text-[#F26D5B]">
            Avg -{formatINR(kpi.avgLoss, { decimals: 0 })}
          </span>
        </div>
      </div>
    </section>
  );
}
