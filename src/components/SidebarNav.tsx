import { useEffect } from "react";
import type { User } from "@supabase/supabase-js";
import {
  BarChart3,
  Bot,
  Calendar,
  Camera,
  ClipboardCheck,
  Crown,
  FileSpreadsheet,
  FileText,
  Layers,
  Lightbulb,
  Mic,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  TrendingUp,
  X,
  Zap,
} from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import { ProLockBadge } from "./ProLockBadge";

export type SidebarPageId =
  | "OVERVIEW"
  | "BROKERS"
  | "CHARTS"
  | "CALENDAR"
  | "ANALYTICS"
  | "ML_PROOF"
  | "LEDGER"
  | "GET_STARTED"
  | "BROKER_FOCUS";

interface SidebarNavProps {
  activePage: SidebarPageId;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNavigatePage: (page: SidebarPageId) => void;
  onBackToLanding?: () => void;
  // Quick tools
  onOpenImportCsv: () => void;
  onOpenOcrSync: () => void;
  onOpenVoiceLog: () => void;
  onOpenTaxReport: () => void;
  onOpenArthaChat: () => void;
  // Support / Account
  onOpenProPass: () => void;
  onOpenSettings: () => void;
  onOpenProfileOverview: () => void;
  onOpenUpgradePill: () => void;
  // User & entitlement state
  user: User | null;
  isDemoMode: boolean;
  hasProAccess: boolean;
  isProBillingActive: boolean;
  checklistDoneCount: number;
  checklistTotalCount: number;
}

const PRIMARY_ITEMS: {
  id: Exclude<SidebarPageId, "GET_STARTED" | "BROKER_FOCUS">;
  label: string;
  icon: typeof TrendingUp;
}[] = [
  { id: "OVERVIEW", label: "Overview", icon: TrendingUp },
  { id: "BROKERS", label: "Brokers", icon: Layers },
  { id: "CHARTS", label: "Charts", icon: BarChart3 },
  { id: "CALENDAR", label: "Calendar", icon: Calendar },
  { id: "ANALYTICS", label: "Analytics", icon: Zap },
  { id: "ML_PROOF", label: "ML & Proof", icon: ShieldCheck },
  { id: "LEDGER", label: "Ledger", icon: ClipboardCheck },
];

