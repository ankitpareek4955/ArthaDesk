import { useEffect, useMemo, useState } from "react";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import {
  Activity,
  ArrowUpRight,
  Award,
  Briefcase,
  CheckCircle2,
  CreditCard,
  Download,
  FileText,
  ListOrdered,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Scale,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  User as UserIcon,
  X,
  Zap,
} from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import type { WorkspaceMode } from "../hooks/useTradeLedger";
import {
  type BillingPlan,
  type PaymentOrderRecord,
} from "../lib/billing";
import type { PublicRouteId } from "./PublicCompliancePages";
import {
  BROKER_ORDER,
  type BrokerAccount,
  type BrokerName,
  type LedgerEntry,
  type RiskRulesConfig,
} from "../types/trading";
import {
  BROKER_THEMES,
  formatDateIN,
  formatINR,
  formatPct,
} from "../utils/formatters";
import {
  buildMistakeCostBreakdown,
  buildStrategyPerformance,
  computeBrokerStats,
  computeKpiSummary,
  enrichLedgerEntries,
} from "../utils/ledgerAnalytics";
import { BrokerBadge } from "./BrokerBadge";
import type { LayoutMode } from "./HeaderBar";
import { ProLockBadge } from "./ProLockBadge";

export type ProfileDashboardTab = "OVERVIEW" | "RECORDS" | "BILLING" | "SETTINGS";

interface ProfileDashboardModalProps {
  isOpen: boolean;
  initialTab?: ProfileDashboardTab;
  onClose: () => void;
  user: User | null;
  supabase: SupabaseClient | null;
  workspaceMode: WorkspaceMode;
  layoutMode: LayoutMode;
  brokers: BrokerAccount[];
  entries: LedgerEntry[];
  riskRules: RiskRulesConfig;
  isKillSwitchActive: boolean;
  billingPlans?: BillingPlan[];
  paymentOrders?: PaymentOrderRecord[];
  isProActive?: boolean;
  proUntil?: string | null;
  daysRemaining?: number;
  checkoutNotice?: { type: "ok" | "pending" | "err"; text: string } | null;
  onOpenUpgradeModal?: (
    triggerFeature?: string,
    triggerDescription?: string,
  ) => void;
  onRefreshBilling?: () => void;
  onOpenPublicRoute?: (route: PublicRouteId) => void;
  onWorkspaceModeChange: (mode: WorkspaceMode) => void;
  onLayoutModeChange: (mode: LayoutMode) => void;
  onOpenBrokerFocus: (broker: BrokerName) => void;
  onSyncBroker: (broker: BrokerName) => void;
  onLogTrade: (broker?: BrokerName) => void;
  onOpenRiskRules: () => void;
  onOpenTaxReport: () => void;
  onOpenImportModal: () => void;
  onSignOut: () => void;
}

