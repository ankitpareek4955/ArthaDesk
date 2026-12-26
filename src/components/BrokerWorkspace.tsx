import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ArrowDownUp,
  ArrowLeft,
  BarChart3,
  Calendar,
  Check,
  Edit3,
  LayoutGrid,
  ListOrdered,
  Plus,
  SlidersHorizontal,
  Zap,
} from "lucide-react";
import type {
  BoardTimeframe,
  BrokerName,
  BrokerStats,
  DailyCellSummary,
  EnrichedLedgerEntry,
  EquityCurvePoint,
  ExpiryComparisonBucket,
  KpiSummary,
  MistakeCostPoint,
  MonthlyPnlPoint,
  RiskRulesConfig,
  SegmentContributionPoint,
  StrategyPerformancePoint,
} from "../types/trading";
import { BROKER_THEMES, formatINR } from "../utils/formatters";
import { AnalyticsCharts } from "./AnalyticsCharts";
import { KpiSummaryStrip } from "./KpiSummaryStrip";
import { LedgerTable } from "./LedgerTable";
import { ProLockBadge } from "./ProLockBadge";
import { ProofVerifyBadge } from "./ProofVerifyBadge";
import { TradingCalendar } from "./TradingCalendar";

export type BrokerInnerTab = "OVERVIEW" | "CALENDAR" | "ANALYTICS" | "LEDGER";

interface BrokerWorkspaceProps {
  brokerName: BrokerName;
  brokerStat: BrokerStats;
  kpi: KpiSummary;
  periodCapitalFlow?: number;
  timeframe: BoardTimeframe;
  periodBadgeLabel: string;
  entries: EnrichedLedgerEntry[];
  dailyMap: Map<string, DailyCellSummary>;
  calYear: number;
  calMonth: number;
  onMonthChange: (year: number, month: number) => void;
  selectedDate: string | null;
  onSelectDate: (isoDate: string) => void;
  equityCurve: EquityCurvePoint[];
  monthlyPnl: MonthlyPnlPoint[];
  segmentBreakdown: SegmentContributionPoint[];
  strategyPerformance: StrategyPerformancePoint[];
  mistakeCosts: MistakeCostPoint[];
  expiryComparison: [ExpiryComparisonBucket, ExpiryComparisonBucket];
  riskRules: RiskRulesConfig;
  todayIST: string;
  isRealDeskActive: boolean;
  supabase: SupabaseClient | null;
  userId?: string;
  singleBrokerMode?: boolean;
  onChangeBrokers?: () => void;
  onBackToOverview: () => void;
  onUpdateMargin: (brokerId: string, margin: number) => Promise<void>;
  onSyncBroker: (broker: BrokerName) => void;
  onLogTrade: (broker: BrokerName) => void;
  onDepositOut: (broker: BrokerName) => void;
  onEditEntry: (entry: EnrichedLedgerEntry) => void;
  onDeleteEntry: (id: string) => void;
  onOpenTaxReport: () => void;
  onSharePnlCard: () => void;
  isProActive?: boolean;
  onRequirePro?: (
    triggerFeature?: string,
    triggerDescription?: string,
  ) => void;
}

const INNER_TABS: {
  id: BrokerInnerTab;
  label: string;
  icon: typeof LayoutGrid;
}[] = [
  { id: "OVERVIEW", label: "Overview", icon: LayoutGrid },
  { id: "CALENDAR", label: "Calendar", icon: Calendar },
  { id: "ANALYTICS", label: "Analytics", icon: BarChart3 },
  { id: "LEDGER", label: "Ledger", icon: ListOrdered },
];

