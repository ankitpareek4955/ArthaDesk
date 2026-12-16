import {
  ArrowDownUp,
  BarChart3,
  Calculator,
  Calendar,
  Download,
  Hammer,
  LayoutGrid,
  ListOrdered,
  LogIn,
  LogOut,
  Moon,
  Plus,
  ShieldAlert,
  Sun,
  TrendingUp,
  Zap,
} from "lucide-react";
import type { User } from "@supabase/supabase-js";
import { useTheme } from "../context/ThemeContext";
import type { WorkspaceMode } from "../hooks/useTradeLedger";
import type { BrokerFilter, BrokerName } from "../types/trading";
import { BROKER_THEMES } from "../utils/formatters";

export type WorkspaceView = "OVERVIEW" | "CALENDAR" | "ANALYTICS" | "LEDGER";

interface HeaderBarProps {
  activeFilter: BrokerFilter;
  onFilterChange: (filter: BrokerFilter) => void;
  activeView: WorkspaceView;
  onViewChange: (view: WorkspaceView) => void;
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
  hammerFxEnabled: boolean;
  onToggleHammerFx: () => void;
  onOpenLotCalc: () => void;
  onOpenRiskRules: () => void;
  isKillSwitchActive: boolean;
}

const FILTER_TABS: { id: BrokerFilter; label: string; isPrimary?: boolean }[] = [
  { id: "Groww", label: "Groww", isPrimary: true },
  { id: "ALL", label: "All Brokers" },
  { id: "Upstox", label: "Upstox" },
  { id: "Angel One", label: "Angel One" },
  { id: "Zerodha", label: "Zerodha" },
];

const VIEW_TABS: {
  id: WorkspaceView;
  label: string;
  mobileLabel: string;
  icon: typeof LayoutGrid;
}[] = [
  { id: "OVERVIEW", label: "Desk Overview", mobileLabel: "Overview", icon: LayoutGrid },
  { id: "CALENDAR", label: "Calendar", mobileLabel: "Calendar", icon: Calendar },
  { id: "ANALYTICS", label: "Analytics", mobileLabel: "Analytics", icon: BarChart3 },
  { id: "LEDGER", label: "Ledger", mobileLabel: "Ledger", icon: ListOrdered },
];

