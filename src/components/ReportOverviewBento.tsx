import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowRight,
  ChevronRight,
  TrendingDown,
  TrendingUp,
  Zap,
} from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import type {
  BrokerFilter,
  BrokerName,
  BrokerStats,
  DailyCellSummary,
  EnrichedLedgerEntry,
  KpiSummary,
  MistakeCostPoint,
  SegmentContributionPoint,
  StrategyPerformancePoint,
} from "../types/trading";
import { BROKER_THEMES, formatDateIN, formatINR, formatPct } from "../utils/formatters";
import { ProLockBadge } from "./ProLockBadge";

export interface LedgerQuickFilter {
  strategy?: string;
  segment?: string;
  search?: string;
}

interface ReportOverviewBentoProps {
  kpi: KpiSummary;
  brokerStats: BrokerStats[];
  activeFilter: BrokerFilter;
  periodBadgeLabel: string;
  periodCapitalFlow: number;
  isPeriodScoped: boolean;
  scopedEntries: EnrichedLedgerEntry[];
  dailyMap: Map<string, DailyCellSummary>;
  strategyPerformance: StrategyPerformancePoint[];
  segmentBreakdown: SegmentContributionPoint[];
  mistakeCosts: MistakeCostPoint[];
  hasProAccess: boolean;
  onNavigateBrokers: () => void;
  onNavigateLedger: (filter?: LedgerQuickFilter) => void;
  onNavigateAnalytics: () => void;
  onSelectDay: (isoDate: string) => void;
  onSelectBroker: (broker: BrokerName) => void;
  onSyncBroker: (broker: BrokerName) => void;
  onLogTrade: () => void;
}

const MONTH_SHORT_UPPER = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

