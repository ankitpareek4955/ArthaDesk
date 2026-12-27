import { useEffect, useRef, useState } from "react";
import {
  ArrowDownUp,
  BarChart3,
  Briefcase,
  Calculator,
  Calendar,
  Check,
  ChevronDown,
  CreditCard,
  Download,
  FileSpreadsheet,
  Home,
  LayoutGrid,
  ListOrdered,
  Lock,
  LogIn,
  LogOut,
  Moon,
  MoreHorizontal,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
  User as UserIcon,
  X,
  Zap,
} from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { useTheme } from "../context/ThemeContext";
import type { WorkspaceMode } from "../hooks/useTradeLedger";
import {
  BROKER_ORDER,
  type BrokerFilter,
  type BrokerName,
  type BrokerStats,
} from "../types/trading";
import { BROKER_THEMES, formatINR } from "../utils/formatters";
import type { ProfileDashboardTab } from "./ProfileDashboardModal";
import { ProLockBadge } from "./ProLockBadge";

export type LayoutMode = "single" | "tabs";

export type WorkspaceView =
  | "OVERVIEW"
  | "BROKER"
  | "CALENDAR"
  | "ANALYTICS"
  | "LEDGER";

const SINGLE_BOARD_ANCHORS: { id: string; label: string }[] = [
  { id: "section-overview", label: "Overview" },
  { id: "section-brokers", label: "Brokers" },
  { id: "section-charts", label: "Charts" },
  { id: "section-calendar", label: "Calendar" },
  { id: "section-analytics", label: "Analytics" },
  { id: "section-ml-proof", label: "ML & Proof" },
  { id: "section-ledger", label: "Ledger" },
];

interface HeaderBarProps {
  layoutMode: LayoutMode;
  onLayoutModeChange: (mode: LayoutMode) => void;
  activeView: WorkspaceView;
  onViewChange: (view: WorkspaceView) => void;
  activeFilter: BrokerFilter;
  onFilterChange: (filter: BrokerFilter) => void;
  selectedBrokerSubset: BrokerName[];
  onToggleSubsetBroker: (broker: BrokerName) => void;
  onResetSubsetAll: () => void;
  selectedBroker: BrokerName;
  brokerStats: BrokerStats[];
  onSelectBrokerWorkspace: (broker: BrokerName) => void;
  user: User | null;
  isDemoMode: boolean;
  workspaceMode: WorkspaceMode;
  onWorkspaceModeChange: (mode: WorkspaceMode) => void;
  onOpenSyncGroww: () => void;
  onOpenQuickTrade: () => void;
  onOpenCapitalModal: () => void;
  onOpenImportModal: () => void;
  onOpenAuthScreen: () => void;
  onBackToLanding?: () => void;
  onSignOut: () => void;
  onOpenLotCalc: () => void;
  onOpenRiskRules: () => void;
  onOpenTaxReport?: () => void;
  onOpenFeeProfiles?: () => void;
  onOpenCommandPalette: () => void;
  onOpenProfileDashboard?: (tab: ProfileDashboardTab) => void;
  isProActive?: boolean;
  onOpenBilling?: (
    triggerFeature?: string,
    triggerDescription?: string,
  ) => void;
  profileSummary?: {
    netPnl: number;
    tradeCount: number;
    balance: number;
  };
  tickerStats?: {
    netTradingPnl: number;
    winRatePct: number;
  };
  isKillSwitchActive: boolean;
}

