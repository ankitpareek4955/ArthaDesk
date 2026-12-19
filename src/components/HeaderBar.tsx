import { useEffect, useRef, useState } from "react";
import {
  ArrowDownUp,
  BarChart3,
  Briefcase,
  Calculator,
  Calendar,
  ChevronDown,
  Download,
  LayoutGrid,
  ListOrdered,
  LogIn,
  LogOut,
  Moon,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
  TrendingUp,
  Wrench,
  Zap,
} from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { useTheme } from "../context/ThemeContext";
import type { WorkspaceMode } from "../hooks/useTradeLedger";
import type { BrokerName, BrokerStats } from "../types/trading";
import { BROKER_THEMES, formatINR } from "../utils/formatters";

export type WorkspaceView =
  | "OVERVIEW"
  | "BROKER"
  | "CALENDAR"
  | "ANALYTICS"
  | "LEDGER";

interface HeaderBarProps {
  gateMode?: boolean;
  confirmedBrokersCount?: number;
  activeView: WorkspaceView;
  onViewChange: (view: WorkspaceView) => void;
  selectedBroker: BrokerName;
  brokerStats: BrokerStats[];
  onSelectBrokerWorkspace: (broker: BrokerName) => void;
  onChangeBrokers: () => void;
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
  isKillSwitchActive: boolean;
}

export function HeaderBar({
  gateMode = false,
  confirmedBrokersCount = 0,
  activeView,
  onViewChange,
  selectedBroker,
  brokerStats,
  onSelectBrokerWorkspace,
  onChangeBrokers,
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
  isKillSwitchActive,
}: HeaderBarProps) {
  const { isDark, toggleTheme } = useTheme();
  const [toolsOpen, setToolsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [brokerMenuOpen, setBrokerMenuOpen] = useState(false);
  const toolsRef = useRef<HTMLDivElement | null>(null);
  const accountRef = useRef<HTMLDivElement | null>(null);
  const brokerMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!toolsOpen && !accountOpen && !brokerMenuOpen) return;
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
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setToolsOpen(false);
        setAccountOpen(false);
        setBrokerMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [toolsOpen, accountOpen, brokerMenuOpen]);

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

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/90 bg-white/95 backdrop-blur-md dark:border-white/10 dark:bg-[#0b0f17]/95">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6">
        {/* Row 1: Clean Single-Row Brand, Workspace Switcher & Primary Actions */}
        <div className="flex h-14 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            <button
              type="button"
              onClick={onBackToLanding}
              className="flex shrink-0 items-center gap-2.5 text-left transition hover:opacity-85"
              title="Return to ArthaDesk Landing"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-50 text-emerald-600 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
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

          <div className="flex shrink-0 items-center gap-2">
            {!gateMode && (
              <>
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

                {/* Sync Brokers (Subtle Outlined Button) */}
                <button
                  type="button"
                  onClick={onOpenSyncGroww}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-950 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-700 sm:px-3"
                  title="Free Multi-Broker Sync via Excel/CSV, Screenshot OCR, or 10-Second Snapshot"
                >
                  <Zap className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="hidden sm:inline">Sync Brokers</span>
                  <span className="sm:hidden">Sync</span>
                </button>

                {/* Tools Dropdown Menu */}
                <div ref={toolsRef} className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setToolsOpen((prev) => !prev);
                      setAccountOpen(false);
                      setBrokerMenuOpen(false);
                    }}
                    aria-expanded={toolsOpen}
                    aria-haspopup="menu"
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition sm:px-3 ${
                      isKillSwitchActive
                        ? "border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-300"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-950 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-700"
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
                          <span className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300">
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
              </>
            )}

            {/* Sun / Moon Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 hover:text-slate-950 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700"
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
              className="relative border-l border-slate-200 pl-2 dark:border-slate-800"
            >
              <button
                type="button"
                onClick={() => {
                  setAccountOpen((prev) => !prev);
                  setToolsOpen(false);
                  setBrokerMenuOpen(false);
                }}
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                title={userTooltip}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-1.5 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:hover:bg-slate-700"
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
                  className="absolute right-0 top-[calc(100%+8px)] z-50 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
                >
                  <div className="border-b border-slate-100 px-3 py-2 dark:border-slate-800">
                    <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                      {displayName}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {user?.email || "Demo Preview Session"}
                    </p>
                  </div>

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

        {/* Row 2: Shown ONLY when > 1 broker is unlocked (single broker uses BrokerWorkspace header directly) */}
        {!gateMode && confirmedBrokersCount > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 py-2.5 dark:border-white/5">
            <nav className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap">
              {/* 1. Overview */}
              <button
                type="button"
                onClick={() => {
                  setBrokerMenuOpen(false);
                  onViewChange("OVERVIEW");
                }}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition sm:px-3 ${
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
                <span>Overview</span>
              </button>

              {/* 2. Broker ▾ Dropdown Tab (lists ONLY selected brokers) */}
              <div ref={brokerMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setBrokerMenuOpen((prev) => !prev);
                    setToolsOpen(false);
                    setAccountOpen(false);
                  }}
                  aria-expanded={brokerMenuOpen}
                  aria-haspopup="menu"
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition sm:px-3 ${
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
                      Chosen Brokers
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
                                    <span className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0 text-[9px] font-semibold uppercase tracking-wider text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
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
                        <span>Combined Selected</span>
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
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition sm:px-3 ${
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
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition sm:px-3 ${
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
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition sm:px-3 ${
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

            <button
              type="button"
              onClick={onChangeBrokers}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-950 dark:border-slate-700/80 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Change Brokers</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