export function SidebarNav({
  activePage,
  mobileOpen,
  onCloseMobile,
  onNavigatePage,
  onBackToLanding,
  onOpenImportCsv,
  onOpenOcrSync,
  onOpenVoiceLog,
  onOpenTaxReport,
  onOpenArthaChat,
  onOpenProPass,
  onOpenSettings,
  onOpenProfileOverview,
  onOpenUpgradePill,
  user,
  isDemoMode,
  hasProAccess,
  isProBillingActive,
  checklistDoneCount,
  checklistTotalCount,
}: SidebarNavProps) {
  const { isDark, toggleTheme } = useTheme();

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseMobile();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const metaName =
    typeof user?.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.trim()
      : "";
  const displayName =
    metaName || user?.email?.split("@")[0] || (isDemoMode ? "Guest Demo" : "Trader");
  const displayEmail = user?.email || (isDemoMode ? "Demo Preview Desk" : "Not signed in");
  const avatarUrl =
    typeof user?.user_metadata?.avatar_url === "string"
      ? user.user_metadata.avatar_url
      : typeof user?.user_metadata?.picture === "string"
      ? user.user_metadata.picture
      : null;

  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "AD";

  const quickTools = [
    {
      id: "tool-csv",
      label: "Import CSV / Excel",
      icon: FileSpreadsheet,
      locked: !hasProAccess,
      onClick: onOpenImportCsv,
    },
    {
      id: "tool-ocr",
      label: "OCR Screenshot Sync",
      icon: Camera,
      locked: !hasProAccess,
      onClick: onOpenOcrSync,
    },
    {
      id: "tool-voice",
      label: "Voice Log Trade",
      icon: Mic,
      locked: !hasProAccess,
      onClick: onOpenVoiceLog,
    },
    {
      id: "tool-tax",
      label: "CA Tax Report",
      icon: FileText,
      locked: !hasProAccess,
      onClick: onOpenTaxReport,
    },
    {
      id: "tool-chat",
      label: "ArthaChat",
      icon: Bot,
      locked: !hasProAccess,
      onClick: onOpenArthaChat,
    },
  ];

  const railContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6 overflow-y-auto no-scrollbar pr-0.5">
        {/* Brand Header */}
        <div className="flex items-center justify-between px-2 pt-1">
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              if (onBackToLanding) onBackToLanding();
              else onNavigatePage("OVERVIEW");
            }}
            className="flex items-center gap-2.5 text-left transition-opacity hover:opacity-85"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-blue-500 text-white shadow-sm shadow-blue-600/20">
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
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
            <div className="leading-tight">
              <span className="font-display block text-[15px] font-bold tracking-tight text-slate-900 dark:text-white">
                Artha<span className="font-normal text-slate-500 dark:text-slate-400">Desk</span>
              </span>
              <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Trading Report
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 lg:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Primary Navigation */}
        <nav aria-label="Primary navigation" className="space-y-1">
          {PRIMARY_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              activePage === item.id ||
              (item.id === "BROKERS" && activePage === "BROKER_FOCUS");
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onNavigatePage(item.id);
                }}
                className={`group flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-[13px] transition-all duration-150 ${
                  isActive
                    ? "bg-blue-50 font-medium text-blue-600 dark:bg-blue-500/15 dark:text-blue-400"
                    : "font-normal text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100"
                }`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                      isActive
                        ? "text-blue-600 dark:text-blue-400"
                        : "text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300"
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === "ML_PROOF" && !hasProAccess && (
                  <ProLockBadge compact />
                )}
              </button>
            );
          })}
        </nav>

        {/* Quick Tools */}
        <div className="space-y-1 border-t border-slate-100 pt-4 dark:border-slate-800">
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Quick Tools
          </p>
          {quickTools.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => {
                  onCloseMobile();
                  tool.onClick();
                }}
                className="group flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-[13px] font-normal text-slate-600 transition-all duration-150 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Icon className="h-[17px] w-[17px] shrink-0 text-slate-400 transition-colors group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300" />
                  <span className="truncate">{tool.label}</span>
                </span>
                {tool.locked && <ProLockBadge compact />}
              </button>
            );
          })}
        </div>

        {/* Support */}
        <div className="space-y-1 border-t border-slate-100 pt-4 dark:border-slate-800">
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Support
          </p>

          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onNavigatePage("GET_STARTED");
            }}
            className={`group flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-[13px] transition-all duration-150 ${
              activePage === "GET_STARTED"
                ? "bg-blue-50 font-medium text-blue-600 dark:bg-blue-500/15 dark:text-blue-400"
                : "font-normal text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100"
            }`}
          >
            <span className="flex min-w-0 items-center gap-3">
              <Lightbulb
                className={`h-[17px] w-[17px] shrink-0 ${
                  activePage === "GET_STARTED"
                    ? "text-blue-600 dark:text-blue-400"
                    : "text-slate-400 group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300"
                }`}
              />
              <span className="truncate">Get Started</span>
            </span>
            <span className="font-num tabular-nums rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {checklistDoneCount}/{checklistTotalCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onOpenProPass();
            }}
            className="group flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-[13px] font-normal text-slate-600 transition-all duration-150 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100"
          >
            <span className="flex min-w-0 items-center gap-3">
              <Crown className="h-[17px] w-[17px] shrink-0 text-amber-500" />
              <span className="truncate">Pro Pass</span>
            </span>
            <span
              className={`font-num rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                isProBillingActive || isDemoMode
                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                  : "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
              }`}
            >
              {isProBillingActive ? "PRO" : isDemoMode ? "DEMO" : "₹149"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onOpenSettings();
            }}
            className="group flex w-full items-center gap-3 rounded-xl px-3 py-2 text-[13px] font-normal text-slate-600 transition-all duration-150 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100"
          >
            <Settings className="h-[17px] w-[17px] shrink-0 text-slate-400 transition-colors group-hover:text-slate-600 dark:text-slate-500 dark:group-hover:text-slate-300" />
            <span className="truncate">Settings</span>
          </button>
        </div>
      </div>

      {/* Bottom Anchored Profile Card */}
      <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-100 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-slate-900/70">
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onOpenProfileOverview();
            }}
            className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
          >
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={displayName}
                className="h-9 w-9 shrink-0 rounded-full border border-slate-200 object-cover dark:border-slate-700"
              />
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-900 font-num text-xs font-semibold text-white dark:bg-blue-500/20 dark:text-blue-300">
                {initials}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                {displayName}
              </p>
              <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                {displayEmail}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
            title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-600 transition hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-300 dark:hover:text-white"
          >
            {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            if (isProBillingActive) onOpenProPass();
            else onOpenUpgradePill();
          }}
          className={`mt-2 flex w-full items-center justify-between rounded-xl border px-3 py-1.5 text-[11px] font-semibold transition ${
            isProBillingActive
              ? "border-emerald-200/80 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
              : "border-amber-200/80 bg-amber-50/80 text-amber-800 hover:bg-amber-100/70 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
          }`}
        >
          <span>
            {isProBillingActive
              ? "ArthaDesk Pro Active"
              : isDemoMode
              ? "Demo Mode · All Unlocked"
              : "Upgrade to Pro Pass"}
          </span>
          <span className="font-num rounded-md bg-white/80 px-1.5 py-0.5 text-[10px] dark:bg-slate-900/60">
            {isProBillingActive ? "PRO" : "₹149"}
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Floating White Rail */}
      <aside
        aria-label="Workspace sidebar"
        className="sticky top-5 hidden h-[calc(100vh-2.5rem)] w-64 shrink-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-colors duration-200 dark:border-[#1F2937] dark:bg-[#111827] lg:block"
      >
        {railContent}
      </aside>

      {/* Mobile Slide-Over Drawer (< lg) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[70] flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            className="safe-top-pad safe-bottom-pad relative z-10 flex h-full w-72 max-w-[85vw] flex-col overflow-hidden rounded-r-2xl border-r border-slate-200 bg-white shadow-2xl dark:border-[#1F2937] dark:bg-[#111827]"
          >
            {railContent}
          </aside>
        </div>
      )}
    </>
  );
}