export function HeaderBar({
  layoutMode,
  onLayoutModeChange,
  activeView,
  onViewChange,
  activeFilter,
  onFilterChange,
  selectedBrokerSubset,
  onToggleSubsetBroker,
  onResetSubsetAll,
  selectedBroker,
  brokerStats,
  onSelectBrokerWorkspace,
  user,
  isDemoMode,
  workspaceMode,
  onWorkspaceModeChange,
  onOpenSyncGroww,
  onOpenQuickTrade,
  onOpenCapitalModal,
  onOpenImportModal,
  onOpenAuthScreen,
  onBackToLanding,
  onSignOut,
  onOpenLotCalc,
  onOpenRiskRules,
  onOpenTaxReport,
  onOpenFeeProfiles,
  onOpenCommandPalette,
  onOpenProfileDashboard,
  isProActive = false,
  onOpenBilling,
  profileSummary,
  tickerStats,
  isKillSwitchActive,
}: HeaderBarProps) {
  const { isDark, toggleTheme } = useTheme();
  const [accountOpen, setAccountOpen] = useState(false);
  const [brokerMenuOpen, setBrokerMenuOpen] = useState(false);
  const [subsetMenuOpen, setSubsetMenuOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [activeAnchor, setActiveAnchor] = useState<string>("section-overview");

  const accountRef = useRef<HTMLDivElement | null>(null);
  const brokerMenuRef = useRef<HTMLDivElement | null>(null);
  const subsetMenuRef = useRef<HTMLDivElement | null>(null);
  const tickerScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!accountOpen && !brokerMenuOpen && !subsetMenuOpen && !mobileSheetOpen) {
      return;
    }
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (accountRef.current && !accountRef.current.contains(target)) {
        setAccountOpen(false);
      }
      if (brokerMenuRef.current && !brokerMenuRef.current.contains(target)) {
        setBrokerMenuOpen(false);
      }
      if (subsetMenuRef.current && !subsetMenuRef.current.contains(target)) {
        setSubsetMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAccountOpen(false);
        setBrokerMenuOpen(false);
        setSubsetMenuOpen(false);
        setMobileSheetOpen(false);
      }
    };
    const handleAndroidBack = (e: Event) => {
      if (mobileSheetOpen || accountOpen || brokerMenuOpen || subsetMenuOpen) {
        e.preventDefault();
        setMobileSheetOpen(false);
        setAccountOpen(false);
        setBrokerMenuOpen(false);
        setSubsetMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("arthadesk:android-back", handleAndroidBack);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("arthadesk:android-back", handleAndroidBack);
    };
  }, [accountOpen, brokerMenuOpen, subsetMenuOpen, mobileSheetOpen]);

  useEffect(() => {
    const activeItem = tickerScrollRef.current?.querySelector<HTMLElement>(
      '[data-active="true"]',
    );
    activeItem?.scrollIntoView({
      inline: "center",
      behavior: "smooth",
      block: "nearest",
    });
  }, [activeFilter]);

  const handleAnchorJump = (id: string) => {
    setActiveAnchor(id);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const fullName =
    typeof user?.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.trim()
      : "";
  const firstName =
    typeof user?.user_metadata?.first_name === "string"
      ? user.user_metadata.first_name.trim()
      : "";
  const lastName =
    typeof user?.user_metadata?.last_name === "string"
      ? user.user_metadata.last_name.trim()
      : "";
  const userInitial =
    firstName && lastName
      ? `${firstName[0]}${lastName[0]}`.toUpperCase()
      : fullName
      ? fullName
          .split(/\s+/)
          .slice(0, 2)
          .map((p) => p[0] || "")
          .join("")
          .toUpperCase()
      : user?.email
      ? user.email.slice(0, 2).toUpperCase()
      : "AD";
  const displayName = fullName || user?.email?.split("@")[0] || "Guest Trader";
  const userTooltip = fullName
    ? `${fullName} (${user?.email ?? ""})`
    : user?.email ?? "Guest Demo Session";

  const activeBrokerTheme = BROKER_THEMES[selectedBroker];
  const isCustomSubset = selectedBrokerSubset.length < BROKER_ORDER.length;

  const mobileNavTab =
    layoutMode === "single"
      ? activeAnchor === "section-brokers"
        ? "brokers"
        : activeAnchor === "section-charts" || activeAnchor === "section-calendar"
        ? "charts"
        : activeAnchor === "section-analytics" || activeAnchor === "section-ml-proof"
        ? "analytics"
        : "home"
      : activeView === "BROKER"
      ? "brokers"
      : activeView === "CALENDAR"
      ? "charts"
      : activeView === "ANALYTICS"
      ? "analytics"
      : "home";

  return (
    <>
      <header className="safe-top-pad sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-md transition-colors duration-200 dark:border-white/[0.08] dark:bg-[#151B23]/95">
        <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 lg:px-8">
          {/* Row 1: Primary Bar (Airy Brand + Switcher + Ctrl+K Search + Sync/Theme/Profile) */}
          <div className="flex h-14 items-center justify-between gap-3 md:h-16">
            {/* Left: AD Logo + Wordmark + Desktop Clean Text Switchers */}
            <div className="flex min-w-0 items-center gap-5">
              <button
                type="button"
                onClick={onBackToLanding}
                className="flex shrink-0 items-center gap-2.5 text-left transition active:scale-[0.98]"
                title="Return to ArthaDesk Landing"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#00B386]/30 bg-[#00B386]/10">
                  <svg
                    viewBox="0 0 24 24"
                    className="h-4 w-4"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M4 16L9.5 10.5L13 14L20 7"
                      stroke="#00B386"
                      strokeWidth="2.3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M15.5 7H20V11.5"
                      stroke="#00B386"
                      strokeWidth="2.3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <span className="font-display whitespace-nowrap text-sm font-bold tracking-tight text-[#111827] dark:text-slate-100 md:text-base">
                  Artha<span className="font-normal text-[#6B7280] dark:text-[#8B949E]">Desk</span>
                </span>
              </button>

              {/* Desktop Text-Only Workspace & Layout Links (>= 768px) */}
              <div className="hidden items-center gap-4 text-[13px] md:flex">
                <button
                  type="button"
                  onClick={() => onWorkspaceModeChange("REAL")}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap transition ${
                    workspaceMode === "REAL" && user
                      ? "font-semibold text-[#111827] dark:text-white"
                      : "font-medium text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-slate-200"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      workspaceMode === "REAL" && user
                        ? "bg-[#00B386]"
                        : "bg-transparent"
                    }`}
                  />
                  <span>Real Desk</span>
                </button>

                <button
                  type="button"
                  onClick={() => onWorkspaceModeChange("DEMO")}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap transition ${
                    workspaceMode === "DEMO" || !user
                      ? "font-semibold text-[#111827] dark:text-white"
                      : "font-medium text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-slate-200"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      workspaceMode === "DEMO" || !user
                        ? "bg-amber-500"
                        : "bg-transparent"
                    }`}
                  />
                  <span>Demo</span>
                </button>

                <span className="h-3.5 w-px bg-[#E5E7EB] dark:bg-white/[0.1]" />

                <button
                  type="button"
                  onClick={() =>
                    onLayoutModeChange(layoutMode === "single" ? "tabs" : "single")
                  }
                  className="inline-flex items-center gap-1.5 whitespace-nowrap font-medium text-[#6B7280] transition hover:text-[#00B386] dark:text-[#8B949E] dark:hover:text-[#00B386]"
                  title="Toggle Single Board / Multi-Tab layout"
                >
                  <span>
                    {layoutMode === "single" ? "Single Board" : "Multi-Tab"}
                  </span>
                  <ChevronDown className="h-3 w-3 opacity-70" />
                </button>
              </div>
            </div>

            {/* Mobile Header Right (< 768px): Search Icon + + Log + Circular PN Avatar/Menu */}
            <div className="flex shrink-0 items-center gap-2 md:hidden">
              <button
                type="button"
                onClick={onOpenCommandPalette}
                aria-label="Search trades and brokers"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E5E7EB] bg-[#F7F9FB] text-[#6B7280] transition active:scale-[0.98] dark:border-white/[0.08] dark:bg-[#0D1117] dark:text-[#8B949E]"
              >
                <Search className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onOpenQuickTrade}
                className="inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#00B386] px-3.5 text-xs font-semibold text-white transition hover:bg-[#009e77] active:scale-[0.98]"
              >
                <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
                <span>Log</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setAccountOpen(false);
                  setBrokerMenuOpen(false);
                  setSubsetMenuOpen(false);
                  setMobileSheetOpen(true);
                }}
                aria-label="Open account and desk controls"
                aria-expanded={mobileSheetOpen}
                className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border font-num text-xs font-semibold transition active:scale-[0.98] ${
                  isDemoMode
                    ? "border-amber-300/70 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300"
                    : "border-[#E5E7EB] bg-[#F7F9FB] text-[#111827] dark:border-white/[0.1] dark:bg-[#0D1117] dark:text-slate-100"
                }`}
              >
                {userInitial}
                {isKillSwitchActive && (
                  <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#EB5B3C] dark:border-[#151B23]" />
                )}
              </button>
            </div>

            {/* Desktop Search & Far-Right Icon Controls (>= 768px) */}
            <div className="hidden shrink-0 items-center gap-2.5 md:flex">
              <button
                type="button"
                onClick={onOpenCommandPalette}
                className="flex h-10 w-60 items-center justify-between gap-2 rounded-full border border-[#E5E7EB] bg-[#F7F9FB] px-3.5 text-xs text-[#6B7280] transition hover:border-slate-300 hover:bg-white dark:border-white/[0.08] dark:bg-[#0D1117] dark:text-[#8B949E] dark:hover:border-white/[0.16] lg:w-72 xl:w-80"
              >
                <span className="flex min-w-0 items-center gap-2 truncate">
                  <Search className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Search trades, brokers...</span>
                </span>
                <kbd className="shrink-0 rounded border border-[#E5E7EB] bg-white px-1.5 py-0.5 font-num text-[10px] font-medium text-[#6B7280] dark:border-white/[0.1] dark:bg-[#151B23] dark:text-[#8B949E]">
                  Ctrl+K
                </kbd>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (!isProActive && onOpenBilling) {
                    onOpenBilling("Unlock Broker Sync & Auto-Import");
                    return;
                  }
                  onOpenSyncGroww();
                }}
                aria-label={
                  isProActive
                    ? "Sync Brokers"
                    : "Unlock Broker Sync (PRO)"
                }
                title={
                  isProActive
                    ? "Sync Brokers (CSV/Excel, OCR Screenshot, or Snapshot)"
                    : "Broker Sync (Groww, Zerodha, Upstox, Angel One) requires ArthaDesk Pro"
                }
                className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E5E7EB] bg-white text-[#111827] transition hover:border-[#00B386]/50 hover:text-[#00B386] active:scale-[0.98] dark:border-white/[0.08] dark:bg-[#0D1117] dark:text-slate-200 dark:hover:border-[#00B386]/50 dark:hover:text-[#00B386]"
              >
                <Zap className="h-4 w-4 text-[#00B386]" />
                {!isProActive && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-white bg-amber-500 text-white dark:border-[#151B23]">
                    <Lock className="h-2.5 w-2.5" />
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
                title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E5E7EB] bg-white text-[#6B7280] transition hover:text-[#111827] active:scale-[0.98] dark:border-white/[0.08] dark:bg-[#0D1117] dark:text-[#8B949E] dark:hover:text-white"
              >
                {isDark ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4 text-slate-700" />
                )}
              </button>

              {/* Circular Profile Avatar Menu (Tools, Account, Export, Sign Out) */}
              <div ref={accountRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setAccountOpen((prev) => !prev);
                    setBrokerMenuOpen(false);
                    setSubsetMenuOpen(false);
                  }}
                  aria-expanded={accountOpen}
                  aria-haspopup="menu"
                  title={userTooltip}
                  className={`relative flex h-9 w-9 items-center justify-center rounded-full border font-num text-xs font-semibold transition active:scale-[0.98] ${
                    isDemoMode
                      ? "border-amber-300/70 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300"
                      : "border-[#E5E7EB] bg-[#F7F9FB] text-[#111827] hover:border-[#00B386]/50 dark:border-white/[0.1] dark:bg-[#0D1117] dark:text-slate-100"
                  }`}
                >
                  {userInitial}
                  {isKillSwitchActive && (
                    <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#EB5B3C] dark:border-[#151B23]" />
                  )}
                </button>

                {accountOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-[calc(100%+10px)] z-50 w-72 rounded-2xl border border-[#E5E7EB] bg-white p-2 shadow-xl dark:border-white/[0.1] dark:bg-[#151B23]"
                  >
                    <div className="border-b border-[#E5E7EB] px-3 py-2.5 dark:border-white/[0.08]">
                      <p className="truncate text-xs font-semibold text-[#111827] dark:text-white">
                        {displayName}
                      </p>
                      <p className="truncate text-[11px] text-[#6B7280] dark:text-[#8B949E]">
                        {user?.email || "Demo Preview Session"}
                      </p>
                      {profileSummary && (
                        <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] px-2.5 py-1.5 dark:border-white/[0.08] dark:bg-[#0D1117]">
                          <div>
                            <span className="block text-[9px] uppercase text-[#6B7280] dark:text-[#8B949E]">
                              Net P&amp;L
                            </span>
                            <span
                              className={`font-num tabular-nums text-[11px] font-semibold ${
                                profileSummary.netPnl >= 0
                                  ? "text-[#00B386]"
                                  : "text-[#EB5B3C] dark:text-[#F26D5B]"
                              }`}
                            >
                              {formatINR(profileSummary.netPnl, {
                                showSign: true,
                                compact: true,
                              })}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[9px] uppercase text-[#6B7280] dark:text-[#8B949E]">
                              Records
                            </span>
                            <span className="font-num tabular-nums text-[11px] font-semibold text-[#111827] dark:text-white">
                              {profileSummary.tradeCount} trades
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Desk Tools inside Profile Menu */}
                    <div className="my-1 space-y-0.5 border-b border-[#E5E7EB] pb-1.5 dark:border-white/[0.08]">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountOpen(false);
                          if (!isProActive && onOpenBilling) {
                            onOpenBilling("Unlock Broker Sync & Auto-Import");
                            return;
                          }
                          onOpenSyncGroww();
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#111827] transition hover:bg-[#F7F9FB] dark:text-slate-200 dark:hover:bg-white/[0.05]"
                      >
                        <span className="flex items-center gap-2.5">
                          <Zap className="h-3.5 w-3.5 text-[#00B386]" />
                          <span>Sync Brokers (CSV / OCR / Snapshot)</span>
                        </span>
                        {!isProActive && <ProLockBadge compact />}
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountOpen(false);
                          onOpenCapitalModal();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#111827] transition hover:bg-[#F7F9FB] dark:text-slate-200 dark:hover:bg-white/[0.05]"
                      >
                        <ArrowDownUp className="h-3.5 w-3.5 text-indigo-500" />
                        <span>Deposit / Withdrawal</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountOpen(false);
                          onOpenLotCalc();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#111827] transition hover:bg-[#F7F9FB] dark:text-slate-200 dark:hover:bg-white/[0.05]"
                      >
                        <Calculator className="h-3.5 w-3.5 text-[#00B386]" />
                        <span>Lot &amp; Risk Calculator</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountOpen(false);
                          onOpenRiskRules();
                        }}
                        className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#111827] transition hover:bg-[#F7F9FB] dark:text-slate-200 dark:hover:bg-white/[0.05]"
                      >
                        <span className="flex items-center gap-2.5">
                          <ShieldAlert className="h-3.5 w-3.5 text-[#EB5B3C]" />
                          <span>Risk Rules &amp; Kill-Switch</span>
                        </span>
                        {isKillSwitchActive && (
                          <span className="rounded bg-[#EB5B3C]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#EB5B3C]">
                            Breached
                          </span>
                        )}
                      </button>

                      {onOpenTaxReport && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAccountOpen(false);
                            if (!isProActive && onOpenBilling) {
                              onOpenBilling("Unlock CA Tax Report");
                            } else {
                              onOpenTaxReport();
                            }
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#111827] transition hover:bg-[#F7F9FB] dark:text-slate-200 dark:hover:bg-white/[0.05]"
                        >
                          <span className="flex items-center gap-2.5">
                            <FileSpreadsheet className="h-3.5 w-3.5 text-[#6B7280] dark:text-[#8B949E]" />
                            <span>Export CA Tax Report (ITR-3)</span>
                          </span>
                          {!isProActive && <ProLockBadge compact />}
                        </button>
                      )}

                      {onOpenFeeProfiles && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAccountOpen(false);
                            if (!isProActive && onOpenBilling) {
                              onOpenBilling("Unlock Broker Fee Profiles");
                            } else {
                              onOpenFeeProfiles();
                            }
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#111827] transition hover:bg-[#F7F9FB] dark:text-slate-200 dark:hover:bg-white/[0.05]"
                        >
                          <span className="flex items-center gap-2.5">
                            <SlidersHorizontal className="h-3.5 w-3.5 text-[#00B386]" />
                            <span>Broker Fee Profiles</span>
                          </span>
                          {!isProActive && <ProLockBadge compact />}
                        </button>
                      )}

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountOpen(false);
                          onOpenImportModal();
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#111827] transition hover:bg-[#F7F9FB] dark:text-slate-200 dark:hover:bg-white/[0.05]"
                      >
                        <Download className="h-3.5 w-3.5 text-[#6B7280] dark:text-[#8B949E]" />
                        <span>Import / Backup JSON</span>
                      </button>
                    </div>

                    {onOpenProfileDashboard && (
                      <div className="my-1 space-y-0.5 border-b border-[#E5E7EB] pb-1.5 dark:border-white/[0.08]">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAccountOpen(false);
                            onOpenProfileDashboard("OVERVIEW");
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#111827] transition hover:bg-[#F7F9FB] dark:text-slate-200 dark:hover:bg-white/[0.05]"
                        >
                          <UserIcon className="h-3.5 w-3.5 text-[#00B386]" />
                          <span>Trader Profile &amp; Brokers</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAccountOpen(false);
                            onOpenProfileDashboard("RECORDS");
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#111827] transition hover:bg-[#F7F9FB] dark:text-slate-200 dark:hover:bg-white/[0.05]"
                        >
                          <ListOrdered className="h-3.5 w-3.5 text-indigo-500" />
                          <span>My Trading Records</span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAccountOpen(false);
                            if (!isProActive && onOpenBilling) {
                              onOpenBilling("Upgrade to ArthaDesk Pro");
                            } else {
                              onOpenProfileDashboard("BILLING");
                            }
                          }}
                          className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs font-medium text-[#111827] transition hover:bg-[#F7F9FB] dark:text-slate-200 dark:hover:bg-white/[0.05]"
                        >
                          <span className="flex items-center gap-2.5">
                            <CreditCard className="h-3.5 w-3.5 text-[#00B386]" />
                            <span>Pro Pass &amp; Billing</span>
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              isProActive
                                ? "bg-emerald-500/15 text-[#00B386]"
                                : "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                            }`}
                          >
                            {isProActive ? "PRO" : "₹149"}
                          </span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setAccountOpen(false);
                            onOpenProfileDashboard("SETTINGS");
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-[#111827] transition hover:bg-[#F7F9FB] dark:text-slate-200 dark:hover:bg-white/[0.05]"
                        >
                          <Settings className="h-3.5 w-3.5 text-[#6B7280] dark:text-[#8B949E]" />
                          <span>Profile Settings</span>
                        </button>
                      </div>
                    )}

                    {!user ? (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountOpen(false);
                          onOpenAuthScreen();
                        }}
                        className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#00B386] transition hover:bg-[#00B386]/10"
                      >
                        <LogIn className="h-3.5 w-3.5" />
                        <span>Sign In / Create Account</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountOpen(false);
                          onSignOut();
                        }}
                        className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#EB5B3C] transition hover:bg-[#EB5B3C]/10 dark:text-[#F26D5B]"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Sign Out</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Row 2: Secondary Underline Tab Row (Desktop >= 768px) */}
          <div className="hidden h-11 items-center justify-between gap-4 border-t border-[#E5E7EB] dark:border-white/[0.08] md:flex">
            {layoutMode === "single" ? (
              <nav
                aria-label="Board section shortcuts"
                className="flex h-full items-center gap-6 overflow-x-auto no-scrollbar"
              >
                {SINGLE_BOARD_ANCHORS.map((anchor) => {
                  const active = activeAnchor === anchor.id;
                  return (
                    <button
                      key={anchor.id}
                      type="button"
                      onClick={() => handleAnchorJump(anchor.id)}
                      className={`relative inline-flex h-full shrink-0 items-center whitespace-nowrap text-[13px] transition ${
                        active
                          ? "font-semibold text-[#00B386]"
                          : "font-medium text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-slate-100"
                      }`}
                    >
                      <span>{anchor.label}</span>
                      {active && (
                        <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#00B386]" />
                      )}
                    </button>
                  );
                })}
              </nav>
            ) : (
              <nav className="flex h-full items-center gap-6">
                <button
                  type="button"
                  onClick={() => {
                    setBrokerMenuOpen(false);
                    onViewChange("OVERVIEW");
                  }}
                  className={`relative inline-flex h-full shrink-0 items-center gap-1.5 whitespace-nowrap text-[13px] transition ${
                    activeView === "OVERVIEW"
                      ? "font-semibold text-[#00B386]"
                      : "font-medium text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-slate-100"
                  }`}
                >
                  <span>Desk Overview</span>
                  {activeView === "OVERVIEW" && (
                    <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#00B386]" />
                  )}
                </button>

                <div ref={brokerMenuRef} className="relative h-full">
                  <button
                    type="button"
                    onClick={() => {
                      setBrokerMenuOpen((prev) => !prev);
                      setAccountOpen(false);
                      setSubsetMenuOpen(false);
                    }}
                    aria-expanded={brokerMenuOpen}
                    aria-haspopup="menu"
                    className={`relative inline-flex h-full shrink-0 items-center gap-1.5 whitespace-nowrap text-[13px] transition ${
                      activeView === "BROKER"
                        ? "font-semibold text-[#00B386]"
                        : "font-medium text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-slate-100"
                    }`}
                  >
                    {activeView === "BROKER" && (
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${activeBrokerTheme.dotBg}`}
                      />
                    )}
                    <span>
                      {activeView === "BROKER"
                        ? `Broker: ${selectedBroker}`
                        : "Broker"}
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${
                        brokerMenuOpen ? "rotate-180" : ""
                      }`}
                    />
                    {activeView === "BROKER" && (
                      <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#00B386]" />
                    )}
                  </button>

                  {brokerMenuOpen && (
                    <div
                      role="menu"
                      className="absolute left-0 top-[calc(100%+6px)] z-50 w-80 rounded-2xl border border-[#E5E7EB] bg-white p-1.5 shadow-xl dark:border-white/[0.1] dark:bg-[#151B23]"
                    >
                      <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] dark:text-[#8B949E]">
                        Select Broker Workspace
                      </div>

                      <div className="space-y-1">
                        {brokerStats.map((s) => {
                          const theme = BROKER_THEMES[s.broker.broker_name];
                          const isCurrent =
                            activeView === "BROKER" &&
                            selectedBroker === s.broker.broker_name;
                          const isLocked = !isProActive && !s.broker.is_primary;

                          return (
                            <button
                              key={s.broker.id}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setBrokerMenuOpen(false);
                                if (isLocked && onOpenBilling) {
                                  onOpenBilling("Unlock Multi-Broker Desk");
                                  return;
                                }
                                onSelectBrokerWorkspace(s.broker.broker_name);
                              }}
                              className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition ${
                                isCurrent
                                  ? "bg-[#00B386]/10 text-[#111827] dark:text-white"
                                  : isLocked
                                  ? "text-[#6B7280] hover:bg-amber-500/5 dark:text-slate-400"
                                  : "text-[#111827] hover:bg-[#F7F9FB] dark:text-slate-200 dark:hover:bg-white/[0.05]"
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span
                                  className={`h-2 w-2 shrink-0 rounded-full ${theme.dotBg}`}
                                />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="truncate text-xs font-semibold">
                                      {s.broker.broker_name}
                                    </span>
                                    {s.broker.is_primary ? (
                                      <span className="rounded bg-[#00B386]/10 px-1.5 py-0 text-[9px] font-semibold uppercase tracking-wider text-[#00B386]">
                                        Primary
                                      </span>
                                    ) : isLocked ? (
                                      <ProLockBadge compact />
                                    ) : null}
                                  </div>
                                  <div className="font-num tabular-nums text-[11px] text-[#6B7280] dark:text-[#8B949E]">
                                    {s.tradeCount} trade
                                    {s.tradeCount === 1 ? "" : "s"} · {s.winDays}W/
                                    {s.lossDays}L
                                  </div>
                                </div>
                              </div>

                              <span className="font-num tabular-nums shrink-0 text-xs font-semibold text-[#111827] dark:text-white">
                                {formatINR(s.currentBalance)}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="mt-1.5 border-t border-[#E5E7EB] pt-1.5 dark:border-white/[0.08]">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setBrokerMenuOpen(false);
                            onViewChange("OVERVIEW");
                          }}
                          className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-[#00B386] transition hover:bg-[#00B386]/10"
                        >
                          <span>All Brokers Overview</span>
                          <LayoutGrid className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {(
                  [
                    { id: "CALENDAR", label: "Calendar" },
                    { id: "ANALYTICS", label: "Analytics" },
                    { id: "LEDGER", label: "Ledger" },
                  ] as const
                ).map((tab) => {
                  const active = activeView === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setBrokerMenuOpen(false);
                        onViewChange(tab.id);
                      }}
                      className={`relative inline-flex h-full shrink-0 items-center whitespace-nowrap text-[13px] transition ${
                        active
                          ? "font-semibold text-[#00B386]"
                          : "font-medium text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-slate-100"
                      }`}
                    >
                      <span>{tab.label}</span>
                      {active && (
                        <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#00B386]" />
                      )}
                    </button>
                  );
                })}
              </nav>
            )}

            {/* Primary CTA placed cleanly at far right of secondary bar */}
            <button
              type="button"
              onClick={onOpenQuickTrade}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#00B386] px-4 text-xs font-semibold text-white transition hover:bg-[#009e77] active:scale-[0.98]"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
              <span>Log Trade</span>
            </button>
          </div>

          {/* Row 3: Single-Line Slim Ticker / Summary Strip (All viewports) */}
          <div className="flex items-center justify-between gap-2 border-t border-[#E5E7EB] py-2 dark:border-white/[0.08]">
            <div className="relative min-w-0 flex-1">
              <div
                ref={tickerScrollRef}
                className="flex items-center gap-5 overflow-x-auto whitespace-nowrap snap-x snap-mandatory no-scrollbar pr-8 text-xs md:pr-2"
              >
                <button
                  type="button"
                  data-active={activeFilter === "ALL" ? "true" : "false"}
                  onClick={() => onFilterChange("ALL")}
                  className={`snap-start inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap transition ${
                    activeFilter === "ALL"
                      ? "font-semibold text-[#00B386]"
                      : "font-medium text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-slate-100"
                  }`}
                >
                  <span>
                    {isCustomSubset
                      ? `SELECTED (${selectedBrokerSubset.length})`
                      : "ALL BROKERS"}
                  </span>
                </button>

                {brokerStats.map((s) => {
                  const broker = s.broker.broker_name;
                  const active = activeFilter === broker;
                  const theme = BROKER_THEMES[broker];
                  const isLocked = !isProActive && !s.broker.is_primary;
                  return (
                    <button
                      key={s.broker.id}
                      type="button"
                      data-active={active ? "true" : "false"}
                      onClick={() => {
                        if (isLocked && onOpenBilling) {
                          onOpenBilling("Unlock Multi-Broker Desk");
                          return;
                        }
                        onFilterChange(active ? "ALL" : broker);
                      }}
                      className={`snap-start inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap transition ${
                        active
                          ? "font-semibold text-[#00B386]"
                          : isLocked
                          ? "font-medium text-[#6B7280]/75 hover:text-[#111827] dark:text-[#8B949E]/75 dark:hover:text-slate-200"
                          : "font-medium text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-slate-100"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${theme.dotBg}`}
                      />
                      <span className="uppercase tracking-wide">
                        {broker}
                        {s.tradeCount > 0 ? ` (${s.tradeCount})` : ""}
                      </span>
                      {isLocked ? (
                        <ProLockBadge compact />
                      ) : (
                        <span className="font-num tabular-nums text-[#111827] dark:text-slate-200">
                          {formatINR(s.currentBalance, { compact: true })}
                        </span>
                      )}
                    </button>
                  );
                })}

                {tickerStats && (
                  <>
                    <span className="h-3 w-px shrink-0 bg-[#E5E7EB] dark:bg-white/[0.1]" />
                    <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[#6B7280] dark:text-[#8B949E]">
                      <span>NET P&amp;L</span>
                      <strong
                        className={`font-num tabular-nums font-semibold ${
                          tickerStats.netTradingPnl >= 0
                            ? "text-[#00B386]"
                            : "text-[#EB5B3C] dark:text-[#F26D5B]"
                        }`}
                      >
                        {formatINR(tickerStats.netTradingPnl, {
                          showSign: true,
                          compact: true,
                        })}
                      </strong>
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[#6B7280] dark:text-[#8B949E]">
                      <span>WIN RATE</span>
                      <strong className="font-num tabular-nums font-semibold text-[#111827] dark:text-slate-200">
                        {tickerStats.winRatePct.toFixed(1)}%
                      </strong>
                    </span>
                  </>
                )}
              </div>

              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-white via-white/85 to-transparent dark:from-[#151B23] dark:via-[#151B23]/85 md:hidden"
              />
            </div>

            {/* Pinned Subset Filter Trigger */}
            <div
              ref={subsetMenuRef}
              className="relative shrink-0 border-l border-[#E5E7EB] pl-2 dark:border-white/[0.08]"
            >
              <button
                type="button"
                onClick={() => {
                  setSubsetMenuOpen((prev) => !prev);
                  setAccountOpen(false);
                  setBrokerMenuOpen(false);
                }}
                aria-expanded={subsetMenuOpen}
                aria-label="Filter active brokers"
                title="Compare custom subset of brokers"
                className={`inline-flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs font-medium transition active:scale-[0.98] ${
                  isCustomSubset
                    ? "bg-[#00B386]/10 text-[#00B386]"
                    : "text-[#6B7280] hover:bg-[#F7F9FB] hover:text-[#111827] dark:text-[#8B949E] dark:hover:bg-white/[0.05] dark:hover:text-white"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span className="hidden lg:inline">Filter</span>
              </button>

              {subsetMenuOpen && (
                <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-60 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-[#E5E7EB] bg-white p-2 shadow-xl dark:border-white/[0.1] dark:bg-[#151B23]">
                  <div className="flex items-center justify-between px-2 py-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] dark:text-[#8B949E]">
                      Compare Subset
                    </span>
                    <button
                      type="button"
                      onClick={onResetSubsetAll}
                      className="text-[11px] font-semibold text-[#00B386] hover:underline"
                    >
                      All 4
                    </button>
                  </div>

                  <div className="mt-1 space-y-1">
                    {BROKER_ORDER.map((broker) => {
                      const checked = selectedBrokerSubset.includes(broker);
                      const theme = BROKER_THEMES[broker];
                      const brokerStat = brokerStats.find(
                        (s) => s.broker.broker_name === broker,
                      );
                      const isPrimary = brokerStat?.broker.is_primary ?? broker === "Groww";
                      const isLocked = !isProActive && !isPrimary;
                      const disableUncheck =
                        checked && selectedBrokerSubset.length <= 1;

                      return (
                        <button
                          key={broker}
                          type="button"
                          disabled={!isLocked && disableUncheck}
                          onClick={() => {
                            if (isLocked && onOpenBilling) {
                              setSubsetMenuOpen(false);
                              onOpenBilling("Unlock Multi-Broker Desk");
                              return;
                            }
                            onToggleSubsetBroker(broker);
                          }}
                          className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-xs font-medium transition ${
                            checked && !isLocked
                              ? "bg-[#00B386]/10 text-[#111827] dark:text-white"
                              : "text-[#6B7280] hover:bg-[#F7F9FB] dark:text-[#8B949E] dark:hover:bg-white/[0.05]"
                          } disabled:cursor-not-allowed disabled:opacity-60`}
                        >
                          <span className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 rounded-full ${theme.dotBg}`}
                            />
                            <span>{broker}</span>
                          </span>
                          {isLocked ? (
                            <ProLockBadge compact />
                          ) : (
                            <span
                              className={`flex h-4 w-4 items-center justify-center rounded border ${
                                checked
                                  ? "border-[#00B386] bg-[#00B386] text-white"
                                  : "border-[#E5E7EB] dark:border-white/[0.2]"
                              }`}
                            >
                              {checked && <Check className="h-3 w-3 stroke-[3]" />}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Thumb-Friendly Mobile Bottom Navigation Bar (< 768px) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="safe-bottom-pad fixed inset-x-0 bottom-0 z-40 border-t border-[#E5E7EB] bg-white/95 backdrop-blur-md dark:border-white/[0.08] dark:bg-[#151B23]/95 md:hidden"
      >
        <div className="grid h-14 grid-cols-5 items-center px-1">
          <button
            type="button"
            onClick={() => {
              if (layoutMode === "single") {
                handleAnchorJump("section-overview");
              } else {
                onViewChange("OVERVIEW");
              }
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition active:scale-[0.96] ${
              mobileNavTab === "home"
                ? "text-[#00B386] font-semibold"
                : "text-[#6B7280] dark:text-[#8B949E]"
            }`}
          >
            <Home className="h-4 w-4" />
            <span>Home</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (layoutMode === "single") {
                handleAnchorJump("section-brokers");
              } else {
                onViewChange("BROKER");
              }
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition active:scale-[0.96] ${
              mobileNavTab === "brokers"
                ? "text-[#00B386] font-semibold"
                : "text-[#6B7280] dark:text-[#8B949E]"
            }`}
          >
            <Briefcase className="h-4 w-4" />
            <span>Brokers</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (layoutMode === "single") {
                handleAnchorJump("section-charts");
              } else {
                onViewChange("CALENDAR");
              }
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition active:scale-[0.96] ${
              mobileNavTab === "charts"
                ? "text-[#00B386] font-semibold"
                : "text-[#6B7280] dark:text-[#8B949E]"
            }`}
          >
            <Calendar className="h-4 w-4" />
            <span>Charts</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (layoutMode === "single") {
                handleAnchorJump("section-analytics");
              } else {
                onViewChange("ANALYTICS");
              }
            }}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition active:scale-[0.96] ${
              mobileNavTab === "analytics"
                ? "text-[#00B386] font-semibold"
                : "text-[#6B7280] dark:text-[#8B949E]"
            }`}
          >
            <BarChart3 className="h-4 w-4" />
            <span>Analytics</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileSheetOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-[#6B7280] transition active:scale-[0.96] dark:text-[#8B949E]"
          >
            <MoreHorizontal className="h-4 w-4" />
            <span>More</span>
          </button>
        </div>
      </nav>

      {/* Smooth Slide-Up Mobile Command & Account Bottom Sheet (< 768px) */}
      {mobileSheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-black/45 backdrop-blur-[2px] md:hidden"
          onClick={() => setMobileSheetOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="ArthaDesk mobile menu"
            onClick={(e) => e.stopPropagation()}
            className="safe-bottom-pad max-h-[88vh] w-full overflow-y-auto rounded-t-2xl border-t border-[#E5E7EB] bg-white p-4 shadow-2xl dark:border-white/[0.1] dark:bg-[#151B23]"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#E5E7EB] dark:bg-white/[0.15]" />

            <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] pb-3 dark:border-white/[0.08]">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-num text-xs font-semibold ${
                    isDemoMode
                      ? "bg-amber-50 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                      : "bg-[#00B386]/15 text-[#00B386]"
                  }`}
                >
                  {userInitial}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#111827] dark:text-white">
                    {displayName}
                  </p>
                  <p className="truncate text-[11px] text-[#6B7280] dark:text-[#8B949E]">
                    {user?.email || "Demo Preview Session"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                aria-label="Close menu"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E5E7EB] text-[#6B7280] hover:bg-[#F7F9FB] dark:border-white/[0.1] dark:text-[#8B949E] dark:hover:bg-white/[0.05]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {profileSummary && (
              <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] px-3 py-2 dark:border-white/[0.08] dark:bg-[#0D1117]">
                <div>
                  <span className="block text-[10px] uppercase tracking-wider text-[#6B7280] dark:text-[#8B949E]">
                    Net P&amp;L
                  </span>
                  <span
                    className={`font-num tabular-nums text-xs font-semibold ${
                      profileSummary.netPnl >= 0
                        ? "text-[#00B386]"
                        : "text-[#EB5B3C] dark:text-[#F26D5B]"
                    }`}
                  >
                    {formatINR(profileSummary.netPnl, {
                      showSign: true,
                      compact: true,
                    })}
                  </span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase tracking-wider text-[#6B7280] dark:text-[#8B949E]">
                    Records
                  </span>
                  <span className="font-num tabular-nums text-xs font-semibold text-[#111827] dark:text-white">
                    {profileSummary.tradeCount} trades
                  </span>
                </div>
              </div>
            )}

            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-[#6B7280] dark:text-[#8B949E]">
                  Workspace
                </span>
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] p-1 dark:border-white/[0.08] dark:bg-[#0D1117]">
                  <button
                    type="button"
                    onClick={() => {
                      onWorkspaceModeChange("REAL");
                      setMobileSheetOpen(false);
                    }}
                    className={`h-8 rounded-lg text-[11px] font-semibold transition ${
                      workspaceMode === "REAL" && user
                        ? "bg-white text-[#111827] shadow-sm dark:bg-[#151B23] dark:text-white"
                        : "text-[#6B7280] dark:text-[#8B949E]"
                    }`}
                  >
                    Real Desk
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onWorkspaceModeChange("DEMO");
                      setMobileSheetOpen(false);
                    }}
                    className={`h-8 rounded-lg text-[11px] font-semibold transition ${
                      workspaceMode === "DEMO" || !user
                        ? "bg-white text-amber-700 shadow-sm dark:bg-[#151B23] dark:text-amber-300"
                        : "text-[#6B7280] dark:text-[#8B949E]"
                    }`}
                  >
                    Demo
                  </button>
                </div>
              </div>

              <div>
                <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-[#6B7280] dark:text-[#8B949E]">
                  Layout
                </span>
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] p-1 dark:border-white/[0.08] dark:bg-[#0D1117]">
                  <button
                    type="button"
                    onClick={() => {
                      onLayoutModeChange("single");
                      setMobileSheetOpen(false);
                    }}
                    className={`h-8 rounded-lg text-[11px] font-semibold transition ${
                      layoutMode === "single"
                        ? "bg-[#00B386] text-white"
                        : "text-[#6B7280] dark:text-[#8B949E]"
                    }`}
                  >
                    Board
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onLayoutModeChange("tabs");
                      setMobileSheetOpen(false);
                    }}
                    className={`h-8 rounded-lg text-[11px] font-semibold transition ${
                      layoutMode === "tabs"
                        ? "bg-[#00B386] text-white"
                        : "text-[#6B7280] dark:text-[#8B949E]"
                    }`}
                  >
                    Tabs
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileSheetOpen(false);
                  if (!isProActive && onOpenBilling) {
                    onOpenBilling("Unlock Broker Sync & Auto-Import");
                    return;
                  }
                  onOpenSyncGroww();
                }}
                className="flex h-10 items-center justify-between gap-2 rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] px-3 text-xs font-semibold text-[#111827] dark:border-white/[0.08] dark:bg-[#0D1117] dark:text-slate-100"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Zap className="h-3.5 w-3.5 shrink-0 text-[#00B386]" />
                  <span className="truncate">Sync Brokers</span>
                </span>
                {!isProActive && <ProLockBadge compact />}
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileSheetOpen(false);
                  onOpenCapitalModal();
                }}
                className="flex h-10 items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] px-3 text-xs font-semibold text-[#111827] dark:border-white/[0.08] dark:bg-[#0D1117] dark:text-slate-100"
              >
                <ArrowDownUp className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                <span className="truncate">Deposit / Out</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileSheetOpen(false);
                  onOpenLotCalc();
                }}
                className="flex h-10 items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] px-3 text-xs font-semibold text-[#111827] dark:border-white/[0.08] dark:bg-[#0D1117] dark:text-slate-100"
              >
                <Calculator className="h-3.5 w-3.5 shrink-0 text-[#00B386]" />
                <span className="truncate">Lot &amp; Risk Calc</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileSheetOpen(false);
                  onOpenRiskRules();
                }}
                className={`flex h-10 items-center gap-2 rounded-xl border px-3 text-xs font-semibold ${
                  isKillSwitchActive
                    ? "border-[#EB5B3C]/40 bg-[#EB5B3C]/10 text-[#EB5B3C]"
                    : "border-[#E5E7EB] bg-[#F7F9FB] text-[#111827] dark:border-white/[0.08] dark:bg-[#0D1117] dark:text-slate-100"
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-[#EB5B3C]" />
                <span className="truncate">Risk Rules</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileSheetOpen(false);
                  onOpenImportModal();
                }}
                className="flex h-10 items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] px-3 text-xs font-semibold text-[#111827] dark:border-white/[0.08] dark:bg-[#0D1117] dark:text-slate-100"
              >
                <Download className="h-3.5 w-3.5 shrink-0 text-[#6B7280] dark:text-[#8B949E]" />
                <span className="truncate">Import / Backup</span>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                className="flex h-10 items-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] px-3 text-xs font-semibold text-[#111827] dark:border-white/[0.08] dark:bg-[#0D1117] dark:text-slate-100"
              >
                {isDark ? (
                  <>
                    <Sun className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                    <span className="truncate">Light Mode</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-3.5 w-3.5 shrink-0 text-slate-700" />
                    <span className="truncate">Dark Mode</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-4 space-y-1 border-t border-[#E5E7EB] pt-3 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => {
                  setMobileSheetOpen(false);
                  if (layoutMode === "single") {
                    handleAnchorJump("section-ledger");
                  } else {
                    onViewChange("LEDGER");
                  }
                }}
                className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-medium text-[#111827] hover:bg-[#F7F9FB] dark:text-slate-200 dark:hover:bg-white/[0.05]"
              >
                <ListOrdered className="h-3.5 w-3.5 text-[#00B386]" />
                <span>Full Running Ledger</span>
              </button>

              {onOpenTaxReport && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileSheetOpen(false);
                    if (!isProActive && onOpenBilling) {
                      onOpenBilling("Unlock CA Tax Report");
                    } else {
                      onOpenTaxReport();
                    }
                  }}
                  className="flex h-10 w-full items-center justify-between gap-2.5 rounded-xl px-3 text-left text-xs font-medium text-[#111827] hover:bg-[#F7F9FB] dark:text-slate-200 dark:hover:bg-white/[0.05]"
                >
                  <span className="flex items-center gap-2.5">
                    <FileSpreadsheet className="h-3.5 w-3.5 text-[#6B7280]" />
                    <span>Export CA Tax Report</span>
                  </span>
                  {!isProActive && <ProLockBadge compact />}
                </button>
              )}

              {onOpenFeeProfiles && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileSheetOpen(false);
                    if (!isProActive && onOpenBilling) {
                      onOpenBilling("Unlock Broker Fee Profiles");
                    } else {
                      onOpenFeeProfiles();
                    }
                  }}
                  className="flex h-10 w-full items-center justify-between gap-2.5 rounded-xl px-3 text-left text-xs font-medium text-[#111827] hover:bg-[#F7F9FB] dark:text-slate-200 dark:hover:bg-white/[0.05]"
                >
                  <span className="flex items-center gap-2.5">
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[#00B386]" />
                    <span>Broker Fee Profiles</span>
                  </span>
                  {!isProActive && <ProLockBadge compact />}
                </button>
              )}

              {onOpenProfileDashboard && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileSheetOpen(false);
                      if (!isProActive && onOpenBilling) {
                        onOpenBilling("Upgrade to ArthaDesk Pro");
                      } else {
                        onOpenProfileDashboard("BILLING");
                      }
                    }}
                    className="flex h-10 w-full items-center justify-between rounded-xl px-3 text-left text-xs font-medium text-[#111827] hover:bg-[#F7F9FB] dark:text-slate-200 dark:hover:bg-white/[0.05]"
                  >
                    <span className="flex items-center gap-2.5">
                      <CreditCard className="h-3.5 w-3.5 text-[#00B386]" />
                      <span>Pro Pass &amp; Billing</span>
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        isProActive
                          ? "bg-emerald-500/15 text-[#00B386]"
                          : "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                      }`}
                    >
                      {isProActive ? "PRO" : "₹149"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileSheetOpen(false);
                      onOpenProfileDashboard("OVERVIEW");
                    }}
                    className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-medium text-[#111827] hover:bg-[#F7F9FB] dark:text-slate-200 dark:hover:bg-white/[0.05]"
                  >
                    <UserIcon className="h-3.5 w-3.5 text-[#00B386]" />
                    <span>Trader Profile &amp; Settings</span>
                  </button>
                </>
              )}

              {!user ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileSheetOpen(false);
                    onOpenAuthScreen();
                  }}
                  className="mt-1 flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-semibold text-[#00B386] hover:bg-[#00B386]/10"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  <span>Sign In / Create Account</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMobileSheetOpen(false);
                    onSignOut();
                  }}
                  className="mt-1 flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-xs font-semibold text-[#EB5B3C] hover:bg-[#EB5B3C]/10 dark:text-[#F26D5B]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ============================================================================
 * Dedicated Groww-style Mobile App Chrome (< md / 768px only)
 * Reused cleanly inside App.tsx alongside the desktop SidebarNav shell.
 * ============================================================================ */

