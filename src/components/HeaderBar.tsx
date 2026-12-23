import { useEffect, useRef, useState } from "react";
import {
  ArrowDownUp,
  BarChart3,
  Briefcase,
  Calculator,
  Calendar,
  Check,
  ChevronDown,
  Columns3,
  Download,
  LayoutDashboard,
  LayoutGrid,
  ListOrdered,
  LogIn,
  LogOut,
  Moon,
  Plus,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
  TrendingUp,
  User as UserIcon,
  Wrench,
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
  onOpenProfileDashboard?: (tab: ProfileDashboardTab) => void;
  profileSummary?: {
    netPnl: number;
    tradeCount: number;
    balance: number;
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
  onOpenProfileDashboard,
  profileSummary,
  isKillSwitchActive,
}: HeaderBarProps) {
  const { isDark, toggleTheme } = useTheme();
  const [toolsOpen, setToolsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [brokerMenuOpen, setBrokerMenuOpen] = useState(false);
  const [subsetMenuOpen, setSubsetMenuOpen] = useState(false);
  const [activeAnchor, setActiveAnchor] = useState<string>("section-overview");

  const toolsRef = useRef<HTMLDivElement | null>(null);
  const accountRef = useRef<HTMLDivElement | null>(null);
  const brokerMenuRef = useRef<HTMLDivElement | null>(null);
  const subsetMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!toolsOpen && !accountOpen && !brokerMenuOpen && !subsetMenuOpen) {
      return;
    }
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (toolsRef.current && !toolsRef.current.contains(target)) {
        setToolsOpen(false);
      }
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
        setToolsOpen(false);
        setAccountOpen(false);
        setBrokerMenuOpen(false);
        setSubsetMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [toolsOpen, accountOpen, brokerMenuOpen, subsetMenuOpen]);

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
      : "DM";
  const displayName = fullName || user?.email?.split("@")[0] || "Guest Trader";
  const userTooltip = fullName
    ? `${fullName} (${user?.email ?? ""})`
    : user?.email ?? "Guest Demo Session";

  const activeBrokerTheme = BROKER_THEMES[selectedBroker];
  const isCustomSubset = selectedBrokerSubset.length < BROKER_ORDER.length;

  return (
    <header className="safe-top-pad sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md dark:border-slate-700/60 dark:bg-[#080d16]/95">
      <div className="mx-auto w-full max-w-[1600px] px-4 lg:px-6">
        {/* Row 1: Brand + Workspace Mode + Full Desktop Command Actions */}
        <div className="flex h-14 items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <button
              type="button"
              onClick={onBackToLanding}
              className="flex shrink-0 items-center gap-2.5 text-left transition hover:opacity-85"
              title="Return to ArthaDesk Landing"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-50 text-emerald-600 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300">
                <TrendingUp className="h-4 w-4" />
              </div>
              <span className="font-display whitespace-nowrap text-sm tracking-tight text-slate-900 dark:text-white sm:text-base">
                <strong className="font-bold">ARTHA</strong>
                <span className="font-light text-slate-500 dark:text-slate-300">
                  DESK
                </span>
              </span>
            </button>

            {/* Compact Workspace Switcher: My Real Desk | Demo Preview */}
            <div className="hidden items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 sm:flex dark:border-slate-700/80 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => onWorkspaceModeChange("REAL")}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  workspaceMode === "REAL" && user
                    ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    workspaceMode === "REAL" && user
                      ? "bg-emerald-500 dark:bg-emerald-400"
                      : "bg-slate-400 dark:bg-slate-600"
                  }`}
                />
                <span>My Real Desk</span>
              </button>
              <button
                type="button"
                onClick={() => onWorkspaceModeChange("DEMO")}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  workspaceMode === "DEMO" || !user
                    ? "bg-white text-amber-700 shadow-sm dark:bg-slate-800 dark:text-amber-300"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    workspaceMode === "DEMO" || !user
                      ? "bg-amber-500 dark:bg-amber-400"
                      : "bg-slate-400 dark:bg-slate-600"
                  }`}
                />
                <span>Demo Preview</span>
              </button>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Primary Action: + Log Trade */}
            <button
              type="button"
              onClick={onOpenQuickTrade}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
              <span className="hidden sm:inline">Log Trade</span>
              <span className="sm:hidden">Log</span>
            </button>

            {/* Sync Brokers */}
            <button
              type="button"
              onClick={onOpenSyncGroww}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 transition hover:bg-slate-50 hover:text-slate-950 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700"
              title="Free Multi-Broker Sync via Excel/CSV, Screenshot OCR, or 10-Second Snapshot"
            >
              <Zap className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span className="hidden sm:inline">Sync Brokers</span>
              <span className="sm:hidden">Sync</span>
            </button>

            {/* Direct Desktop Quick Actions (>= 1280px) */}
            <button
              type="button"
              onClick={onOpenCapitalModal}
              className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-800 transition hover:bg-slate-200 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700 xl:inline-flex"
            >
              <ArrowDownUp className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Deposit / Out</span>
            </button>

            <button
              type="button"
              onClick={onOpenLotCalc}
              className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-800 transition hover:bg-slate-200 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700 xl:inline-flex"
              title="Pre-Trade Indian F&O Lot Size & Breakeven Calculator"
            >
              <Calculator className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Lot &amp; Risk Calc</span>
            </button>

            <button
              type="button"
              onClick={onOpenRiskRules}
              className={`hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition xl:inline-flex ${
                isKillSwitchActive
                  ? "animate-pulse border-rose-500 bg-rose-600 text-white hover:bg-rose-500"
                  : "border-slate-200 bg-slate-100 text-slate-800 hover:bg-slate-200 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700"
              }`}
              title="Daily Loss Limit & Overtrading Risk Rules"
            >
              <ShieldAlert
                className={`h-3.5 w-3.5 ${
                  isKillSwitchActive
                    ? "text-white"
                    : "text-rose-500 dark:text-rose-400"
                }`}
              />
              <span>Risk Rules</span>
            </button>

            <button
              type="button"
              onClick={onOpenImportModal}
              className="hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-800 transition hover:bg-slate-200 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700 xl:inline-flex"
              title="Import Reports & Backup"
            >
              <Download className="h-3.5 w-3.5 text-slate-500 dark:text-slate-300" />
              <span>Import / Backup</span>
            </button>

            {/* Compact Tools ▾ Menu ONLY on < 1280px screens */}
            <div ref={toolsRef} className="relative xl:hidden">
              <button
                type="button"
                onClick={() => {
                  setToolsOpen((prev) => !prev);
                  setAccountOpen(false);
                  setBrokerMenuOpen(false);
                  setSubsetMenuOpen(false);
                }}
                aria-expanded={toolsOpen}
                aria-haspopup="menu"
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                  isKillSwitchActive
                    ? "border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300"
                    : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700"
                }`}
              >
                <Wrench className="h-3.5 w-3.5 text-slate-500 dark:text-slate-300" />
                <span>Tools</span>
                {isKillSwitchActive && (
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                )}
                <ChevronDown
                  className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                    toolsOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {toolsOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-[calc(100%+8px)] z-50 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsOpen(false);
                      onOpenCapitalModal();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
                  >
                    <ArrowDownUp className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>Deposit / Out</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsOpen(false);
                      onOpenLotCalc();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
                  >
                    <Calculator className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Lot &amp; Risk Calc</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsOpen(false);
                      onOpenRiskRules();
                    }}
                    className="flex w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
                  >
                    <span className="flex items-center gap-2.5">
                      <ShieldAlert className="h-3.5 w-3.5 text-rose-500 dark:text-rose-400" />
                      <span>Risk Rules</span>
                    </span>
                    {isKillSwitchActive && (
                      <span className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-300">
                        Breached
                      </span>
                    )}
                  </button>

                  <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsOpen(false);
                      onOpenImportModal();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
                  >
                    <Download className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                    <span>Import / Backup</span>
                  </button>
                </div>
              )}
            </div>

            {/* Sun / Moon Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-950 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {isDark ? (
                <Sun className="h-4 w-4 text-amber-300" />
              ) : (
                <Moon className="h-4 w-4 text-slate-700" />
              )}
            </button>

            {/* Compact Avatar Dropdown Menu */}
            <div
              ref={accountRef}
              className="relative border-l border-slate-200 pl-2 dark:border-slate-700/70"
            >
              <button
                type="button"
                onClick={() => {
                  setAccountOpen((prev) => !prev);
                  setToolsOpen(false);
                  setBrokerMenuOpen(false);
                  setSubsetMenuOpen(false);
                }}
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                title={userTooltip}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-1.5 transition hover:bg-slate-50 dark:border-slate-600/70 dark:bg-slate-800/90 dark:hover:bg-slate-700"
              >
                <span
                  className={`flex h-5 w-5 items-center justify-center rounded font-num text-[10px] font-bold ${
                    isDemoMode
                      ? "bg-amber-50 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300"
                      : "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                  }`}
                >
                  {userInitial}
                </span>
                <ChevronDown className="h-3 w-3 text-slate-400" />
              </button>

              {accountOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-[calc(100%+8px)] z-50 w-64 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
                >
                  <div className="border-b border-slate-100 px-3 py-2.5 dark:border-slate-800">
                    <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                      {displayName}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {user?.email || "Demo Preview Session"}
                    </p>
                    {profileSummary && (
                      <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700/70 dark:bg-slate-950/60">
                        <div>
                          <span className="block text-[9px] uppercase text-slate-500 dark:text-slate-400">
                            Net P&amp;L
                          </span>
                          <span
                            className={`font-num tabular-nums text-[11px] font-semibold ${
                              profileSummary.netPnl >= 0
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-rose-600 dark:text-rose-400"
                            }`}
                          >
                            {formatINR(profileSummary.netPnl, {
                              showSign: true,
                              compact: true,
                            })}
                          </span>
                        </div>
                        <div>
                          <span className="block text-[9px] uppercase text-slate-500 dark:text-slate-400">
                            Records
                          </span>
                          <span className="font-num tabular-nums text-[11px] font-semibold text-slate-900 dark:text-white">
                            {profileSummary.tradeCount} trades
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {onOpenProfileDashboard && (
                    <div className="my-1 space-y-0.5 border-b border-slate-100 pb-1 dark:border-slate-800">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountOpen(false);
                          onOpenProfileDashboard("OVERVIEW");
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
                      >
                        <UserIcon className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span>Trader Profile &amp; Brokers</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountOpen(false);
                          onOpenProfileDashboard("RECORDS");
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
                      >
                        <ListOrdered className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                        <span>My Trading Records</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountOpen(false);
                          onOpenProfileDashboard("SETTINGS");
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
                      >
                        <Settings className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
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
                      className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-emerald-700 transition hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-500/15"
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
                      className="mt-1 flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-rose-600 transition hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-500/15"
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

        {/* Mobile Workspace Toggle (< sm screens) */}
        <div className="border-t border-slate-100 py-1.5 sm:hidden dark:border-slate-800/80">
          <div className="grid w-full grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700/80 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => onWorkspaceModeChange("REAL")}
              className={`rounded-md py-1 text-xs font-medium transition ${
                workspaceMode === "REAL" && user
                  ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              My Real Desk
            </button>
            <button
              type="button"
              onClick={() => onWorkspaceModeChange("DEMO")}
              className={`rounded-md py-1 text-xs font-medium transition ${
                workspaceMode === "DEMO" || !user
                  ? "bg-white text-amber-700 shadow-sm dark:bg-slate-800 dark:text-amber-300"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              Demo Preview
            </button>
          </div>
        </div>

        {/* Row 2: Layout Mode Switcher + Anchor/Multi-Tab Nav + Interactive Broker Filter */}
        <div className="flex flex-col justify-between gap-2.5 border-t border-slate-100 py-2.5 dark:border-slate-800/80 xl:flex-row xl:items-center">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Segmented Layout Mode Switcher: Single Board | Multi-Tab */}
            <div
              className="inline-flex shrink-0 items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700/80 dark:bg-slate-900"
              role="group"
              aria-label="Layout Mode"
            >
              <button
                type="button"
                onClick={() => onLayoutModeChange("single")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  layoutMode === "single"
                    ? "bg-emerald-600 text-white shadow-sm dark:bg-emerald-500/20 dark:text-emerald-300"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span>Single Board</span>
              </button>
              <button
                type="button"
                onClick={() => onLayoutModeChange("tabs")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                  layoutMode === "tabs"
                    ? "bg-emerald-600 text-white shadow-sm dark:bg-emerald-500/20 dark:text-emerald-300"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                <Columns3 className="h-3.5 w-3.5" />
                <span>Multi-Tab</span>
              </button>
            </div>

            <div className="hidden h-4 w-px bg-slate-200 dark:bg-slate-700/80 sm:block" />

            {/* Left Navigation: Single Board Anchor Pills OR Multi-Tab Nav */}
            {layoutMode === "single" ? (
              <nav
                aria-label="Board section shortcuts"
                className="flex items-center gap-1 overflow-x-auto no-scrollbar"
              >
                {SINGLE_BOARD_ANCHORS.map((anchor) => {
                  const active = activeAnchor === anchor.id;
                  return (
                    <button
                      key={anchor.id}
                      type="button"
                      onClick={() => handleAnchorJump(anchor.id)}
                      className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? "bg-slate-900 text-white dark:bg-slate-800 dark:text-white"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100"
                      }`}
                    >
                      {anchor.label}
                    </button>
                  );
                })}
              </nav>
            ) : (
              <nav className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap">
                {/* 1. Desk Overview */}
                <button
                  type="button"
                  onClick={() => {
                    setBrokerMenuOpen(false);
                    onViewChange("OVERVIEW");
                  }}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    activeView === "OVERVIEW"
                      ? "bg-slate-900 text-white shadow-sm dark:bg-slate-800 dark:text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100"
                  }`}
                >
                  <LayoutGrid
                    className={`h-3.5 w-3.5 shrink-0 ${
                      activeView === "OVERVIEW"
                        ? "text-emerald-400"
                        : "text-slate-400 dark:text-slate-500"
                    }`}
                  />
                  <span>Desk Overview</span>
                </button>

                {/* 2. Broker ▾ Dropdown Tab */}
                <div ref={brokerMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setBrokerMenuOpen((prev) => !prev);
                      setToolsOpen(false);
                      setAccountOpen(false);
                      setSubsetMenuOpen(false);
                    }}
                    aria-expanded={brokerMenuOpen}
                    aria-haspopup="menu"
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                      activeView === "BROKER"
                        ? "bg-slate-900 text-white shadow-sm dark:bg-slate-800 dark:text-white"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100"
                    }`}
                  >
                    {activeView === "BROKER" ? (
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${activeBrokerTheme.dotBg}`}
                      />
                    ) : (
                      <Briefcase className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                    )}
                    <span>
                      {activeView === "BROKER"
                        ? `Broker: ${selectedBroker}`
                        : "Broker"}
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                        brokerMenuOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {brokerMenuOpen && (
                    <div
                      role="menu"
                      className="absolute left-0 top-[calc(100%+8px)] z-50 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900 sm:w-80"
                    >
                      <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Select Broker Workspace
                      </div>

                      <div className="space-y-1">
                        {brokerStats.map((s) => {
                          const theme = BROKER_THEMES[s.broker.broker_name];
                          const isCurrent =
                            activeView === "BROKER" &&
                            selectedBroker === s.broker.broker_name;

                          return (
                            <button
                              key={s.broker.id}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setBrokerMenuOpen(false);
                                onSelectBrokerWorkspace(s.broker.broker_name);
                              }}
                              className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition ${
                                isCurrent
                                  ? "bg-emerald-50 text-slate-950 dark:bg-emerald-500/15 dark:text-white"
                                  : "text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-white"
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
                                    {s.broker.is_primary && (
                                      <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0 text-[9px] font-semibold uppercase tracking-wider text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300">
                                        Primary
                                      </span>
                                    )}
                                  </div>
                                  <div className="font-num tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                                    {s.tradeCount} trade
                                    {s.tradeCount === 1 ? "" : "s"} · {s.winDays}W/
                                    {s.lossDays}L
                                  </div>
                                </div>
                              </div>

                              <span className="font-num tabular-nums shrink-0 text-xs font-semibold text-slate-900 dark:text-white">
                                {formatINR(s.currentBalance)}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="mt-1.5 border-t border-slate-100 pt-1.5 dark:border-slate-800">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setBrokerMenuOpen(false);
                            onViewChange("OVERVIEW");
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium text-emerald-700 transition hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-500/15"
                        >
                          <span>All Brokers Overview</span>
                          <LayoutGrid className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. Calendar */}
                <button
                  type="button"
                  onClick={() => {
                    setBrokerMenuOpen(false);
                    onViewChange("CALENDAR");
                  }}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    activeView === "CALENDAR"
                      ? "bg-slate-900 text-white shadow-sm dark:bg-slate-800 dark:text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100"
                  }`}
                >
                  <Calendar
                    className={`h-3.5 w-3.5 shrink-0 ${
                      activeView === "CALENDAR"
                        ? "text-emerald-400"
                        : "text-slate-400 dark:text-slate-500"
                    }`}
                  />
                  <span>Calendar</span>
                </button>

                {/* 4. Analytics */}
                <button
                  type="button"
                  onClick={() => {
                    setBrokerMenuOpen(false);
                    onViewChange("ANALYTICS");
                  }}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    activeView === "ANALYTICS"
                      ? "bg-slate-900 text-white shadow-sm dark:bg-slate-800 dark:text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100"
                  }`}
                >
                  <BarChart3
                    className={`h-3.5 w-3.5 shrink-0 ${
                      activeView === "ANALYTICS"
                        ? "text-emerald-400"
                        : "text-slate-400 dark:text-slate-500"
                    }`}
                  />
                  <span>Analytics</span>
                </button>

                {/* 5. Ledger */}
                <button
                  type="button"
                  onClick={() => {
                    setBrokerMenuOpen(false);
                    onViewChange("LEDGER");
                  }}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                    activeView === "LEDGER"
                      ? "bg-slate-900 text-white shadow-sm dark:bg-slate-800 dark:text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100"
                  }`}
                >
                  <ListOrdered
                    className={`h-3.5 w-3.5 shrink-0 ${
                      activeView === "LEDGER"
                        ? "text-emerald-400"
                        : "text-slate-400 dark:text-slate-500"
                    }`}
                  />
                  <span>Ledger</span>
                </button>
              </nav>
            )}
          </div>

          {/* Right Group: Interactive Broker Filter Pills + Select Brokers Multi-Select Popover */}
          <div className="flex items-center gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto no-scrollbar rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700/80 dark:bg-slate-900 xl:flex-none">
              <button
                type="button"
                onClick={() => onFilterChange("ALL")}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  activeFilter === "ALL"
                    ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-slate-400 dark:bg-slate-500" />
                <span>
                  {isCustomSubset
                    ? `Selected (${selectedBrokerSubset.length})`
                    : "All Brokers"}
                </span>
              </button>

              {brokerStats.map((s) => {
                const broker = s.broker.broker_name;
                const active = activeFilter === broker;
                const theme = BROKER_THEMES[broker];
                const isPrimary = s.broker.is_primary;

                return (
                  <button
                    key={s.broker.id}
                    type="button"
                    onClick={() => onFilterChange(active ? "ALL" : broker)}
                    title={
                      isPrimary
                        ? `${broker} (Primary · ${s.tradeCount} trades)`
                        : `${broker} (${s.tradeCount} trades)`
                    }
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? broker === "Groww"
                          ? "bg-emerald-600 text-white shadow-sm dark:bg-emerald-500/20 dark:text-emerald-300"
                          : "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${theme.dotBg} ${
                        isPrimary ? "ring-2 ring-emerald-400/40" : ""
                      }`}
                    />
                    <span>{broker}</span>
                    {s.tradeCount > 0 && (
                      <span
                        className={`font-num tabular-nums rounded px-1 text-[10px] ${
                          active
                            ? "bg-black/15 text-current dark:bg-white/10"
                            : "bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        {s.tradeCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Compact Multi-Select Subset Popover Button */}
            <div ref={subsetMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSubsetMenuOpen((prev) => !prev);
                  setToolsOpen(false);
                  setAccountOpen(false);
                  setBrokerMenuOpen(false);
                }}
                aria-expanded={subsetMenuOpen}
                title="Compare a custom subset of brokers"
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  isCustomSubset
                    ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Select Brokers</span>
              </button>

              {subsetMenuOpen && (
                <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-60 rounded-xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex items-center justify-between px-2 py-1">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Compare Subset
                    </span>
                    <button
                      type="button"
                      onClick={onResetSubsetAll}
                      className="text-[11px] font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      All 4
                    </button>
                  </div>

                  <div className="mt-1 space-y-1">
                    {BROKER_ORDER.map((broker) => {
                      const checked = selectedBrokerSubset.includes(broker);
                      const theme = BROKER_THEMES[broker];
                      const disableUncheck =
                        checked && selectedBrokerSubset.length <= 1;

                      return (
                        <button
                          key={broker}
                          type="button"
                          disabled={disableUncheck}
                          onClick={() => onToggleSubsetBroker(broker)}
                          className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition ${
                            checked
                              ? "bg-emerald-50/70 text-slate-900 dark:bg-emerald-500/15 dark:text-white"
                              : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                          } disabled:cursor-not-allowed disabled:opacity-60`}
                        >
                          <span className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 rounded-full ${theme.dotBg}`}
                            />
                            <span>{broker}</span>
                          </span>
                          <span
                            className={`flex h-4 w-4 items-center justify-center rounded border ${
                              checked
                                ? "border-emerald-500 bg-emerald-500 text-white dark:text-slate-950"
                                : "border-slate-300 dark:border-slate-600"
                            }`}
                          >
                            {checked && <Check className="h-3 w-3 stroke-[3]" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