export function BrokerWorkspace({
  brokerName,
  brokerStat,
  kpi,
  periodCapitalFlow,
  timeframe,
  periodBadgeLabel,
  entries,
  dailyMap,
  calYear,
  calMonth,
  onMonthChange,
  selectedDate,
  onSelectDate,
  equityCurve,
  monthlyPnl,
  segmentBreakdown,
  strategyPerformance,
  mistakeCosts,
  expiryComparison,
  riskRules,
  todayIST,
  isRealDeskActive,
  supabase,
  userId,
  singleBrokerMode = false,
  onChangeBrokers,
  onBackToOverview,
  onUpdateMargin,
  onSyncBroker,
  onLogTrade,
  onDepositOut,
  onEditEntry,
  onDeleteEntry,
  onOpenTaxReport,
  onSharePnlCard,
  isProActive = true,
  onRequirePro,
}: BrokerWorkspaceProps) {
  const [innerTab, setInnerTab] = useState<BrokerInnerTab>("OVERVIEW");
  const [editingMargin, setEditingMargin] = useState(false);
  const [marginDraft, setMarginDraft] = useState("");

  useEffect(() => {
    setEditingMargin(false);
  }, [brokerName]);

  const theme = BROKER_THEMES[brokerName];
  const tradeCount = entries.filter((e) => e.entry_type === "TRADE").length;

  const startMarginEdit = () => {
    setMarginDraft(String(brokerStat.marginUtilized));
    setEditingMargin(true);
  };

  const saveMarginEdit = async () => {
    const val = Number(marginDraft);
    if (Number.isFinite(val) && val >= 0) {
      await onUpdateMargin(brokerStat.broker.id, val);
    }
    setEditingMargin(false);
  };

  const renderEmptyState = (contextTitle: string, description: string) => (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center shadow-sm dark:border-slate-700 dark:bg-slate-900/60 dark:shadow-none">
      <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-300">
        <span className={`h-2 w-2 rounded-full ${theme.dotBg}`} />
        <span>{brokerName} Account</span>
      </div>
      <h3 className="font-display mt-4 text-base font-semibold text-slate-900 dark:text-white">
        {contextTitle}
      </h3>
      <p className="mt-1.5 max-w-md text-xs text-slate-500 dark:text-slate-400">
        {description}
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={() => onSyncBroker(brokerName)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-700"
        >
          <Zap className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Sync {brokerName}</span>
        </button>
        <button
          type="button"
          onClick={() => onLogTrade(brokerName)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
        >
          <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
          <span>+ Log Trade</span>
        </button>
        <button
          type="button"
          onClick={() => onDepositOut(brokerName)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
        >
          <ArrowDownUp className="h-3.5 w-3.5" />
          <span>Deposit / Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Broker Workspace Header Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700/60 dark:bg-[#0f172a]/90 dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex flex-wrap items-center gap-3">
            {singleBrokerMode && onChangeBrokers ? (
              <button
                type="button"
                onClick={onChangeBrokers}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Change Brokers</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onBackToOverview}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Overview</span>
              </button>
            )}

            <div className="hidden h-5 w-px bg-slate-200 dark:bg-slate-700 sm:block" />

            <div className="flex items-center gap-2.5">
              <span className={`h-2.5 w-2.5 rounded-full ${theme.dotBg}`} />
              <h1 className="font-display text-base font-semibold text-slate-900 dark:text-white sm:text-lg">
                {brokerName} Workspace
              </h1>
              {brokerStat.broker.is_primary && (
                <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
                  Primary
                </span>
              )}
              <span className="font-num tabular-nums rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-800 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100">
                {tradeCount} trade{tradeCount === 1 ? "" : "s"}
              </span>
            </div>
          </div>

          {/* Broker-Scoped Quick Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!isProActive && onRequirePro) {
                  onRequirePro("Unlock Broker Sync & Auto-Import");
                  return;
                }
                onSyncBroker(brokerName);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-200 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <Zap className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Sync {brokerName}</span>
              {!isProActive && <ProLockBadge compact />}
            </button>

            <button
              type="button"
              onClick={() => onLogTrade(brokerName)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
              <span>+ Log Trade</span>
            </button>

            <button
              type="button"
              onClick={() => onDepositOut(brokerName)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-200 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <ArrowDownUp className="h-3.5 w-3.5" />
              <span>Deposit / Out</span>
            </button>
          </div>
        </div>

        {/* 4 Scoped Inner Sub-Tabs */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-white/10">
          <div className="grid w-full grid-cols-4 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 sm:inline-flex sm:w-auto dark:border-slate-800 dark:bg-slate-950/60">
            {INNER_TABS.map((t) => {
              const Icon = t.icon;
              const active = innerTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setInnerTab(t.id)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${
                      active
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-slate-400 dark:text-slate-500"
                    }`}
                  />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <span className="text-xs text-slate-500 dark:text-slate-400">
            Scoped strictly to <strong className="text-slate-700 dark:text-slate-200">{brokerName}</strong>
          </span>
        </div>
      </section>

      {/* Inner Tab 1: Overview */}
      {innerTab === "OVERVIEW" && (
        <>
          {tradeCount === 0 && entries.length === 0 ? (
            renderEmptyState(
              `No trades logged for ${brokerName} yet`,
              `Import your ${brokerName} P&L spreadsheet or screenshot, log an F&O or equity trade manually, or record starting capital to track ${brokerName} performance.`,
            )
          ) : (
            <div className="space-y-6">
              {tradeCount === 0 && (
                <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm dark:border-white/10 dark:bg-slate-900/75 dark:shadow-none sm:flex-row sm:items-center">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      No trades logged for {brokerName} yet
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Sync a {brokerName} report or log your first trade to unlock win rate, ROI, and tilt metrics.
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSyncBroker(brokerName)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-700"
                    >
                      <Zap className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Sync {brokerName}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onLogTrade(brokerName)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
                    >
                      <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                      <span>+ Log Trade</span>
                    </button>
                  </div>
                </div>
              )}

              <KpiSummaryStrip
                kpi={kpi}
                brokerStats={[brokerStat]}
                activeFilter={brokerName}
                timeframe={timeframe}
                periodBadgeLabel={periodBadgeLabel}
                periodCapitalFlow={periodCapitalFlow}
              />

              {/* Scoped Broker Capital & Margin Detail Card */}
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700/60 dark:bg-[#0f172a]/90 dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-white/10">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${theme.dotBg}`} />
                    <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                      {brokerName} Capital &amp; Margin Summary
                    </h2>
                  </div>
                  <span className="font-num tabular-nums text-xs text-slate-500 dark:text-slate-400">
                    {brokerStat.winRatePct.toFixed(0)}% Win Rate (
                    {brokerStat.winDays}W / {brokerStat.lossDays}L)
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Current Balance
                    </p>
                    <p className="font-num tabular-nums mt-1 text-base font-semibold text-slate-900 dark:text-white">
                      {formatINR(brokerStat.currentBalance)}
                    </p>
                  </div>

                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Margin Used
                      </p>
                      {!editingMargin && (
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
                      <p className="font-num tabular-nums mt-1 text-base font-semibold text-amber-700 dark:text-amber-300">
                        {formatINR(brokerStat.marginUtilized)}
                      </p>
                    )}
                  </div>

                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Available Cash
                    </p>
                    <p className="font-num tabular-nums mt-1 text-base font-semibold text-emerald-700 dark:text-emerald-300">
                      {formatINR(brokerStat.availableCash)}
                    </p>
                  </div>

                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Today&apos;s P&amp;L
                    </p>
                    <p
                      className={`font-num tabular-nums mt-1 text-base font-semibold ${
                        brokerStat.todayNetPnl > 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : brokerStat.todayNetPnl < 0
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-slate-600 dark:text-slate-300"
                      }`}
                    >
                      {formatINR(brokerStat.todayNetPnl, { showSign: true })}
                    </p>
                  </div>

                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Capital In / Out
                    </p>
                    <p className="font-num tabular-nums mt-1 text-sm font-medium text-slate-700 dark:text-slate-200">
                      {formatINR(brokerStat.depositedCapital, { compact: true })}{" "}
                      / {formatINR(brokerStat.withdrawals, { compact: true })}
                    </p>
                  </div>

                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Charges Paid
                    </p>
                    <p className="font-num tabular-nums mt-1 text-base font-semibold text-amber-700 dark:text-amber-300">
                      -{formatINR(brokerStat.totalCharges)}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Inner Tab 2: Calendar */}
      {innerTab === "CALENDAR" && (
        <TradingCalendar
          year={calYear}
          month={calMonth}
          onMonthChange={onMonthChange}
          dailyMap={dailyMap}
          activeFilter={brokerName}
          selectedDate={selectedDate}
          onSelectDate={onSelectDate}
          onSharePnlCard={onSharePnlCard}
        />
      )}

      {/* Inner Tab 3: Analytics */}
      {innerTab === "ANALYTICS" && (
        <>
          {tradeCount === 0 ? (
            renderEmptyState(
              `No analytics data for ${brokerName} yet`,
              `Log or import trades under ${brokerName} to view its equity curve, segment breakdown, strategy ROI, and behavioral tilt audit.`,
            )
          ) : (
            <div className="space-y-6">
              <AnalyticsCharts
                equityCurve={equityCurve}
                monthlyPnl={monthlyPnl}
                segmentBreakdown={segmentBreakdown}
                strategyPerformance={strategyPerformance}
                mistakeCosts={mistakeCosts}
                expiryComparison={expiryComparison}
                brokerStats={[brokerStat]}
                activeFilter={brokerName}
                isProActive={isProActive}
                onRequirePro={onRequirePro}
              />
              <ProofVerifyBadge
                entries={entries}
                riskRules={riskRules}
                todayIST={todayIST}
                periodLabel={`${periodBadgeLabel} · ${brokerName}`}
                isRealDeskActive={isRealDeskActive}
                supabase={supabase}
                userId={userId}
                isProActive={isProActive}
                onRequirePro={onRequirePro}
              />
            </div>
          )}
        </>
      )}

      {/* Inner Tab 4: Ledger */}
      {innerTab === "LEDGER" && (
        <>
          {entries.length === 0 ? (
            renderEmptyState(
              `No ledger entries for ${brokerName} yet`,
              `Sync your ${brokerName} statement or log a trade / capital transfer to populate the running balance ledger.`,
            )
          ) : (
            <LedgerTable
              enrichedEntries={entries}
              activeFilter={brokerName}
              lockBrokerFilter
              onEditEntry={onEditEntry}
              onDeleteEntry={onDeleteEntry}
              onOpenTaxReport={onOpenTaxReport}
              isProActive={isProActive}
              onRequirePro={onRequirePro}
            />
          )}
        </>
      )}
    </div>
  );
}
