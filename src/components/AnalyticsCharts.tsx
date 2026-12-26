import { useState } from "react";
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Layers } from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import type {
  BrokerFilter,
  BrokerStats,
  EquityCurvePoint,
  ExpiryComparisonBucket,
  MistakeCostPoint,
  MonthlyPnlPoint,
  SegmentContributionPoint,
  StrategyPerformancePoint,
} from "../types/trading";
import { BROKER_THEMES, formatINR, formatPct } from "../utils/formatters";
import { ProGateBanner } from "./ProLockBadge";

interface AnalyticsChartsProps {
  equityCurve: EquityCurvePoint[];
  monthlyPnl: MonthlyPnlPoint[];
  segmentBreakdown: SegmentContributionPoint[];
  strategyPerformance: StrategyPerformancePoint[];
  mistakeCosts: MistakeCostPoint[];
  expiryComparison: [ExpiryComparisonBucket, ExpiryComparisonBucket];
  brokerStats: BrokerStats[];
  activeFilter: BrokerFilter;
  layoutSection?: "ALL" | "CHARTS_ONLY" | "DEEP_ONLY";
  isProActive?: boolean;
  onRequirePro?: (
    triggerFeature?: string,
    triggerDescription?: string,
  ) => void;
  onBrokerFilterChange?: (filter: BrokerFilter) => void;
}