export function HeaderBar({
  activeFilter,
  onFilterChange,
  activeView,
  onViewChange,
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
  hammerFxEnabled,
  onToggleHammerFx,
  onOpenLotCalc,
  onOpenRiskRules,
  isKillSwitchActive,
}: HeaderBarProps) {
  const { isDark, toggleTheme } = useTheme();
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
  const userTooltip = fullName
    ? `${fullName} (${user?.email ?? ""})`
    : user?.email ?? "Guest Demo Session";

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md dark:border-[#1B202B] dark:bg-[#090B0F]/95">
      <div className="mx-auto max-w-[1440px] px-3 sm:px-6">
        {/* Row 1: Brand + Quick Actions + Theme Toggle + Account */}
        <div className="flex h-14 items-center justify-between gap-2 sm:gap-3">
          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={onBackToLanding}
              className="flex shrink-0 items-center gap-2 text-left transition hover:opacity-85 sm:gap-3"
              title="Return to ArthaDesk Landing"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-50 text-emerald-600 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#00D09C]">
                <TrendingUp className="h-4 w-4" />
              </div>
              <div className="flex items-center gap-2">
                <span className="font-display whitespace-nowrap text-sm tracking-tight text-slate-900 dark:text-white sm:text-base">
                  <strong className="font-bold">ARTHA</strong>
                  <span className="font-light text-slate-600 dark:text-slate-300">
                    DESK
                  </span>
                </span>
              </div>
            </button>

            {/* Workspace Switcher: My Real Desk vs Demo Preview */}
            <div className="hidden items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 sm:flex dark:border-[#1E2430] dark:bg-[#0D1017]">
              <button
                type="button"
                onClick={() => onWorkspaceModeChange("REAL")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  workspaceMode === "REAL" && user
                    ? "bg-white text-slate-900 shadow-sm dark:bg-[#181D27] dark:text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    workspaceMode === "REAL" && user
                      ? "bg-emerald-500 dark:bg-[#00D09C]"
                      : "bg-slate-400 dark:bg-slate-600"
                  }`}
                />
                <span>My Real Desk</span>
              </button>
              <button
                type="button"
                onClick={() => onWorkspaceModeChange("DEMO")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  workspaceMode === "DEMO" || !user
                    ? "bg-white text-amber-700 shadow-sm dark:bg-[#181D27] dark:text-amber-300"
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

          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <button
              onClick={onOpenSyncGroww}
              className="hidden shrink-0 items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100 dark:border-[#00D09C]/30 dark:bg-[#00D09C]/10 dark:text-[#00D09C] dark:hover:bg-[#00D09C]/20 sm:inline-flex"
              title="Free Multi-Broker Sync via Excel/CSV, Screenshot OCR, or 10-Second Snapshot"
            >
              <Zap className="h-3.5 w-3.5" />
              <span>Sync Brokers (Free)</span>
            </button>

            <button
              onClick={onOpenQuickTrade}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 dark:bg-[#00D09C] dark:text-[#06120E] dark:hover:bg-[#19DFAD] sm:gap-1.5 sm:px-3"
            >
              <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
              <span className="hidden sm:inline">Log Trade</span>
              <span className="sm:hidden">Log</span>
            </button>

            <button
              onClick={onOpenCapitalModal}
              className="hidden items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/12 dark:text-indigo-300 dark:hover:bg-indigo-500/20 md:inline-flex"
            >
              <ArrowDownUp className="h-3.5 w-3.5" />
              <span>Deposit / Out</span>
            </button>

            <button
              onClick={onOpenLotCalc}
              className="hidden items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/10 dark:text-indigo-300 dark:hover:bg-indigo-500/20 md:inline-flex"
              title="Pre-Trade Indian F&O Lot Size & Breakeven Calculator"
            >
              <Calculator className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Lot &amp; Risk Calc</span>
            </button>

            <button
              onClick={onOpenRiskRules}
              className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition md:inline-flex ${
                isKillSwitchActive
                  ? "animate-pulse border-red-400 bg-red-600 text-white hover:bg-red-500 dark:border-red-500 dark:bg-red-600"
                  : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:text-slate-950 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-300 dark:hover:border-[#323A4C] dark:hover:text-white"
              }`}
              title="Daily Loss Limit & Overtrading Risk Rules"
            >
              <ShieldAlert
                className={`h-3.5 w-3.5 ${
                  isKillSwitchActive
                    ? "text-white"
                    : "text-red-500 dark:text-red-400"
                }`}
              />
              <span className="hidden xl:inline">Risk Rules</span>
            </button>

            <button
              onClick={onOpenImportModal}
              className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:text-slate-950 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-300 dark:hover:border-[#323A4C] dark:hover:text-white md:inline-flex"
              title="Import Reports & Backup"
            >
              <Download className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              <span className="hidden lg:inline">Import / Backup</span>
            </button>

            {/* Hammer FX Toggle */}
            <button
              type="button"
              onClick={onToggleHammerFx}
              aria-pressed={hammerFxEnabled}
              aria-label={
                hammerFxEnabled ? "Disable Hammer FX" : "Enable Hammer FX"
              }
              title={
                hammerFxEnabled
                  ? "Hammer & Red Buzzer FX: ON (Click to disable)"
                  : "Hammer & Red Buzzer FX: OFF (Click to enable)"
              }
              className={`hidden h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition md:inline-flex ${
                hammerFxEnabled
                  ? "border-red-300 bg-red-50 text-red-700 hover:border-red-400 dark:border-red-500/35 dark:bg-red-500/10 dark:text-red-300 dark:hover:border-red-400/50"
                  : "border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-700 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-400 dark:hover:border-[#323A4C] dark:hover:text-slate-200"
              }`}
            >
              <Hammer
                className={`h-3.5 w-3.5 ${
                  hammerFxEnabled
                    ? "text-red-500 dark:text-red-400"
                    : "text-slate-400 dark:text-slate-500"
                }`}
              />
              <span className="hidden lg:inline">Hammer FX</span>
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  hammerFxEnabled
                    ? "bg-red-500 dark:bg-red-400"
                    : "bg-slate-300 dark:bg-slate-600"
                }`}
              />
            </button>

            {/* Sun / Moon Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:text-slate-900 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-300 dark:hover:border-[#323A4C] dark:hover:text-white"
            >
              {isDark ? (
                <Sun className="h-4 w-4 text-amber-300" />
              ) : (
                <Moon className="h-4 w-4 text-slate-700" />
              )}
            </button>

            <div className="ml-0.5 flex shrink-0 items-center gap-1.5 border-l border-slate-200 pl-2 dark:border-[#1C212C] sm:pl-2.5">
              <div
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md font-num text-[11px] font-semibold ${
                  isDemoMode
                    ? "border border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                    : "border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-[#00D09C]/30 dark:bg-[#00D09C]/10 dark:text-[#00D09C]"
                }`}
                title={userTooltip}
              >
                {userInitial}
              </div>

              {!user ? (
                <button
                  onClick={onOpenAuthScreen}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 transition hover:border-emerald-400 hover:text-slate-950 dark:border-[#242A37] dark:bg-[#131720] dark:text-slate-200 dark:hover:border-[#00D09C]/40 dark:hover:text-white sm:px-2.5"
                >
                  <LogIn className="h-3.5 w-3.5 text-emerald-600 dark:text-[#00D09C]" />
                  <span>Sign In</span>
                </button>
              ) : (
                <button
                  onClick={onSignOut}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-700 transition hover:text-slate-950 dark:border-[#242A37] dark:bg-[#131720] dark:text-slate-300 dark:hover:text-white sm:px-2.5"
                  title={`Signed in as ${user?.email}`}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Workspace Switcher + Scrollable Quick Tools (< md screens) */}
        <div className="space-y-1.5 border-t border-slate-100 py-1.5 md:hidden dark:border-[#161B24]">
          <div className="grid w-full grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 sm:hidden dark:border-[#1E2430] dark:bg-[#0D1017]">
            <button
              type="button"
              onClick={() => onWorkspaceModeChange("REAL")}
              className={`rounded-md py-1 text-xs font-medium transition ${
                workspaceMode === "REAL" && user
                  ? "bg-white text-slate-900 shadow-sm dark:bg-[#181D27] dark:text-white"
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
                  ? "bg-white text-amber-700 shadow-sm dark:bg-[#181D27] dark:text-amber-300"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              Demo Preview
            </button>
          </div>

          <div className="-mx-3 flex items-center gap-2 overflow-x-auto no-scrollbar px-3 py-1.5 sm:mx-0 sm:px-0">
            <button
              type="button"
              onClick={onOpenSyncGroww}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:border-[#00D09C]/30 dark:bg-[#00D09C]/10 dark:text-[#00D09C] sm:hidden"
            >
              <Zap className="h-3 w-3" />
              <span>Sync Brokers</span>
            </button>
            <button
              type="button"
              onClick={onOpenCapitalModal}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 dark:border-indigo-500/35 dark:bg-indigo-500/12 dark:text-indigo-300"
            >
              <ArrowDownUp className="h-3 w-3" />
              <span>Deposit / Out</span>
            </button>
            <button
              type="button"
              onClick={onOpenLotCalc}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 dark:border-indigo-500/35 dark:bg-indigo-500/10 dark:text-indigo-300"
            >
              <Calculator className="h-3 w-3" />
              <span>Lot Calc</span>
            </button>
            <button
              type="button"
              onClick={onOpenRiskRules}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                isKillSwitchActive
                  ? "border-red-400 bg-red-600 text-white"
                  : "border-slate-200 bg-white text-slate-700 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-300"
              }`}
            >
              <ShieldAlert className="h-3 w-3" />
              <span>Risk Rules</span>
            </button>
            <button
              type="button"
              onClick={onOpenImportModal}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-300"
            >
              <Download className="h-3 w-3" />
              <span>Import / Backup</span>
            </button>
            <button
              type="button"
              onClick={onToggleHammerFx}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                hammerFxEnabled
                  ? "border-red-300 bg-red-50 text-red-700 dark:border-red-500/35 dark:bg-red-500/10 dark:text-red-300"
                  : "border-slate-200 bg-white text-slate-500 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-400"
              }`}
            >
              <Hammer className="h-3 w-3" />
              <span>Hammer FX</span>
            </button>
          </div>
        </div>

        {/* Row 2: View Navigation + Global Broker Switcher (Groww First) */}
        <div className="flex flex-col justify-between gap-2 border-t border-slate-100 py-2 dark:border-[#161B24] lg:flex-row lg:items-center">
          <nav className="grid grid-cols-4 gap-1 sm:flex sm:items-center sm:gap-1">
            {VIEW_TABS.map((v) => {
              const Icon = v.icon;
              const active = activeView === v.id;
              return (
                <button
                  key={v.id}
                  onClick={() => onViewChange(v.id)}
                  className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-md px-1.5 py-1.5 text-[11px] font-medium transition sm:shrink-0 sm:justify-start sm:gap-1.5 sm:px-2.5 sm:text-xs ${
                    active
                      ? "bg-slate-900 text-white dark:bg-[#181D27] dark:text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#12161F] dark:hover:text-slate-200"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 shrink-0 ${
                      active
                        ? "text-emerald-400 dark:text-[#00D09C]"
                        : "text-slate-400 dark:text-slate-500"
                    }`}
                  />
                  <span className="truncate sm:hidden">{v.mobileLabel}</span>
                  <span className="hidden sm:inline">{v.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar rounded-lg border border-slate-200 bg-slate-100 p-0.5 pb-1 dark:border-[#1B202B] dark:bg-[#0D1017] sm:gap-1 sm:pb-0.5">
            {FILTER_TABS.map((tab) => {
              const active = activeFilter === tab.id;
              const theme =
                tab.id !== "ALL" ? BROKER_THEMES[tab.id as BrokerName] : null;

              return (
                <button
                  key={tab.id}
                  onClick={() => onFilterChange(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? tab.id === "Groww"
                        ? "bg-emerald-600 text-white shadow-sm dark:bg-[#00D09C]/15 dark:text-[#00D09C]"
                        : "bg-white text-slate-900 shadow-sm dark:bg-[#1B212D] dark:text-white"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  {theme ? (
                    <span className={`h-1.5 w-1.5 rounded-full ${theme.dotBg}`} />
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                  )}
                  <span>{tab.label}</span>
                  {tab.isPrimary && (
                    <span
                      className={`rounded px-1 text-[9px] font-bold uppercase ${
                        active
                          ? "bg-white/20 text-white dark:bg-[#00D09C]/20 dark:text-[#00D09C]"
                          : "bg-emerald-100 text-emerald-700 dark:bg-[#00D09C]/20 dark:text-[#00D09C]"
                      }`}
                    >
                      Primary
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </header>
  );
}