export interface MobileTopHeaderProps {
  title: string;
  isDemoMode: boolean;
  userInitial: string;
  avatarUrl?: string | null;
  hasKillSwitch: boolean;
  onOpenMenu: () => void;
  onOpenSearch: () => void;
  onToggleWorkspaceMode: () => void;
  onOpenProfile: () => void;
}

export function MobileTopHeader({
  title,
  isDemoMode,
  userInitial,
  avatarUrl,
  hasKillSwitch,
  onOpenMenu,
  onOpenSearch,
  onToggleWorkspaceMode,
  onOpenProfile,
}: MobileTopHeaderProps) {
  return (
    <header className="safe-top-pad sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/95 md:hidden">
      <div className="flex h-14 items-center justify-between gap-2 px-3">
        {/* Left: 32px ArthaDesk Logo (opens drawer) + short bold section title */}
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMenu}
            aria-label="Open navigation menu"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition active:scale-[0.96]"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-blue-500 text-white shadow-xs shadow-blue-600/20">
              <svg
                viewBox="0 0 24 24"
                className="h-[18px] w-[18px]"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M4 16L9.5 10.5L13 14L20 7"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M15.5 7H20V11.5"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </button>

          <h1 className="font-display truncate text-[17px] font-bold tracking-tight text-slate-900 dark:text-white">
            {title}
          </h1>
        </div>

        {/* Right: compact >=40px tap targets — Search, Real/Demo dot pill, Avatar */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search trades and brokers"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-600 transition hover:bg-slate-100 active:scale-[0.96] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Search className="h-[18px] w-[18px]" />
          </button>

          <button
            type="button"
            onClick={onToggleWorkspaceMode}
            aria-label={isDemoMode ? "Switch to Real Desk" : "Switch to Demo Mode"}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold transition active:scale-[0.96] ${
              isDemoMode
                ? "border-amber-300/70 bg-amber-50 text-amber-700 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300"
                : "border-emerald-300/70 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isDemoMode ? "bg-amber-500" : "bg-emerald-500"
              }`}
            />
            <span>{isDemoMode ? "Demo" : "Real"}</span>
          </button>

          <button
            type="button"
            onClick={onOpenProfile}
            aria-label="Open profile and settings"
            className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition active:scale-[0.96]"
          >
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt="Account"
                className="h-8 w-8 rounded-full border border-slate-200 object-cover dark:border-slate-700"
              />
            ) : (
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 font-num text-[11px] font-semibold text-white dark:bg-blue-500/20 dark:text-blue-300">
                {userInitial}
              </span>
            )}
            {hasKillSwitch && (
              <span className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-rose-500 dark:border-slate-950" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}

export interface MobileSummaryStripProps {
  isOverview: boolean;
  netPnl: number;
  roiPct: number;
  totalBalance: number;
  tradingCapital: number;
  grossPnl: number;
  totalCharges: number;
  winRatePct: number;
  winDays: number;
  lossDays: number;
  onTapNet?: () => void;
  onTapBalance?: () => void;
  onTapGross?: () => void;
  onTapWinRate?: () => void;
}

export function MobileSummaryStrip({
  isOverview,
  netPnl,
  roiPct,
  totalBalance,
  tradingCapital,
  grossPnl,
  totalCharges,
  winRatePct,
  winDays,
  lossDays,
  onTapNet,
  onTapBalance,
  onTapGross,
  onTapWinRate,
}: MobileSummaryStripProps) {
  const isNetPos = netPnl >= 0;
  const isGrossPos = grossPnl >= 0;

  if (!isOverview) {
    return (
      <div className="border-b border-slate-200/70 bg-slate-50/90 px-4 py-2 dark:border-slate-800 dark:bg-slate-900/70 md:hidden">
        <div className="flex items-center gap-3 overflow-x-auto whitespace-nowrap text-[11px] no-scrollbar">
          <span className="inline-flex shrink-0 items-center gap-1 text-slate-500 dark:text-slate-400">
            <span>NET P&amp;L</span>
            <strong
              className={`font-num tabular-nums font-semibold ${
                isNetPos
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-rose-600 dark:text-rose-400"
              }`}
            >
              {formatINR(netPnl, { showSign: true, decimals: 0 })}
            </strong>
          </span>
          <span className="text-slate-300 dark:text-slate-700">·</span>
          <span className="inline-flex shrink-0 items-center gap-1 text-slate-500 dark:text-slate-400">
            <span>FEES</span>
            <strong className="font-num tabular-nums font-semibold text-amber-700 dark:text-amber-300">
              -{formatINR(totalCharges, { decimals: 0 })}
            </strong>
          </span>
          <span className="text-slate-300 dark:text-slate-700">·</span>
          <span className="inline-flex shrink-0 items-center gap-1 text-slate-500 dark:text-slate-400">
            <span>WR</span>
            <strong className="font-num tabular-nums font-semibold text-slate-900 dark:text-white">
              {winRatePct.toFixed(0)}%
            </strong>
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory px-4 py-3 no-scrollbar md:hidden">
      <button
        type="button"
        onClick={onTapNet}
        className="min-w-[44%] max-w-[48%] shrink-0 snap-start rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition active:scale-[0.98] dark:border-slate-800 dark:bg-[#111827]"
      >
        <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          NET P&amp;L
        </p>
        <p className="font-num tabular-nums mt-1 truncate text-[15px] font-bold text-slate-900 dark:text-white">
          {formatINR(netPnl, { showSign: true, decimals: 0 })}
        </p>
        <p
          className={`font-num tabular-nums mt-0.5 truncate whitespace-nowrap text-[11px] font-medium ${
            isNetPos
              ? "text-emerald-600 dark:text-emerald-400"
              : "text-rose-600 dark:text-rose-400"
          }`}
        >
          {roiPct >= 0 ? "+" : ""}
          {roiPct.toFixed(2)}% ROI
        </p>
      </button>

      <button
        type="button"
        onClick={onTapBalance}
        className="min-w-[44%] max-w-[48%] shrink-0 snap-start rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition active:scale-[0.98] dark:border-slate-800 dark:bg-[#111827]"
      >
        <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          BALANCE
        </p>
        <p className="font-num tabular-nums mt-1 truncate text-[15px] font-bold text-slate-900 dark:text-white">
          {formatINR(totalBalance, { decimals: 0 })}
        </p>
        <p className="font-num tabular-nums mt-0.5 truncate whitespace-nowrap text-[11px] font-medium text-slate-500 dark:text-slate-400">
          Cap {formatINR(tradingCapital, { decimals: 0, compact: true })}
        </p>
      </button>

      <button
        type="button"
        onClick={onTapGross}
        className="min-w-[44%] max-w-[48%] shrink-0 snap-start rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition active:scale-[0.98] dark:border-slate-800 dark:bg-[#111827]"
      >
        <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          GROSS &amp; FEES
        </p>
        <p className="font-num tabular-nums mt-1 truncate text-[15px] font-bold text-slate-900 dark:text-white">
          {formatINR(grossPnl, { showSign: true, decimals: 0 })}
        </p>
        <p
          className={`font-num tabular-nums mt-0.5 truncate whitespace-nowrap text-[11px] font-medium ${
            isGrossPos ? "text-amber-600 dark:text-amber-400" : "text-rose-600 dark:text-rose-400"
          }`}
        >
          Fee -{formatINR(totalCharges, { decimals: 0 })}
        </p>
      </button>

      <button
        type="button"
        onClick={onTapWinRate}
        className="min-w-[44%] max-w-[48%] shrink-0 snap-start rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition active:scale-[0.98] dark:border-slate-800 dark:bg-[#111827]"
      >
        <p className="truncate text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          WIN RATE
        </p>
        <p className="font-num tabular-nums mt-1 truncate text-[15px] font-bold text-slate-900 dark:text-white">
          {winRatePct.toFixed(1)}%
        </p>
        <p className="font-num tabular-nums mt-0.5 truncate whitespace-nowrap text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
          {winDays}W · <span className="text-rose-500 dark:text-rose-400">{lossDays}L</span>
        </p>
      </button>
    </div>
  );
}

export type MobileTabKey =
  | "OVERVIEW"
  | "LEDGER"
  | "BROKERS"
  | "CALENDAR"
  | "ANALYTICS"
  | "ML_PROOF";

const MOBILE_TABS: { id: MobileTabKey; label: string }[] = [
  { id: "OVERVIEW", label: "Overview" },
  { id: "LEDGER", label: "Positions" },
  { id: "BROKERS", label: "Brokers" },
  { id: "CALENDAR", label: "Calendar" },
  { id: "ANALYTICS", label: "Analytics" },
  { id: "ML_PROOF", label: "Proof" },
];

export function MobileUnderlinedTabs({
  activeTab,
  onSelectTab,
}: {
  activeTab: string;
  onSelectTab: (tab: MobileTabKey) => void;
}) {
  return (
    <div className="sticky top-[calc(56px+env(safe-area-inset-top,0px))] z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/95 md:hidden">
      <div className="flex items-center overflow-x-auto px-2 no-scrollbar">
        {MOBILE_TABS.map((t) => {
          const isActive =
            activeTab === t.id ||
            (t.id === "BROKERS" && activeTab === "BROKER_FOCUS");
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectTab(t.id)}
              className={`relative shrink-0 whitespace-nowrap px-3 py-3 text-[15px] transition active:scale-[0.98] ${
                isActive
                  ? "font-semibold text-blue-600 dark:text-blue-400"
                  : "font-medium text-slate-500 dark:text-slate-400"
              }`}
            >
              <span>{t.label}</span>
              {isActive && (
                <span className="absolute inset-x-3 bottom-0 h-[3px] rounded-full bg-blue-600 dark:bg-blue-400" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function MobileBottomNav({
  activePage,
  onSelectPage,
}: {
  activePage: string;
  onSelectPage: (page: "OVERVIEW" | "LEDGER" | "BROKERS" | "ANALYTICS") => void;
}) {
  const navItems: {
    id: "OVERVIEW" | "LEDGER" | "BROKERS" | "ANALYTICS";
    label: string;
    icon: typeof Home;
  }[] = [
    { id: "OVERVIEW", label: "Overview", icon: Home },
    { id: "LEDGER", label: "Ledger", icon: ListOrdered },
    { id: "BROKERS", label: "Brokers", icon: Briefcase },
    { id: "ANALYTICS", label: "Analytics", icon: BarChart3 },
  ];

  return (
    <nav
      aria-label="Mobile bottom navigation"
      className="safe-bottom-pad fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/95 md:hidden"
    >
      <div className="grid grid-cols-4">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            activePage === item.id ||
            (item.id === "BROKERS" && activePage === "BROKER_FOCUS") ||
            (item.id === "ANALYTICS" && activePage === "ML_PROOF") ||
            (item.id === "OVERVIEW" && activePage === "CHARTS");
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectPage(item.id)}
              className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 transition active:scale-[0.96] ${
                active
                  ? "text-blue-600 dark:text-blue-400"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? "stroke-[2.3]" : "stroke-[1.8]"}`} />
              <span className={`text-[11px] leading-tight ${active ? "font-semibold" : "font-medium"}`}>
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