function makeMonogram(text: string): string {
  const clean = text.trim();
  if (!clean) return "—";
  const parts = clean.split(/[\s/()-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function ReportOverviewBento({
  kpi,
  brokerStats,
  activeFilter,
  periodBadgeLabel,
  periodCapitalFlow,
  isPeriodScoped,
  scopedEntries,
  dailyMap,
  strategyPerformance,
  segmentBreakdown,
  mistakeCosts,
  hasProAccess,
  onNavigateBrokers,
  onNavigateLedger,
  onNavigateAnalytics,
  onSelectDay,
  onSelectBroker,
  onSyncBroker,
  onLogTrade,
}: ReportOverviewBentoProps) {
  const { isDark } = useTheme();
  const [activityMetric, setActivityMetric] = useState<"TRADES" | "MARGIN">("TRADES");

  // Filter real trade rows scoped to active broker
  const trades = useMemo(
    () =>
      scopedEntries.filter(
        (e) =>
          e.entry_type === "TRADE" &&
          (activeFilter === "ALL" || e.broker_name === activeFilter),
      ),
    [scopedEntries, activeFilter],
  );

  // Real headline counts & Profit Factor
  const { winTradesCount, grossWinsSum, grossLossesSum, profitFactorLabel, expectancy } =
    useMemo(() => {
      let wins = 0;
      let winSum = 0;
      let lossSum = 0;
      for (const t of trades) {
        if (t.net_amount > 0) {
          wins += 1;
          winSum += t.net_amount;
        } else if (t.net_amount < 0) {
          lossSum += Math.abs(t.net_amount);
        }
      }
      let pfLabel = "0.00x";
      if (lossSum > 0) {
        pfLabel = `${(winSum / lossSum).toFixed(2)}x`;
      } else if (winSum > 0) {
        pfLabel = "∞";
      }
      const exp = trades.length > 0 ? kpi.netTradingPnl / trades.length : 0;
      return {
        winTradesCount: wins,
        grossWinsSum: winSum,
        grossLossesSum: lossSum,
        profitFactorLabel: pfLabel,
        expectancy: exp,
      };
    }, [trades, kpi.netTradingPnl]);

  // Real sparkline series (cumulative net, cumulative gross, rolling day win rate)
  const sparklines = useMemo(() => {
    const byDate = new Map<string, { net: number; gross: number }>();
    for (const t of trades) {
      const prev = byDate.get(t.entry_date) ?? { net: 0, gross: 0 };
      byDate.set(t.entry_date, {
        net: prev.net + t.net_amount,
        gross: prev.gross + t.gross_amount,
      });
    }
    const orderedDates = Array.from(byDate.keys()).sort((a, b) =>
      a.localeCompare(b),
    );
    let cumNet = 0;
    let cumGross = 0;
    let cumWinDays = 0;
    let cumTotalDays = 0;
    const netSeries: { d: string; v: number }[] = [];
    const grossSeries: { d: string; v: number }[] = [];
    const winSeries: { d: string; v: number }[] = [];

    for (const dt of orderedDates) {
      const row = byDate.get(dt)!;
      cumNet += row.net;
      cumGross += row.gross;
      if (row.net !== 0) {
        cumTotalDays += 1;
        if (row.net > 0) cumWinDays += 1;
      }
      netSeries.push({ d: dt, v: Number(cumNet.toFixed(2)) });
      grossSeries.push({ d: dt, v: Number(cumGross.toFixed(2)) });
      winSeries.push({
        d: dt,
        v: cumTotalDays > 0 ? Number(((cumWinDays / cumTotalDays) * 100).toFixed(1)) : 0,
      });
    }

    return { netSeries, grossSeries, winSeries };
  }, [trades]);

  // Real monthly Activity capsules (12 months of active/latest year)
  const activityData = useMemo(() => {
    const targetYear =
      trades.length > 0
        ? Number(trades[trades.length - 1].entry_date.slice(0, 4))
        : new Date().getFullYear();

    const buckets = MONTH_SHORT_UPPER.map((label, idx) => ({
      monthKey: `${targetYear}-${String(idx + 1).padStart(2, "0")}`,
      label,
      trades: 0,
      margin: 0,
      netPnl: 0,
    }));

    for (const t of trades) {
      const key = t.entry_date.slice(0, 7);
      const hit = buckets.find((b) => b.monthKey === key);
      if (hit) {
        hit.trades += 1;
        hit.margin += Math.round(t.margin_used || 0);
        hit.netPnl += t.net_amount;
      }
    }
    return { year: targetYear, buckets };
  }, [trades]);

  // Weakest Setups & Leaks (strictly from real trades: losing/low-win strategies, mistake tags, or segments)
  const { weakestRows, strongestRows, weakestLabelNote, strongestLabelNote } =
    useMemo(() => {
      type BarRow = {
        key: string;
        title: string;
        sub: string;
        pct: number;
        rightText: string;
        filter: LedgerQuickFilter;
      };

      const taggedStrategies = strategyPerformance.filter(
        (s) => s.strategy && s.strategy !== "Untagged",
      );

      // Strongest: strategies by net won / win rate, falling back to segment breakdown
      const strongSource =
        taggedStrategies.length > 0 ? taggedStrategies : null;
      let sRows: BarRow[] = [];
      let sNote = "By strategy";

      if (strongSource) {
        const ranked = [...strongSource]
          .filter((s) => s.netWonAfterTax >= 0 || s.winRatePct >= 50)
          .sort((a, b) => b.netWonAfterTax - a.netWonAfterTax)
          .slice(0, 4);
        const finalList =
          ranked.length > 0
            ? ranked
            : [...strongSource]
                .sort((a, b) => b.winRatePct - a.winRatePct)
                .slice(0, 4);
        sRows = finalList.map((s) => ({
          key: `st-${s.strategy}`,
          title: s.strategy,
          sub: `${s.trades} trade${s.trades === 1 ? "" : "s"} · ${formatINR(s.netWonAfterTax, { showSign: true, decimals: 0 })}`,
          pct: Math.max(4, Math.min(100, Math.round(s.winRatePct))),
          rightText: `${s.winRatePct.toFixed(0)}% Win`,
          filter: { strategy: s.strategy },
        }));
      } else if (segmentBreakdown.length > 0) {
        sNote = "By segment";
        const ranked = [...segmentBreakdown]
          .sort((a, b) => b.netPnl - a.netPnl)
          .slice(0, 4);
        sRows = ranked.map((seg) => ({
          key: `seg-s-${seg.segment}`,
          title: seg.segment,
          sub: `${seg.trades} trade${seg.trades === 1 ? "" : "s"} · ${formatINR(seg.netPnl, { showSign: true, decimals: 0 })}`,
          pct: Math.max(4, Math.min(100, Math.round(seg.winRatePct))),
          rightText: `${seg.winRatePct.toFixed(0)}% Win`,
          filter: { segment: seg.segment },
        }));
      }

      // Weakest: prioritize real losing mistake tags, then losing/low-win strategies, then segments
      let wRows: BarRow[] = [];
      let wNote = "By loss leak";

      const lossMistakes = mistakeCosts
        .filter((m) => m.netPnl < 0 && m.mistakeTag !== "Followed Plan")
        .sort((a, b) => a.netPnl - b.netPnl)
        .slice(0, 4);

      if (lossMistakes.length > 0) {
        wNote = "By mistake tag";
        const maxLoss = Math.max(1, ...lossMistakes.map((m) => Math.abs(m.netPnl)));
        wRows = lossMistakes.map((m) => ({
          key: `mk-${m.mistakeTag}`,
          title: m.mistakeTag,
          sub: `${m.trades} trade${m.trades === 1 ? "" : "s"} · ${formatINR(m.netPnl, { showSign: true, decimals: 0 })}`,
          pct: Math.max(8, Math.round((Math.abs(m.netPnl) / maxLoss) * 100)),
          rightText: `${Math.round((Math.abs(m.netPnl) / maxLoss) * 100)}% Leak`,
          filter: { search: m.mistakeTag },
        }));
      } else if (strongSource) {
        wNote = "By strategy";
        const losing = [...strongSource]
          .filter((s) => s.netWonAfterTax < 0)
          .sort((a, b) => a.netWonAfterTax - b.netWonAfterTax)
          .slice(0, 4);
        if (losing.length > 0) {
          const maxLoss = Math.max(1, ...losing.map((s) => Math.abs(s.netWonAfterTax)));
          wRows = losing.map((s) => ({
            key: `ws-${s.strategy}`,
            title: s.strategy,
            sub: `${s.trades} trade${s.trades === 1 ? "" : "s"} · ${formatINR(s.netWonAfterTax, { showSign: true, decimals: 0 })}`,
            pct: Math.max(8, Math.round((Math.abs(s.netWonAfterTax) / maxLoss) * 100)),
            rightText: `${s.winRatePct.toFixed(0)}% Win`,
            filter: { strategy: s.strategy },
          }));
        }
      } else if (segmentBreakdown.length > 0) {
        wNote = "By segment";
        const losingSegs = [...segmentBreakdown]
          .filter((seg) => seg.netPnl < 0)
          .sort((a, b) => a.netPnl - b.netPnl)
          .slice(0, 4);
        if (losingSegs.length > 0) {
          const maxLoss = Math.max(1, ...losingSegs.map((s) => Math.abs(s.netPnl)));
          wRows = losingSegs.map((seg) => ({
            key: `wseg-${seg.segment}`,
            title: seg.segment,
            sub: `${seg.trades} trade${seg.trades === 1 ? "" : "s"} · ${formatINR(seg.netPnl, { showSign: true, decimals: 0 })}`,
            pct: Math.max(8, Math.round((Math.abs(seg.netPnl) / maxLoss) * 100)),
            rightText: `${seg.winRatePct.toFixed(0)}% Win`,
            filter: { segment: seg.segment },
          }));
        }
      }

      return {
        weakestRows: wRows,
        strongestRows: sRows,
        weakestLabelNote: wNote,
        strongestLabelNote: sNote,
      };
    }, [strategyPerformance, segmentBreakdown, mistakeCosts]);

  // Top Trading Days Leaderboard (strictly from real dailyMap)
  const topDays = useMemo(() => {
    const list: DailyCellSummary[] = [];
    for (const day of dailyMap.values()) {
      if (day.tradeCount > 0) list.push(day);
    }
    return list.sort((a, b) => b.netPnl - a.netPnl).slice(0, 5);
  }, [dailyMap]);

  // Ranked Brokers (sorted by real Net P&L descending)
  const rankedBrokers = useMemo(
    () =>
      [...brokerStats].sort((a, b) => {
        if (b.netPnl !== a.netPnl) return b.netPnl - a.netPnl;
        return Number(b.broker.is_primary) - Number(a.broker.is_primary);
      }),
    [brokerStats],
  );

  const cardBase =
    "rounded-2xl border border-slate-200/75 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-all duration-150 dark:border-[#1F2937] dark:bg-[#111827]";

  const renderSparkline = (
    data: { d: string; v: number }[],
    gradId: string,
    strokeColor: string,
  ) => {
    if (data.length < 2) {
      return (
        <div className="mt-3 flex h-10 items-end">
          <div className="h-[2px] w-full rounded-full bg-slate-100 dark:bg-slate-800" />
        </div>
      );
    }
    return (
      <div className="mt-2 h-10 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={strokeColor} stopOpacity={isDark ? 0.35 : 0.22} />
                <stop offset="95%" stopColor={strokeColor} stopOpacity={0} />
              </linearGradient>
            </defs>
            <Area
              type="monotone"
              dataKey="v"
              stroke={strokeColor}
              strokeWidth={2}
              fill={`url(#${gradId})`}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Row Bento: 2x3 KPI + Sparklines (7 cols) | Tall Vertical Activity Chart (5 cols) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left: 2 rows x 3 cols KPI Grid (Desktop >= md; mobile uses horizontal snap-peek strip) */}
        <div className="hidden grid-cols-1 gap-4 sm:grid-cols-2 md:grid md:grid-cols-3 xl:col-span-7">
          {/* KPI 1: Total Balance */}
          <button
            type="button"
            onClick={onNavigateBrokers}
            className={`${cardBase} flex h-full flex-col justify-between p-5 text-left hover:-translate-y-[1px] hover:border-slate-300 hover:shadow-md dark:hover:border-slate-700`}
          >
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Total Balance
              </p>
              <p className="font-num tabular-nums mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {formatINR(kpi.currentTotalBalance, {
                  decimals: Math.abs(kpi.currentTotalBalance) >= 100000 ? 0 : 2,
                })}
              </p>
            </div>
            <p className="font-num tabular-nums mt-3 text-[11px] text-slate-500 dark:text-slate-400">
              {isPeriodScoped
                ? `Flow ${formatINR(periodCapitalFlow, { showSign: true, decimals: 0 })}`
                : `Cap ${formatINR(kpi.tradingCapital, { decimals: 0 })} · Free ${formatINR(kpi.availableFreeCash, { decimals: 0 })}`}
            </p>
          </button>

          {/* KPI 2: Active Trades (Wins / Total) */}
          <button
            type="button"
            onClick={() => onNavigateLedger()}
            className={`${cardBase} flex h-full flex-col justify-between p-5 text-left hover:-translate-y-[1px] hover:border-slate-300 hover:shadow-md dark:hover:border-slate-700`}
          >
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Winning Trades
              </p>
              <p className="font-num tabular-nums mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {winTradesCount}
                <span className="text-lg font-medium text-slate-400 dark:text-slate-500">
                  /{trades.length}
                </span>
              </p>
            </div>
            <p className="font-num tabular-nums mt-3 text-[11px] text-slate-500 dark:text-slate-400">
              Margin {formatINR(kpi.totalMarginUsed, { decimals: 0, compact: true })}
            </p>
          </button>

          {/* KPI 3: Day Win Rate */}
          <button
            type="button"
            onClick={() => onNavigateLedger()}
            className={`${cardBase} flex h-full flex-col justify-between p-5 text-left hover:-translate-y-[1px] hover:border-slate-300 hover:shadow-md dark:hover:border-slate-700`}
          >
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Day Win Rate
              </p>
              <p className="font-num tabular-nums mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {kpi.winRatePct.toFixed(1)}%
              </p>
            </div>
            <p className="font-num tabular-nums mt-3 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                {kpi.winDays}W
              </span>{" "}
              ·{" "}
              <span className="font-semibold text-rose-500 dark:text-rose-400">
                {kpi.lossDays}L
              </span>{" "}
              · Avg {formatINR(expectancy, { showSign: true, decimals: 0 })}
            </p>
          </button>

          {/* KPI 4: Net Won After Tax + Sparkline */}
          <button
            type="button"
            onClick={onNavigateAnalytics}
            className={`${cardBase} flex h-full flex-col justify-between p-5 text-left hover:-translate-y-[1px] hover:border-blue-200 hover:shadow-md dark:hover:border-blue-500/40`}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Net Won After Tax
                </p>
                <span
                  className={`font-num tabular-nums rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                    kpi.netTradingPnl >= 0
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                      : "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300"
                  }`}
                >
                  {formatPct(kpi.roiPct)}
                </span>
              </div>
              <p
                className={`font-num tabular-nums mt-1.5 text-xl font-bold tracking-tight ${
                  kpi.netTradingPnl >= 0
                    ? "text-slate-900 dark:text-white"
                    : "text-rose-600 dark:text-rose-400"
                }`}
              >
                {formatINR(kpi.netTradingPnl, { showSign: true, decimals: 0 })}
              </p>
            </div>
            {renderSparkline(sparklines.netSeries, "sparkNet", "#2563EB")}
          </button>

          {/* KPI 5: Gross P&L + Sparkline */}
          <button
            type="button"
            onClick={onNavigateAnalytics}
            className={`${cardBase} flex h-full flex-col justify-between p-5 text-left hover:-translate-y-[1px] hover:border-blue-200 hover:shadow-md dark:hover:border-blue-500/40`}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Gross P&amp;L
                </p>
                <span className="font-num tabular-nums text-[10px] font-medium text-amber-600 dark:text-amber-400">
                  -{formatINR(kpi.totalCharges, { decimals: 0 })}
                </span>
              </div>
              <p className="font-num tabular-nums mt-1.5 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                {formatINR(kpi.grossTradingPnl, { showSign: true, decimals: 0 })}
              </p>
            </div>
            {renderSparkline(sparklines.grossSeries, "sparkGross", "#2563EB")}
          </button>

          {/* KPI 6: Profit Factor + Sparkline */}
          <button
            type="button"
            onClick={onNavigateAnalytics}
            className={`${cardBase} flex h-full flex-col justify-between p-5 text-left hover:-translate-y-[1px] hover:border-blue-200 hover:shadow-md dark:hover:border-blue-500/40`}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Profit Factor
                </p>
                <span className="font-num text-[10px] font-medium text-slate-400 dark:text-slate-500">
                  {periodBadgeLabel}
                </span>
              </div>
              <p className="font-num tabular-nums mt-1.5 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                {profitFactorLabel}
              </p>
              <p className="font-num tabular-nums mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                W +{formatINR(grossWinsSum, { decimals: 0, compact: true })} / L -{formatINR(grossLossesSum, { decimals: 0, compact: true })}
              </p>
            </div>
            {renderSparkline(sparklines.winSeries, "sparkPf", "#2563EB")}
          </button>
        </div>

        {/* Right: Tall Vertical Capsule Activity Chart */}
        <div className={`${cardBase} flex flex-col justify-between p-5 xl:col-span-5`}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Activity
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {activityData.year} monthly {activityMetric === "TRADES" ? "executed trades" : "deployed margin"}
              </p>
            </div>

            <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800/80">
              {(["TRADES", "MARGIN"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setActivityMetric(mode)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                    activityMetric === mode
                      ? "bg-white text-blue-600 shadow-xs dark:bg-slate-900 dark:text-blue-400"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  {mode === "TRADES" ? "Trades" : "Margin"}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 h-[200px] w-full sm:h-[215px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={activityData.buckets}
                margin={{ top: 6, right: 4, left: -12, bottom: 0 }}
                barCategoryGap="28%"
              >
                <CartesianGrid
                  vertical={false}
                  stroke={isDark ? "rgba(255,255,255,0.06)" : "#F1F5F9"}
                />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{
                    fill: isDark ? "#64748B" : "#94A3B8",
                    fontSize: 10,
                    fontWeight: 500,
                  }}
                />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v: number) =>
                    activityMetric === "MARGIN"
                      ? formatINR(v, { compact: true })
                      : String(v)
                  }
                  tick={{
                    fill: isDark ? "#64748B" : "#94A3B8",
                    fontSize: 10,
                  }}
                />
                <Tooltip
                  cursor={{ fill: isDark ? "rgba(255,255,255,0.03)" : "rgba(37,99,235,0.04)", radius: 8 }}
                  contentStyle={{
                    backgroundColor: isDark ? "#0F172A" : "#FFFFFF",
                    border: isDark ? "1px solid #1F2937" : "1px solid #E2E8F0",
                    borderRadius: "12px",
                    fontSize: "12px",
                    color: isDark ? "#F8FAFC" : "#0F172A",
                    boxShadow: "0 12px 30px -10px rgba(15,23,42,0.18)",
                  }}
                  formatter={(value: unknown) => [
                    activityMetric === "MARGIN"
                      ? formatINR(Number(value ?? 0), { decimals: 0 })
                      : `${Number(value ?? 0)} trade${Number(value ?? 0) === 1 ? "" : "s"}`,
                    activityMetric === "MARGIN" ? "Margin Deployed" : "Executed",
                  ]}
                />
                <Bar
                  dataKey={activityMetric === "TRADES" ? "trades" : "margin"}
                  fill="#2563EB"
                  radius={[999, 999, 999, 999]}
                  maxBarSize={14}
                  background={{
                    fill: isDark ? "rgba(255,255,255,0.06)" : "#EEF2F7",
                    radius: 999,
                  }}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Middle Row: Weakest Setups & Leaks | Strongest Setups & Edges */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Weakest Setups & Leaks */}
        <div className={`${cardBase} p-5`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Weakest Setups &amp; Leaks
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {weakestLabelNote} · click a row to filter Ledger
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateAnalytics}
              className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Details
            </button>
          </div>

          <div className="mt-4 space-y-4">
            {weakestRows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center dark:border-slate-800 dark:bg-slate-900/40">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  No major leaks or losing setups detected yet.
                </p>
                <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                  Tag strategies &amp; mistake tags in Ledger to spotlight execution leaks.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateLedger()}
                  className="mt-3 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-300 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Open Ledger <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            ) : (
              weakestRows.map((row) => (
                <button
                  key={row.key}
                  type="button"
                  onClick={() => onNavigateLedger(row.filter)}
                  className="group flex w-full items-center gap-3.5 text-left transition-opacity hover:opacity-90"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 font-num text-[11px] font-bold text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
                    {makeMonogram(row.title)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[13px] font-medium text-slate-900 group-hover:text-rose-600 dark:text-slate-100 dark:group-hover:text-rose-300">
                        {row.title}
                      </span>
                      <span className="font-num tabular-nums shrink-0 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                        {row.rightText}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-rose-50 dark:bg-rose-500/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#FB7185] to-[#FB923C] transition-all duration-300"
                        style={{ width: `${row.pct}%` }}
                      />
                    </div>
                    <p className="font-num mt-1 text-[10px] text-slate-400 dark:text-slate-500">
                      {row.sub}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Strongest Setups & Edges */}
        <div className={`${cardBase} p-5`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Strongest Setups &amp; Edges
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {strongestLabelNote} · click a row to filter Ledger
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateAnalytics}
              className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Details
            </button>
          </div>

          <div className="mt-4 space-y-4">
            {strongestRows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center dark:border-slate-800 dark:bg-slate-900/40">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  No winning setups logged yet.
                </p>
                <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
                  Log trades with strategies to rank your highest-expectancy edges.
                </p>
                <button
                  type="button"
                  onClick={onLogTrade}
                  className="mt-3 inline-flex items-center gap-1 rounded-full bg-blue-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-blue-700"
                >
                  + Log Trade
                </button>
              </div>
            ) : (
              strongestRows.map((row) => (
                <button
                  key={row.key}
                  type="button"
                  onClick={() => onNavigateLedger(row.filter)}
                  className="group flex w-full items-center gap-3.5 text-left transition-opacity hover:opacity-90"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 font-num text-[11px] font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                    {makeMonogram(row.title)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-[13px] font-medium text-slate-900 group-hover:text-emerald-700 dark:text-slate-100 dark:group-hover:text-emerald-300">
                        {row.title}
                      </span>
                      <span className="font-num tabular-nums shrink-0 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                        {row.rightText}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-emerald-50 dark:bg-emerald-500/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#10B981] to-[#84CC16] transition-all duration-300"
                        style={{ width: `${row.pct}%` }}
                      />
                    </div>
                    <p className="font-num mt-1 text-[10px] text-slate-400 dark:text-slate-500">
                      {row.sub}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Bottom Row: Top Trading Days Leaderboard | Broker Performance */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Top Trading Days */}
        <div className={`${cardBase} p-5`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Top Trading Days
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Ranked sessions · click any row to inspect trades
              </p>
            </div>
            <span className="font-num text-[11px] text-slate-400 dark:text-slate-500">
              {topDays.length} session{topDays.length === 1 ? "" : "s"}
            </span>
          </div>

          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
            {topDays.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400 dark:text-slate-500">
                No trading sessions recorded in this scope yet.
              </p>
            ) : (
              topDays.map((day, idx) => {
                const isPos = day.netPnl >= 0;
                const dayNum = day.date.slice(8, 10);
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => onSelectDay(day.date)}
                    className="group flex w-full items-center justify-between gap-3 py-3 text-left transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-num text-xs font-bold ${
                          isPos
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                            : "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300"
                        }`}
                      >
                        {dayNum}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-slate-900 dark:text-slate-100">
                          {formatDateIN(day.date)}
                        </p>
                        <p className="font-num tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                          {day.tradeCount} trade{day.tradeCount === 1 ? "" : "s"} ·{" "}
                          <span
                            className={
                              isPos
                                ? "font-semibold text-emerald-600 dark:text-emerald-400"
                                : "font-semibold text-rose-600 dark:text-rose-400"
                            }
                          >
                            {formatINR(day.netPnl, { showSign: true })}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      <span
                        className={`hidden rounded-full px-2 py-0.5 font-num text-[10px] font-semibold sm:inline-flex ${
                          isPos
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                            : "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300"
                        }`}
                      >
                        {isPos ? "Gain" : "Loss"}
                      </span>
                      <div className="flex items-center gap-1.5 font-num text-xs font-bold text-slate-700 dark:text-slate-200">
                        <span>{idx + 1}</span>
                        {isPos ? (
                          <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <TrendingDown className="h-3.5 w-3.5 text-rose-500" />
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Broker Performance Leaderboard */}
        <div className={`${cardBase} p-5`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Broker Performance
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Ranked by real Net P&amp;L · click to filter
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateBrokers}
              className="inline-flex items-center gap-0.5 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              All <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/80">
            {rankedBrokers.map((s) => {
              const bName = s.broker.broker_name;
              const theme = BROKER_THEMES[bName];
              const isPos = s.netPnl >= 0;
              const lockedSecondary = !hasProAccess && !s.broker.is_primary;
              const syncLocked = !hasProAccess;

              return (
                <div
                  key={s.broker.id}
                  onClick={() => onSelectBroker(bName)}
                  className="group flex cursor-pointer items-center justify-between gap-3 py-3 transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-num text-[11px] font-bold text-white"
                      style={{ backgroundColor: theme.hex }}
                    >
                      {bName.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[13px] font-medium text-slate-900 dark:text-slate-100">
                          {bName}
                        </span>
                        {s.broker.is_primary && (
                          <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                            Primary
                          </span>
                        )}
                        {lockedSecondary && <ProLockBadge compact />}
                      </div>
                      <p className="font-num tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                        Bal {formatINR(s.currentBalance, { decimals: 0 })} · {s.tradeCount} trade{s.tradeCount === 1 ? "" : "s"}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2.5">
                    <div className="text-right">
                      <p
                        className={`font-num tabular-nums text-xs font-semibold ${
                          s.netPnl === 0
                            ? "text-slate-500 dark:text-slate-400"
                            : isPos
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {formatINR(s.netPnl, { showSign: true, decimals: 0 })}
                      </p>
                      <p className="font-num tabular-nums text-[10px] text-slate-400 dark:text-slate-500">
                        {formatPct(s.roiPct)} ROI
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSyncBroker(bName);
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-700 transition hover:border-blue-300 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-500/50"
                      title={
                        syncLocked
                          ? "Broker Sync requires ArthaDesk Pro Pass"
                          : `Sync ${bName}`
                      }
                    >
                      <Zap className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                      <span>Sync</span>
                      {syncLocked && <ProLockBadge compact />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