export function AnalyticsCharts({
  equityCurve,
  monthlyPnl,
  segmentBreakdown,
  strategyPerformance,
  mistakeCosts,
  expiryComparison,
  brokerStats,
  activeFilter,
  layoutSection = "ALL",
  isProActive = true,
  onRequirePro,
  onBrokerFilterChange,
}: AnalyticsChartsProps) {
  const { isDark } = useTheme();
  const [showBrokerOverlays, setShowBrokerOverlays] = useState(true);
  const showCharts = layoutSection === "ALL" || layoutSection === "CHARTS_ONLY";
  const showDeep = layoutSection === "ALL" || layoutSection === "DEEP_ONLY";

  const axisFormatter = (v: number) => formatINR(v, { compact: true });
  const gridStroke = isDark ? "#1B202B" : "#E2E8F0";
  const tickFill = isDark ? "#64748B" : "#64748B";
  const tooltipStyle = isDark
    ? {
        backgroundColor: "#0E141D",
        border: "1px solid rgba(255,255,255,0.12)",
        borderRadius: "12px",
        padding: "10px 12px",
        fontSize: "12px",
        color: "#F1F5F9",
        boxShadow: "0 16px 36px -10px rgba(0, 0, 0, 0.65)",
      }
    : {
        backgroundColor: "#FFFFFF",
        border: "1px solid #E5E7EB",
        borderRadius: "12px",
        padding: "10px 12px",
        fontSize: "12px",
        color: "#111827",
        boxShadow: "0 12px 30px -8px rgba(15, 23, 42, 0.14)",
      };
  const tooltipLabelStyle = {
    color: isDark ? "#F8FAFC" : "#111827",
    fontWeight: 600,
    marginBottom: "4px",
  };
  const tooltipItemStyle = {
    fontVariantNumeric: "tabular-nums",
    padding: "2px 0",
  };

  const primaryEmerald = "#00B386";

  return (
    <section className="space-y-5">
      {onBrokerFilterChange && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-display text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Performance Analytics ·{" "}
            {activeFilter === "ALL" ? "All Brokers" : activeFilter}
          </span>
          <select
            value={activeFilter}
            onChange={(e) =>
              onBrokerFilterChange(e.target.value as BrokerFilter)
            }
            aria-label="Filter analytics by broker"
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="ALL">Broker: All Brokers</option>
            {brokerStats.map((b) => (
              <option key={b.broker.id} value={b.broker.broker_name}>
                Broker: {b.broker.broker_name}
              </option>
            ))}
          </select>
        </div>
      )}

      {showCharts && (
      <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-12">
        {/* Combined Equity Curve (8 cols) */}
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5 transition-colors duration-200 dark:border-white/[0.08] dark:bg-[#151B23] xl:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Equity Curve
              </h3>
              <p className="text-[11px] text-slate-500">
                Combined balance vs individual broker curves
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowBrokerOverlays((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                showBrokerOverlays
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#00D09C]"
                  : "border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900 dark:border-[#232936] dark:bg-[#151922] dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              {showBrokerOverlays ? "Broker Overlays: ON" : "Overlay Brokers"}
            </button>
          </div>

          <div className="mt-4 h-[260px] w-full">
            {equityCurve.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                Log deposits or trades to render the equity curve.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={equityCurve}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="combinedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={primaryEmerald} stopOpacity={0.25} />
                      <stop offset="95%" stopColor={primaryEmerald} stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickFill, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={axisFormatter}
                    tick={{ fill: tickFill, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={60}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    labelStyle={tooltipLabelStyle}
                    itemStyle={tooltipItemStyle}
                    cursor={{
                      stroke: isDark ? "rgba(255,255,255,0.2)" : "#CBD5E1",
                      strokeWidth: 1,
                      strokeDasharray: "3 3",
                    }}
                    formatter={(val: unknown, name: string) => [
                      formatINR(Number(val ?? 0)),
                      name,
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="Combined"
                    name="Combined Balance"
                    stroke={primaryEmerald}
                    strokeWidth={2.25}
                    fill="url(#combinedGrad)"
                  />
                  {showBrokerOverlays &&
                    brokerStats.map((b, idx) => {
                      const bName = b.broker.broker_name;
                      const theme = BROKER_THEMES[bName];
                      return (
                        <Line
                          key={b.broker.id}
                          type="monotone"
                          dataKey={bName}
                          stroke={theme.hex}
                          strokeWidth={idx === 0 ? 1.6 : 1.4}
                          dot={false}
                          strokeDasharray={idx === 0 ? undefined : "4 3"}
                        />
                      );
                    })}
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Monthly P&L Bar Chart (4 cols) */}
        <div className="rounded-2xl border border-[#E5E7EB] bg-white p-4 sm:p-5 transition-colors duration-200 dark:border-white/[0.08] dark:bg-[#151B23] xl:col-span-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Monthly Net P&amp;L
              </h3>
              <p className="text-[11px] text-slate-500">
                {activeFilter === "ALL" ? "All Brokers" : activeFilter}
              </p>
            </div>
          </div>

          <div className="mt-4 h-[260px] w-full">
            {monthlyPnl.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-500">
                No trade entries for this view yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={monthlyPnl}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: tickFill, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={axisFormatter}
                    tick={{ fill: tickFill, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={58}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    labelStyle={tooltipLabelStyle}
                    itemStyle={tooltipItemStyle}
                    cursor={{
                      fill: isDark
                        ? "rgba(255,255,255,0.04)"
                        : "rgba(15,23,42,0.04)",
                    }}
                    formatter={(val: unknown) => [
                      formatINR(Number(val ?? 0), { showSign: true }),
                      "Net P&L",
                    ]}
                  />
                  <Bar dataKey="netPnl" radius={[5, 5, 0, 0]} maxBarSize={44}>
                    {monthlyPnl.map((m) => (
                      <Cell
                        key={m.monthKey}
                        fill={
                          m.netPnl >= 0
                            ? primaryEmerald
                            : isDark
                            ? "#F26D5B"
                            : "#EB5B3C"
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
      )}

      {/* Segment & Broker Contribution */}
      {showDeep && !isProActive && onRequirePro && (
        <ProGateBanner
          title="Deep Performance & Discipline Analytics (PRO)"
          description="Segment Contribution, Strategy-Wise After-Tax ROI, Cost of Mistakes, and Expiry vs Non-Expiry breakdowns unlock with ArthaDesk Pro Pass."
          onUnlock={() => onRequirePro("Unlock Full History & Analytics")}
        />
      )}

      {showDeep && isProActive && (
      <>
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700/60 dark:bg-[#0f172a]/90 dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] lg:col-span-7">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Segment Contribution
            </h3>
            <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-800 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100">
              {activeFilter === "ALL" ? "Combined" : activeFilter}
            </span>
          </div>

          <div className="mt-4 space-y-3">
            {segmentBreakdown.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No segment trades logged yet.
              </p>
            ) : (
              (() => {
                const maxAbs = Math.max(
                  1,
                  ...segmentBreakdown.map((s) => Math.abs(s.netPnl)),
                );
                return segmentBreakdown.map((seg) => {
                  const pctWidth = Math.max(
                    6,
                    Math.round((Math.abs(seg.netPnl) / maxAbs) * 100),
                  );
                  const pos = seg.netPnl >= 0;
                  return (
                    <div key={seg.segment} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {seg.segment}
                          </span>
                          <span className="font-num text-[11px] text-slate-500">
                            {seg.trades}T · {seg.winRatePct.toFixed(0)}%W
                          </span>
                        </div>
                        <div className="font-num flex items-center gap-3">
                          <span className="text-[11px] text-amber-700 dark:text-amber-300/80">
                            -{formatINR(seg.charges, { decimals: 0 })}
                          </span>
                          <span
                            className={`font-semibold ${
                              pos
                                ? "text-emerald-600 dark:text-[#00D09C]"
                                : "text-red-600 dark:text-red-400"
                            }`}
                          >
                            {formatINR(seg.netPnl, { showSign: true })}
                          </span>
                        </div>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#191F2B]">
                        <div
                          className={`h-full rounded-full ${
                            pos
                              ? "bg-emerald-500 dark:bg-[#00D09C]"
                              : "bg-red-500"
                          }`}
                          style={{ width: `${pctWidth}%` }}
                        />
                      </div>
                    </div>
                  );
                });
              })()
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700/60 dark:bg-[#0f172a]/90 dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] lg:col-span-5">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Broker Net P&amp;L Share
          </h3>

          <div className="mt-4 space-y-3">
            {(() => {
              const maxAbs = Math.max(
                1,
                ...brokerStats.map((b) => Math.abs(b.netPnl)),
              );
              return brokerStats.map((b) => {
                const theme = BROKER_THEMES[b.broker.broker_name];
                const widthPct =
                  b.netPnl === 0
                    ? 0
                    : Math.max(
                        6,
                        Math.round((Math.abs(b.netPnl) / maxAbs) * 100),
                      );
                const pos = b.netPnl >= 0;
                return (
                  <div key={b.broker.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: theme.hex }}
                        />
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {b.broker.broker_name}
                          {b.broker.is_primary ? " (Primary)" : ""}
                        </span>
                      </div>
                      <span
                        className={`font-num font-semibold ${
                          pos
                            ? "text-emerald-600 dark:text-[#00D09C]"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {formatINR(b.netPnl, { showSign: true })}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#191F2B]">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: pos ? theme.hex : "#EF4444",
                        }}
                      />
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      </div>

      {/* Strategy Performance Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700/60 dark:bg-[#0f172a]/90 dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-700/60">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Strategy Performance (After Taxes)
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Trades, win rate, deployed margin, net won after taxes, and ROI % by strategy
            </p>
          </div>
          <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-800 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100">
            {activeFilter === "ALL" ? "Combined" : activeFilter}
          </span>
        </div>

        {strategyPerformance.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            Log trades with a strategy to compare strategy-wise after-tax returns.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:border-[#1A1F29]">
                  <th className="py-2 pr-3">Strategy</th>
                  <th className="px-3 py-2 text-right">Trades</th>
                  <th className="px-3 py-2 text-right">Win Rate %</th>
                  <th className="px-3 py-2 text-right">Total Margin Used</th>
                  <th className="px-3 py-2 text-right">Taxes &amp; Fees</th>
                  <th className="px-3 py-2 text-right">Net Won After Taxes</th>
                  <th className="py-2 pl-3 text-right">ROI %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#171B24]">
                {strategyPerformance.map((st) => {
                  const pos = st.netWonAfterTax >= 0;
                  return (
                    <tr
                      key={st.strategy}
                      className="transition hover:bg-slate-50 dark:hover:bg-[#141822]"
                    >
                      <td className="py-2.5 pr-3">
                        <span className="inline-block rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-800 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100">
                          {st.strategy}
                        </span>
                      </td>
                      <td className="font-num px-3 py-2.5 text-right text-slate-700 dark:text-slate-300">
                        {st.trades}{" "}
                        <span className="text-[10px] text-slate-400">
                          ({st.winTrades}W/{st.lossTrades}L)
                        </span>
                      </td>
                      <td className="font-num px-3 py-2.5 text-right font-medium text-slate-700 dark:text-slate-200">
                        {st.winRatePct.toFixed(1)}%
                      </td>
                      <td className="font-num px-3 py-2.5 text-right text-slate-700 dark:text-slate-300">
                        {st.totalMarginUsed > 0
                          ? formatINR(st.totalMarginUsed, { decimals: 0 })
                          : "—"}
                      </td>
                      <td className="font-num px-3 py-2.5 text-right text-amber-700 dark:text-amber-300/90">
                        -{formatINR(st.totalCharges)}
                      </td>
                      <td
                        className={`font-num px-3 py-2.5 text-right font-semibold ${
                          pos
                            ? "text-emerald-600 dark:text-[#00D09C]"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {formatINR(st.netWonAfterTax, { showSign: true })}
                      </td>
                      <td
                        className={`font-num py-2.5 pl-3 text-right font-semibold ${
                          st.totalMarginUsed === 0
                            ? "text-slate-400 dark:text-slate-600"
                            : st.roiPct >= 0
                            ? "text-emerald-600 dark:text-[#00D09C]"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {st.totalMarginUsed > 0 ? formatPct(st.roiPct) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Cost of Mistakes & Expiry Day vs Normal Day Analytics */}
      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
        {/* Cost of Mistakes Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700/60 dark:bg-[#0f172a]/90 dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] lg:col-span-7">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-700/60">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Cost of Mistakes &amp; Discipline
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Sorted by biggest rupee leak first · tag trades to spot behavioral leaks
              </p>
            </div>
            <span className="rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-800 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100">
              {activeFilter === "ALL" ? "Combined" : activeFilter}
            </span>
          </div>

          <div className="mt-4 space-y-3">
            {mistakeCosts.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                Log or import trades with Mistake / Execution Tags to quantify behavioral costs.
              </p>
            ) : (
              (() => {
                const maxAbs = Math.max(
                  1,
                  ...mistakeCosts.map((m) => Math.abs(m.netPnl)),
                );
                return mistakeCosts.map((m) => {
                  const isPlan = m.mistakeTag === "Followed Plan";
                  const isPos = m.netPnl >= 0;
                  const widthPct = Math.max(
                    6,
                    Math.round((Math.abs(m.netPnl) / maxAbs) * 100),
                  );
                  const summaryText =
                    m.netPnl < 0
                      ? `${m.mistakeTag} cost you ${formatINR(m.netPnl)} across ${m.trades} trade${m.trades === 1 ? "" : "s"}`
                      : `${m.mistakeTag} generated ${formatINR(m.netPnl, { showSign: true })} across ${m.trades} trade${m.trades === 1 ? "" : "s"}`;

                  return (
                    <div key={m.mistakeTag} className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                              isPlan
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#00D09C]"
                                : isPos
                                ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-300"
                                : "border-red-200 bg-red-50 text-red-700 dark:border-red-500/35 dark:bg-red-500/10 dark:text-red-300"
                            }`}
                          >
                            {m.mistakeTag}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {summaryText}
                          </span>
                        </div>
                        <span
                          className={`font-num font-bold ${
                            isPos
                              ? "text-emerald-600 dark:text-[#00D09C]"
                              : "text-red-600 dark:text-red-400"
                          }`}
                        >
                          {formatINR(m.netPnl, { showSign: true })}
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#191F2B]">
                        <div
                          className={`h-full rounded-full ${
                            isPos
                              ? "bg-emerald-500 dark:bg-[#00D09C]"
                              : "bg-red-500"
                          }`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                });
              })()
            )}
          </div>
        </div>

        {/* Expiry Day vs Normal Day Comparison Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700/60 dark:bg-[#0f172a]/90 dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] lg:col-span-5">
          <div className="border-b border-slate-100 pb-3 dark:border-slate-700/60">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Expiry vs. Non-Expiry Performance
            </h3>
            <p className="text-[11px] text-slate-500">
              After-tax comparison between index expiry days &amp; regular sessions
            </p>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
            {expiryComparison.map((bucket) => {
              const pos = bucket.netWonAfterTaxes >= 0;
              return (
                <div
                  key={bucket.label}
                  className={`rounded-xl border p-3.5 ${
                    bucket.isExpiry
                      ? "border-amber-200 bg-amber-50/40 dark:border-amber-500/25 dark:bg-amber-500/[0.04]"
                      : "border-slate-200 bg-slate-50 dark:border-[#1E2430] dark:bg-[#0D1017]"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {bucket.label}
                    </span>
                    <span
                      className={`font-num text-sm font-bold ${
                        pos
                          ? "text-emerald-600 dark:text-[#00D09C]"
                          : "text-red-600 dark:text-red-400"
                      }`}
                    >
                      {formatINR(bucket.netWonAfterTaxes, { showSign: true })}
                    </span>
                  </div>
                  <div className="font-num mt-2 grid grid-cols-3 gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                    <div>
                      <span className="block text-[10px] text-slate-400">
                        Trades
                      </span>
                      <strong className="text-slate-800 dark:text-slate-200">
                        {bucket.trades} ({bucket.winTrades}W/{bucket.lossTrades}L)
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400">
                        Win Rate
                      </span>
                      <strong className="text-slate-800 dark:text-slate-200">
                        {bucket.winRatePct.toFixed(1)}%
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[10px] text-slate-400">
                        Charges
                      </span>
                      <strong className="text-amber-700 dark:text-amber-300">
                        -{formatINR(bucket.chargesPaid)}
                      </strong>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      </>
      )}
    </section>
  );
}