export function ProfileDashboardModal({
  isOpen,
  initialTab = "OVERVIEW",
  onClose,
  user,
  supabase,
  workspaceMode,
  layoutMode,
  brokers,
  entries,
  riskRules,
  isKillSwitchActive,
  billingPlans: _billingPlans,
  paymentOrders = [],
  isProActive = false,
  proUntil = null,
  daysRemaining = 0,
  checkoutNotice = null,
  onOpenUpgradeModal,
  onRefreshBilling,
  onOpenPublicRoute,
  onWorkspaceModeChange,
  onLayoutModeChange,
  onOpenBrokerFocus,
  onSyncBroker,
  onLogTrade,
  onOpenRiskRules,
  onOpenTaxReport,
  onOpenImportModal,
  onSignOut,
}: ProfileDashboardModalProps) {
  const { isDark, toggleTheme } = useTheme();
  const [activeTab, setActiveTab] = useState<ProfileDashboardTab>(initialTab);
  const [recordSearch, setRecordSearch] = useState("");
  const [recordBrokerFilter, setRecordBrokerFilter] = useState<string>("ALL");
  const [recordTypeFilter, setRecordTypeFilter] = useState<string>("TRADE");

  const metaFullName =
    typeof user?.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.trim()
      : "";
  const metaFirstName =
    typeof user?.user_metadata?.first_name === "string"
      ? user.user_metadata.first_name.trim()
      : "";
  const metaLastName =
    typeof user?.user_metadata?.last_name === "string"
      ? user.user_metadata.last_name.trim()
      : "";
  const defaultDisplayName =
    metaFullName ||
    [metaFirstName, metaLastName].filter(Boolean).join(" ").trim() ||
    user?.email?.split("@")[0] ||
    "Guest Trader";
  const avatarUrl =
    typeof user?.user_metadata?.avatar_url === "string"
      ? user.user_metadata.avatar_url
      : typeof user?.user_metadata?.picture === "string"
      ? user.user_metadata.picture
      : null;

  const currentPrimaryBroker =
    brokers.find((b) => b.is_primary)?.broker_name ??
    (typeof user?.user_metadata?.primary_broker === "string" &&
    BROKER_ORDER.includes(user.user_metadata.primary_broker as BrokerName)
      ? (user.user_metadata.primary_broker as BrokerName)
      : "Groww");

  const [displayNameDraft, setDisplayNameDraft] =
    useState<string>(defaultDisplayName);
  const [primaryPrefDraft, setPrimaryPrefDraft] =
    useState<BrokerName>(currentPrimaryBroker);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSaveMsg, setProfileSaveMsg] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setDisplayNameDraft(defaultDisplayName);
    setPrimaryPrefDraft(currentPrimaryBroker);
    setProfileSaveMsg(null);
  }, [isOpen, initialTab, defaultDisplayName, currentPrimaryBroker]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  const allEnriched = useMemo(
    () => enrichLedgerEntries(brokers, entries),
    [brokers, entries],
  );
  const allBrokerStats = useMemo(
    () => computeBrokerStats(brokers, entries),
    [brokers, entries],
  );
  const allKpi = useMemo(
    () => computeKpiSummary(brokers, entries, "ALL"),
    [brokers, entries],
  );
  const strategyPerf = useMemo(
    () => buildStrategyPerformance(allEnriched, "ALL"),
    [allEnriched],
  );
  const mistakeBreakdown = useMemo(
    () => buildMistakeCostBreakdown(allEnriched, "ALL"),
    [allEnriched],
  );

  const highlights = useMemo(() => {
    const dayTotals = new Map<string, number>();
    let totalWins = 0;
    let totalLosses = 0;
    let grossProfitSum = 0;
    let grossLossAbsSum = 0;

    for (const row of allEnriched) {
      if (row.entry_type !== "TRADE") continue;
      dayTotals.set(
        row.entry_date,
        (dayTotals.get(row.entry_date) ?? 0) + row.net_amount,
      );
      if (row.net_amount > 0) {
        totalWins += 1;
        grossProfitSum += row.net_amount;
      } else if (row.net_amount < 0) {
        totalLosses += 1;
        grossLossAbsSum += Math.abs(row.net_amount);
      }
    }

    let bestDay: { date: string; pnl: number } | null = null;
    for (const [date, pnl] of dayTotals.entries()) {
      if (!bestDay || pnl > bestDay.pnl) {
        bestDay = { date, pnl };
      }
    }

    const bestStrategy = strategyPerf[0] ?? null;
    const profitFactor =
      grossLossAbsSum > 0
        ? grossProfitSum / grossLossAbsSum
        : grossProfitSum > 0
        ? Infinity
        : 0;

    return {
      bestDay,
      bestStrategy,
      totalWins,
      totalLosses,
      profitFactor,
    };
  }, [allEnriched, strategyPerf]);

  const filteredRecords = useMemo(() => {
    const q = recordSearch.trim().toLowerCase();
    return [...allEnriched]
      .reverse()
      .filter((row) => {
        if (
          recordBrokerFilter !== "ALL" &&
          row.broker_name !== recordBrokerFilter
        ) {
          return false;
        }
        if (recordTypeFilter !== "ALL" && row.entry_type !== recordTypeFilter) {
          return false;
        }
        if (q) {
          const hay =
            `${row.broker_name} ${row.entry_type} ${row.segment ?? ""} ${row.strategy ?? ""} ${row.mistake_tag ?? ""} ${row.notes ?? ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [allEnriched, recordBrokerFilter, recordTypeFilter, recordSearch]);

  if (!isOpen) return null;

  const initials = defaultDisplayName
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] || "")
    .join("")
    .toUpperCase() || "TD";

  const authProviderRaw =
    typeof user?.app_metadata?.provider === "string"
      ? user.app_metadata.provider
      : "email";
  const authProviderLabel =
    authProviderRaw === "google"
      ? "Google OAuth"
      : user
      ? "Email & Password"
      : "Guest Demo";
  const memberSince = user?.created_at
    ? new Date(user.created_at).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "Demo Session";

  const handleSaveProfile = async () => {
    setProfileSaveMsg(null);
    const trimmed = displayNameDraft.trim();
    if (!trimmed) {
      setProfileSaveMsg({
        type: "err",
        text: "Display name cannot be empty.",
      });
      return;
    }

    if (!user || !supabase) {
      setProfileSaveMsg({
        type: "err",
        text: "Sign in to your real account to save cloud profile preferences.",
      });
      return;
    }

    setSavingProfile(true);
    try {
      const parts = trimmed.split(/\s+/);
      const { error } = await supabase.auth.updateUser({
        data: {
          full_name: trimmed,
          first_name: parts[0] || trimmed,
          last_name: parts.slice(1).join(" "),
          primary_broker: primaryPrefDraft,
        },
      });
      if (error) {
        setProfileSaveMsg({ type: "err", text: error.message });
      } else {
        setProfileSaveMsg({
          type: "ok",
          text: "Profile preferences updated in your Supabase account.",
        });
      }
    } catch (err) {
      setProfileSaveMsg({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to save profile.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 backdrop-blur-sm dark:bg-black/80 md:items-center md:p-4"
      onClick={onClose}
    >
      <div
        className="sheet-safe-pb flex max-h-[90dvh] w-full flex-col overflow-hidden overscroll-contain rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700/70 dark:bg-[#0b1120] md:max-h-[90vh] md:max-w-5xl md:rounded-2xl md:pb-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-slate-300 dark:bg-slate-600 md:hidden" />
        {/* Top Profile Identity Header */}
        <div className="border-b border-slate-200 bg-slate-50/80 px-5 py-4 dark:border-slate-700/60 dark:bg-[#0f172a]/95">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={defaultDisplayName}
                  className="h-12 w-12 rounded-xl border border-emerald-500/35 object-cover shadow-sm"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-50 font-num text-base font-bold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  {initials}
                </div>
              )}

              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white sm:text-lg">
                    {defaultDisplayName}
                  </h2>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      workspaceMode === "REAL" && user
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300"
                        : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        workspaceMode === "REAL" && user
                          ? "bg-emerald-500"
                          : "bg-amber-500"
                      }`}
                    />
                    {workspaceMode === "REAL" && user
                      ? "My Real Desk"
                      : "Demo Preview"}
                  </span>
                  <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-200">
                    {authProviderLabel}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {user?.email || "Guest Demo Mode"} · Member since {memberSince}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Profile Dashboard"
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* 4 Headline Trader Scorecard Tiles */}
          <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/60 dark:bg-[#080d16]/70">
              <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Total Desk Balance
              </span>
              <p className="font-num tabular-nums mt-1 text-base font-semibold text-slate-900 dark:text-white sm:text-lg">
                {formatINR(allKpi.currentTotalBalance)}
              </p>
              <span className="font-num tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                Cap {formatINR(allKpi.tradingCapital, { decimals: 0 })}
              </span>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/60 dark:bg-[#080d16]/70">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Net Won After Taxes
                </span>
                <span
                  className={`font-num tabular-nums rounded border px-1.5 py-0 text-[10px] font-semibold ${
                    allKpi.netTradingPnl >= 0
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300"
                      : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300"
                  }`}
                >
                  {formatPct(allKpi.roiPct)}
                </span>
              </div>
              <p
                className={`font-num tabular-nums mt-1 text-base font-semibold sm:text-lg ${
                  allKpi.netTradingPnl >= 0
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                }`}
              >
                {formatINR(allKpi.netTradingPnl, { showSign: true })}
              </p>
              <span className="font-num tabular-nums text-[11px] text-amber-700 dark:text-amber-300">
                Taxes &amp; Fees -{formatINR(allKpi.totalCharges)}
              </span>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/60 dark:bg-[#080d16]/70">
              <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Trades &amp; Day Win Rate
              </span>
              <p className="font-num tabular-nums mt-1 text-base font-semibold text-slate-900 dark:text-white sm:text-lg">
                {allKpi.tradeCount} trades · {allKpi.winRatePct.toFixed(1)}%
              </p>
              <span className="font-num tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                {allKpi.winDays}W / {allKpi.lossDays}L · PF{" "}
                {highlights.profitFactor === Infinity
                  ? "∞"
                  : highlights.profitFactor.toFixed(2)}
              </span>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700/60 dark:bg-[#080d16]/70">
              <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Top Strategy &amp; Best Day
              </span>
              <p className="mt-1 truncate text-sm font-semibold text-slate-900 dark:text-white">
                {highlights.bestStrategy
                  ? highlights.bestStrategy.strategy
                  : "No strategy logged"}
              </p>
              <span className="font-num tabular-nums text-[11px] text-emerald-600 dark:text-emerald-400">
                {highlights.bestDay
                  ? `Best: ${formatINR(highlights.bestDay.pnl, { showSign: true })} (${formatDateIN(highlights.bestDay.date)})`
                  : "Log trades to unlock stats"}
              </span>
            </div>
          </div>

          {/* Modal Inner Tab Bar */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700/80 dark:bg-slate-900">
              {(
                [
                  { id: "OVERVIEW", label: "Overview & Brokers", icon: Briefcase },
                  {
                    id: "RECORDS",
                    label: `Trading Records (${allKpi.tradeCount})`,
                    icon: ListOrdered,
                  },
                  {
                    id: "BILLING",
                    label: isProActive ? "Pro Pass · Active" : "Pro Pass",
                    icon: CreditCard,
                  },
                  { id: "SETTINGS", label: "Profile & Settings", icon: Settings },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-emerald-300"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLogTrade();
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
              >
                <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                <span>Log Trade</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTaxReport();
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 transition hover:bg-slate-100 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <Scale className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" />
                <span>CA Tax Report</span>
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {/* TAB 1: OVERVIEW & CONNECTED BROKERS */}
          {activeTab === "OVERVIEW" && (
            <div className="space-y-6">
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Connected Indian Broker Accounts
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Click Focus to inspect or Sync to import latest statement
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                  {allBrokerStats.map((s) => {
                    const bName = s.broker.broker_name;
                    const theme = BROKER_THEMES[bName];
                    const isProfit = s.netPnl >= 0;
                    const canUsePro = workspaceMode === "DEMO" || isProActive;
                    const syncLocked = !canUsePro;
                    const focusLocked = !canUsePro && !s.broker.is_primary;

                    return (
                      <div
                        key={s.broker.id}
                        className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700/60 dark:bg-[#0f172a]/90"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <BrokerBadge
                            broker={bName}
                            showPrimaryTag={s.broker.is_primary}
                          />
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                if (syncLocked && onOpenUpgradeModal) {
                                  onOpenUpgradeModal(
                                    "Unlock Broker Sync & Auto-Import",
                                  );
                                  return;
                                }
                                onSyncBroker(bName);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-800 transition hover:bg-slate-100 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700"
                            >
                              <Zap className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                              <span>Sync</span>
                              {syncLocked && <ProLockBadge compact />}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                if (focusLocked && onOpenUpgradeModal) {
                                  onOpenUpgradeModal("Unlock Multi-Broker Desk");
                                  return;
                                }
                                onOpenBrokerFocus(bName);
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
                            >
                              <span>Focus</span>
                              {focusLocked ? (
                                <ProLockBadge compact />
                              ) : (
                                <ArrowUpRight className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-200/80 pt-3 text-xs dark:border-slate-700/60">
                          <div>
                            <span className="block text-[10px] uppercase text-slate-500 dark:text-slate-400">
                              Balance
                            </span>
                            <span className="font-num tabular-nums font-semibold text-slate-900 dark:text-white">
                              {formatINR(s.currentBalance, { decimals: 0 })}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] uppercase text-slate-500 dark:text-slate-400">
                              Net P&amp;L
                            </span>
                            <span
                              className={`font-num tabular-nums font-semibold ${
                                isProfit
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {formatINR(s.netPnl, {
                                showSign: true,
                                decimals: 0,
                              })}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] uppercase text-slate-500 dark:text-slate-400">
                              Trades / Win
                            </span>
                            <span className="font-num tabular-nums font-medium text-slate-700 dark:text-slate-200">
                              {s.tradeCount} ({s.winRatePct.toFixed(0)}%)
                            </span>
                          </div>
                        </div>

                        <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                          <span>{theme.tagline}</span>
                          <span className="font-num tabular-nums">
                            In {formatINR(s.depositedCapital, { compact: true })}{" "}
                            · Margin{" "}
                            {formatINR(s.marginUtilized, { compact: true })}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Risk Rules, Discipline & Backup Summary */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700/60 dark:bg-[#0f172a]/90">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldAlert
                        className={`h-4 w-4 ${
                          isKillSwitchActive
                            ? "text-rose-500"
                            : "text-emerald-600 dark:text-emerald-400"
                        }`}
                      />
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                        Risk Guardrails &amp; Discipline
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenRiskRules();
                      }}
                      className="text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                    >
                      Configure →
                    </button>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700/60 dark:bg-[#080d16]/70">
                      <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                        Daily Loss Cap
                      </span>
                      <span className="font-num tabular-nums font-semibold text-slate-900 dark:text-white">
                        {formatINR(riskRules.maxDailyLoss, { decimals: 0 })}
                      </span>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700/60 dark:bg-[#080d16]/70">
                      <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                        Max Trades/Day
                      </span>
                      <span className="font-num tabular-nums font-semibold text-slate-900 dark:text-white">
                        {riskRules.maxTradesPerDay}
                      </span>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700/60 dark:bg-[#080d16]/70">
                      <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                        Kill-Switch
                      </span>
                      <span
                        className={`font-semibold ${
                          isKillSwitchActive
                            ? "text-rose-600 dark:text-rose-400"
                            : "text-emerald-600 dark:text-emerald-400"
                        }`}
                      >
                        {isKillSwitchActive
                          ? "Breached"
                          : riskRules.enabled
                          ? "Armed"
                          : "Off"}
                      </span>
                    </div>
                  </div>

                  {mistakeBreakdown.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {mistakeBreakdown.slice(0, 4).map((m) => (
                        <span
                          key={m.mistakeTag}
                          className={`font-num tabular-nums rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                            m.netPnl >= 0
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300"
                              : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300"
                          }`}
                        >
                          {m.mistakeTag}:{" "}
                          {formatINR(m.netPnl, {
                            showSign: true,
                            compact: true,
                          })}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700/60 dark:bg-[#0f172a]/90">
                  <div className="flex items-center gap-2">
                    <Award className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      Strategy &amp; Data Vault
                    </h4>
                  </div>

                  {strategyPerf.length > 0 ? (
                    <div className="mt-3 space-y-2">
                      {strategyPerf.slice(0, 3).map((st) => (
                        <div
                          key={st.strategy}
                          className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-700/60 dark:bg-[#080d16]/70"
                        >
                          <span className="font-medium text-slate-800 dark:text-slate-100">
                            {st.strategy}{" "}
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              ({st.trades}T · {st.winRatePct.toFixed(0)}%)
                            </span>
                          </span>
                          <span
                            className={`font-num tabular-nums font-semibold ${
                              st.netWonAfterTax >= 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400"
                            }`}
                          >
                            {formatINR(st.netWonAfterTax, { showSign: true })}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                      Log trades with strategy tags to track strategy-wise ROI after taxes.
                    </p>
                  )}

                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenImportModal();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 transition hover:bg-slate-100 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Import / Export JSON Backup</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("RECORDS")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 transition hover:bg-slate-100 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700"
                    >
                      <FileText className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Browse All Trading Records →</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: TRADING RECORDS */}
          {activeTab === "RECORDS" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <div className="relative sm:col-span-2">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={recordSearch}
                    onChange={(e) => setRecordSearch(e.target.value)}
                    placeholder="Search symbol, strategy, mistake tag, note..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-600/70 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <select
                  value={recordBrokerFilter}
                  onChange={(e) => setRecordBrokerFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-600/70 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="ALL">All Brokers</option>
                  {BROKER_ORDER.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
                <select
                  value={recordTypeFilter}
                  onChange={(e) => setRecordTypeFilter(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-600/70 dark:bg-slate-900 dark:text-slate-100"
                >
                  <option value="TRADE">Executed Trades Only</option>
                  <option value="ALL">All Ledger Entries</option>
                  <option value="DEPOSIT">Deposits</option>
                  <option value="WITHDRAWAL">Withdrawals</option>
                </select>
              </div>

              {filteredRecords.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 px-6 py-12 text-center dark:border-slate-700">
                  <Activity className="mx-auto h-7 w-7 text-slate-400" />
                  <p className="mt-2 text-sm font-semibold text-slate-800 dark:text-white">
                    No trading records found
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Sync a broker statement or log your first trade to see your trading records here.
                  </p>
                  <div className="mt-4 flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSyncBroker("Groww");
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:border-slate-600/70 dark:bg-slate-800 dark:text-slate-100"
                    >
                      <Zap className="h-3.5 w-3.5 text-emerald-500" />
                      <span>Sync Brokers</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onLogTrade();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-slate-950"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Log Trade</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="max-h-[380px] overflow-auto rounded-xl border border-slate-200 dark:border-slate-700/60">
                  <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#0f172a]">
                      <tr className="border-b border-slate-200 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-700/60 dark:text-slate-400">
                        <th className="px-3 py-2.5">Date</th>
                        <th className="px-3 py-2.5">Broker</th>
                        <th className="px-3 py-2.5">Segment / Strategy</th>
                        <th className="px-3 py-2.5">Note</th>
                        <th className="px-3 py-2.5 text-right">Margin</th>
                        <th className="px-3 py-2.5 text-right">Charges</th>
                        <th className="px-3 py-2.5 text-right">Net Impact</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {filteredRecords.slice(0, 100).map((row) => {
                        const netVal =
                          row.entry_type === "WITHDRAWAL"
                            ? -Math.abs(row.net_amount)
                            : row.entry_type === "DEPOSIT"
                            ? Math.abs(row.net_amount)
                            : row.net_amount;
                        const isPos = netVal >= 0;

                        return (
                          <tr
                            key={row.id}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                          >
                            <td className="font-num tabular-nums whitespace-nowrap px-3 py-2 text-slate-700 dark:text-slate-200">
                              {formatDateIN(row.entry_date)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2">
                              <BrokerBadge broker={row.broker_name} />
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex flex-wrap items-center gap-1">
                                {row.segment && (
                                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                    {row.segment}
                                  </span>
                                )}
                                {row.strategy && (
                                  <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-800 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100">
                                    {row.strategy}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="max-w-[220px] truncate px-3 py-2 text-slate-700 dark:text-slate-300">
                              {row.notes || row.entry_type}
                            </td>
                            <td className="font-num tabular-nums whitespace-nowrap px-3 py-2 text-right text-slate-600 dark:text-slate-300">
                              {row.margin_used > 0
                                ? formatINR(row.margin_used, { decimals: 0 })
                                : "—"}
                            </td>
                            <td className="font-num tabular-nums whitespace-nowrap px-3 py-2 text-right text-amber-700 dark:text-amber-300">
                              {row.charges > 0
                                ? `-${formatINR(row.charges)}`
                                : "₹0.00"}
                            </td>
                            <td
                              className={`font-num tabular-nums whitespace-nowrap px-3 py-2 text-right font-semibold ${
                                row.entry_type === "HOLIDAY"
                                  ? "text-amber-500"
                                  : isPos
                                  ? "text-emerald-600 dark:text-emerald-400"
                                  : "text-rose-600 dark:text-rose-400"
                              }`}
                            >
                              {row.entry_type === "HOLIDAY"
                                ? "Holiday"
                                : formatINR(netVal, { showSign: true })}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              {filteredRecords.length > 100 && (
                <p className="text-right text-[11px] text-slate-500 dark:text-slate-400">
                  Showing latest 100 of {filteredRecords.length} matching records. Use the Running Balance Ledger for full history.
                </p>
              )}
            </div>
          )}

          {/* TAB: PRO PASS & BILLING */}
          {activeTab === "BILLING" && (
            <div className="space-y-5">
              <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-700/60 dark:bg-[#0f172a]/90 sm:flex-row sm:items-center">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-[#00B386]" />
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {isProActive && proUntil
                        ? `ArthaDesk Pro Active until ${formatDateIN(proUntil.slice(0, 10))}`
                        : "Free Tier Active"}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-num text-[10px] font-semibold uppercase tracking-wider ${
                        isProActive
                          ? "bg-emerald-500/15 text-[#00B386]"
                          : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {isProActive ? `${daysRemaining}d left` : "No Active Pass"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    One-time INR prepaid passes via Razorpay. Zero auto-debit mandates. Journaling &amp; analytics tools only (non-advisory).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {onOpenUpgradeModal && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenUpgradeModal("Upgrade to ArthaDesk Pro");
                      }}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#00B386] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#009e77]"
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      <span>{isProActive ? "Extend Pro Pass" : "Upgrade to Pro Pass"}</span>
                    </button>
                  )}
                  {onRefreshBilling && user && (
                    <button
                      type="button"
                      onClick={onRefreshBilling}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-[#00B386]/50 dark:border-slate-600/70 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Refresh</span>
                    </button>
                  )}
                </div>
              </div>

              {checkoutNotice && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                    checkoutNotice.type === "ok"
                      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : checkoutNotice.type === "pending"
                      ? "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                      : "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                  }`}
                >
                  {checkoutNotice.text}
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#0f172a]">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Free vs Pro Plan Breakdown
                </h4>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700/50 dark:bg-slate-900/50">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      Free Tier (₹0 forever)
                    </p>
                    <ul className="mt-2 space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                      <li>• 1 Primary broker (Groww) + manual + Log Trade</li>
                      <li>• Latest 30 days / 50 entries (older history preserved)</li>
                      <li>• Basic Equity Curve, Monthly P&amp;L &amp; Calendar</li>
                      <li>• Indian F&amp;O statutory fee &amp; lot calculator</li>
                    </ul>
                  </div>
                  <div className="rounded-lg border border-[#00B386]/35 bg-emerald-50/40 p-3 dark:bg-[#00B386]/5">
                    <p className="text-xs font-semibold text-[#00B386]">
                      Pro Pass (₹149 / 30d · ₹999 / 1y)
                    </p>
                    <ul className="mt-2 space-y-1 text-[11px] text-slate-700 dark:text-slate-200">
                      <li>• Groww, Upstox, Angel One &amp; Zerodha Broker Sync (CSV/OCR/10s)</li>
                      <li>• Full ArthaChat AI Coach, Strategy Vault &amp; Bulk Import</li>
                      <li>• Multi-broker workspaces, Voice-to-Log &amp; custom Fee Profiles</li>
                      <li>• Full history + Deep Strategy/Mistake/Expiry Analytics</li>
                      <li>• Polygon Merkle Proofs &amp; CA ITR-3 CSV/PDF export</li>
                    </ul>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700/60 dark:bg-[#0f172a]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Past Payment Orders
                  </h4>
                  {onOpenPublicRoute && (
                    <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenPublicRoute("pricing");
                        }}
                        className="hover:text-[#00B386]"
                      >
                        Full Plan Details
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenPublicRoute("refund-policy");
                        }}
                        className="hover:text-[#00B386]"
                      >
                        Refund Policy
                      </button>
                    </div>
                  )}
                </div>

                {!user ? (
                  <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                    Sign in to view your Razorpay payment orders and active pass validity. Demo Preview stays completely unlocked for exploration.
                  </p>
                ) : paymentOrders.length === 0 ? (
                  <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                    No prepaid orders yet.
                  </p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500 dark:border-slate-700/60 dark:text-slate-400">
                          <th className="py-2 pr-3">Date</th>
                          <th className="py-2 pr-3">Plan</th>
                          <th className="py-2 pr-3">Order ID</th>
                          <th className="py-2 pr-3 text-right">Amount</th>
                          <th className="py-2 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {paymentOrders.map((ord) => (
                          <tr key={ord.id}>
                            <td className="font-num py-2 pr-3 text-slate-700 dark:text-slate-300">
                              {formatDateIN(ord.created_at.slice(0, 10))}
                            </td>
                            <td className="py-2 pr-3 font-medium text-slate-900 dark:text-slate-200">
                              {ord.plan_code}
                            </td>
                            <td className="font-num py-2 pr-3 text-[11px] text-slate-500 dark:text-slate-400">
                              {ord.gateway_order_id}
                            </td>
                            <td className="font-num py-2 pr-3 text-right text-slate-800 dark:text-slate-200">
                              ₹{(ord.amount_paise / 100).toFixed(0)}
                            </td>
                            <td className="py-2 text-right">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                  ord.status === "paid"
                                    ? "bg-emerald-500/15 text-[#00B386]"
                                    : ord.status === "failed" ||
                                      ord.status === "refunded"
                                    ? "bg-rose-500/15 text-rose-600 dark:text-rose-300"
                                    : "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                                }`}
                              >
                                {ord.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: PROFILE & PREFERENCES */}
          {activeTab === "SETTINGS" && (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700/60 dark:bg-[#0f172a]/90">
                <div className="flex items-center gap-2">
                  <UserIcon className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    Trader Profile Info
                  </h4>
                </div>

                <div className="mt-4 space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Display Name
                    </label>
                    <input
                      type="text"
                      value={displayNameDraft}
                      onChange={(e) => setDisplayNameDraft(e.target.value)}
                      placeholder="Your name"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-600/70 dark:bg-[#080d16] dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Preferred Primary Broker
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {BROKER_ORDER.map((b) => {
                        const active = primaryPrefDraft === b;
                        const theme = BROKER_THEMES[b];
                        return (
                          <button
                            key={b}
                            type="button"
                            onClick={() => setPrimaryPrefDraft(b)}
                            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition ${
                              active
                                ? "border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-400 dark:bg-emerald-500/15 dark:text-emerald-200"
                                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#080d16] dark:text-slate-300"
                            }`}
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${theme.dotBg}`}
                            />
                            <span>{b}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {profileSaveMsg && (
                    <div
                      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                        profileSaveMsg.type === "ok"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300"
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span>{profileSaveMsg.text}</span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleSaveProfile}
                    disabled={savingProfile || !user}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>
                      {savingProfile
                        ? "Saving..."
                        : user
                        ? "Save Profile Changes"
                        : "Sign In Required to Save"}
                    </span>
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700/60 dark:bg-[#0f172a]/90">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                      Workspace &amp; Interface Preferences
                    </h4>
                  </div>

                  <div className="mt-4 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-600 dark:text-slate-300">
                        Default Layout Mode
                      </span>
                      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-[#080d16]">
                        <button
                          type="button"
                          onClick={() => onLayoutModeChange("single")}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                            layoutMode === "single"
                              ? "bg-emerald-600 text-white dark:bg-emerald-500/20 dark:text-emerald-300"
                              : "text-slate-600 dark:text-slate-400"
                          }`}
                        >
                          Single Board
                        </button>
                        <button
                          type="button"
                          onClick={() => onLayoutModeChange("tabs")}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                            layoutMode === "tabs"
                              ? "bg-emerald-600 text-white dark:bg-emerald-500/20 dark:text-emerald-300"
                              : "text-slate-600 dark:text-slate-400"
                          }`}
                        >
                          Multi-Tab
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-600 dark:text-slate-300">
                        Color Theme
                      </span>
                      <button
                        type="button"
                        onClick={toggleTheme}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-slate-800 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100"
                      >
                        {isDark ? "Dark Mode (Active)" : "Light Mode (Active)"}
                      </button>
                    </div>

                    <div className="flex items-center justify-between">
                      <span className="text-slate-600 dark:text-slate-300">
                        Active Desk Data
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onWorkspaceModeChange(
                            workspaceMode === "REAL" ? "DEMO" : "REAL",
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-slate-800 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100"
                      >
                        <TrendingUp className="h-3 w-3 text-emerald-500" />
                        <span>
                          Switch to{" "}
                          {workspaceMode === "REAL"
                            ? "Demo Preview"
                            : "My Real Desk"}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>

                {user && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700/60 dark:bg-[#0f172a]/90">
                    <div className="flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-white">
                          Session Controls
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          UID: {user.id.slice(0, 8)}...{user.id.slice(-6)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onSignOut();
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
