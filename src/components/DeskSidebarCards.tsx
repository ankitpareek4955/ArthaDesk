import {
  Activity,
  ArrowDownUp,
  Calculator,
  Camera,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  Mic,
  Plus,
  Share2,
  ShieldCheck,
  Sliders,
  Zap,
} from "lucide-react";
import type {
  BrokerFilter,
  KpiSummary,
  RiskRulesConfig,
} from "../types/trading";
import { formatINR, formatPct } from "../utils/formatters";
import { ProLockBadge } from "./ProLockBadge";

interface DeskSidebarCardsProps {
  kpi: KpiSummary;
  activeFilter: BrokerFilter;
  periodBadgeLabel: string;
  todayNetPnl: number;
  todayTradeCount: number;
  riskRules: RiskRulesConfig;
  isKillSwitchActive: boolean;
  onOpenQuickTrade: () => void;
  onOpenSyncReport: () => void;
  onOpenSyncOcr: () => void;
  onOpenCapital: () => void;
  onOpenLotCalc: () => void;
  onOpenTaxReport: () => void;
  onOpenShareCard: () => void;
  onOpenRiskRules: () => void;
  onOpenFeeProfiles?: () => void;
  onJumpToMlProof: () => void;
  isProActive?: boolean;
  onRequirePro?: (
    triggerFeature?: string,
    triggerDescription?: string,
  ) => void;
}

/**
 * Minimalist right-column cards (Groww-inspired):
 * 1) Your Desk Status / Empty State card
 * 2) Clean hairline-divided Tools & Features list
 */
export function DeskSidebarCards({
  kpi,
  activeFilter,
  periodBadgeLabel,
  todayNetPnl,
  todayTradeCount,
  riskRules,
  isKillSwitchActive,
  onOpenQuickTrade,
  onOpenSyncReport,
  onOpenSyncOcr,
  onOpenCapital,
  onOpenLotCalc,
  onOpenTaxReport,
  onOpenShareCard,
  onOpenRiskRules,
  onOpenFeeProfiles,
  onJumpToMlProof,
  isProActive = true,
  onRequirePro,
}: DeskSidebarCardsProps) {
  const hasTrades = kpi.tradeCount > 0;
  const isProfit = kpi.netTradingPnl >= 0;
  const lossLimitPct =
    riskRules.enabled && riskRules.maxDailyLoss > 0 && todayNetPnl < 0
      ? Math.min(100, (Math.abs(todayNetPnl) / riskRules.maxDailyLoss) * 100)
      : 0;

  const toolItems: {
    id: string;
    label: string;
    sub: string;
    icon: typeof FileSpreadsheet;
    tintClass: string;
    isPro?: boolean;
    proFeature?: string;
    onClick: () => void;
  }[] = [
    {
      id: "tool-import",
      label: "Import CSV / Excel",
      sub: "Groww, Zerodha, Upstox & Angel One",
      icon: FileSpreadsheet,
      tintClass: "bg-emerald-500/10 text-[#00B386]",
      isPro: true,
      proFeature: "Unlock Broker Sync & Auto-Import",
      onClick: onOpenSyncReport,
    },
    {
      id: "tool-ocr",
      label: "OCR Screenshot Sync",
      sub: "Auto-extract dark & light broker P&L",
      icon: Camera,
      tintClass: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
      isPro: true,
      proFeature: "Unlock OCR Screenshot Sync",
      onClick: onOpenSyncOcr,
    },
    {
      id: "tool-voice",
      label: "Voice Log Trade",
      sub: "Speak contract, lots, entry & exit",
      icon: Mic,
      tintClass: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
      isPro: true,
      proFeature: "Unlock Voice-to-Log Trade",
      onClick: onOpenQuickTrade,
    },
    {
      id: "tool-proof",
      label: "Polygon Proof Verify",
      sub: "Zero-PII Merkle integrity anchor",
      icon: ShieldCheck,
      tintClass: "bg-emerald-500/10 text-[#00B386]",
      isPro: true,
      proFeature: "Unlock Verified Proof",
      onClick: onJumpToMlProof,
    },
    {
      id: "tool-ml",
      label: "ML Tilt Risk Scan",
      sub: "Post-trade behavioral risk score",
      icon: Activity,
      tintClass: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
      onClick: onJumpToMlProof,
    },
    {
      id: "tool-calc",
      label: "Lot Size & Risk Calc",
      sub: "Indian taxes & breakeven points",
      icon: Calculator,
      tintClass: "bg-teal-500/10 text-[#00B386]",
      onClick: onOpenLotCalc,
    },
    {
      id: "tool-capital",
      label: "Deposit / Withdrawal",
      sub: "Track capital flow cleanly",
      icon: ArrowDownUp,
      tintClass: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
      onClick: onOpenCapital,
    },
    {
      id: "tool-tax",
      label: "Export CA Tax Report",
      sub: "ITR-3 turnover & charges PDF/CSV",
      icon: FileText,
      tintClass: "bg-slate-500/10 text-[#6B7280] dark:text-slate-300",
      isPro: true,
      proFeature: "Unlock CA Tax Report",
      onClick: onOpenTaxReport,
    },
    {
      id: "tool-share",
      label: "Share P&L Card",
      sub: "PNG summary with privacy mode",
      icon: Share2,
      tintClass: "bg-emerald-500/10 text-[#00B386]",
      onClick: onOpenShareCard,
    },
    ...(onOpenFeeProfiles
      ? [
          {
            id: "tool-fees",
            label: "Broker Fee Profiles",
            sub: "Editable statutory rates & dates",
            icon: Sliders,
            tintClass: "bg-teal-500/10 text-[#00B386]",
            isPro: true,
            proFeature: "Unlock Broker Fee Profiles",
            onClick: onOpenFeeProfiles,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-5">
      {/* 1. Your Desk Status / Quick Equity Summary Card */}
      <div className="rounded-2xl border border-[#E5E7EB] bg-white p-5 transition-colors duration-200 dark:border-white/[0.08] dark:bg-[#151B23]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#111827] dark:text-slate-100">
              Your Desk Status
            </h3>
            <p className="text-[11px] text-[#6B7280] dark:text-[#8B949E]">
              {activeFilter === "ALL" ? "All Brokers" : activeFilter} ·{" "}
              {periodBadgeLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenRiskRules}
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition active:scale-[0.98] ${
              isKillSwitchActive
                ? "border-[#EB5B3C]/40 bg-[#EB5B3C]/10 text-[#EB5B3C] dark:text-[#F26D5B]"
                : "border-[#E5E7EB] bg-[#F7F9FB] text-[#6B7280] hover:text-[#111827] dark:border-white/[0.08] dark:bg-[#0D1117] dark:text-[#8B949E] dark:hover:text-white"
            }`}
          >
            {isKillSwitchActive ? "Guard Breached" : "Risk Guard ON"}
          </button>
        </div>

        {!hasTrades ? (
          <div className="mt-4 flex flex-col items-center rounded-xl border border-dashed border-[#E5E7EB] bg-[#F7F9FB]/70 px-4 py-6 text-center dark:border-white/[0.08] dark:bg-[#0D1117]/60">
            {/* Minimal clean empty-state SVG */}
            <svg
              viewBox="0 0 64 48"
              className="h-12 w-16 text-[#00B386]"
              fill="none"
              aria-hidden="true"
            >
              <rect
                x="6"
                y="6"
                width="52"
                height="36"
                rx="8"
                className="stroke-[#E5E7EB] dark:stroke-white/[0.14]"
                strokeWidth="1.75"
              />
              <path
                d="M16 31L26 22L34 27L47 15"
                stroke="#00B386"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="47" cy="15" r="3" fill="#00B386" />
            </svg>
            <p className="mt-3 text-xs font-medium leading-relaxed text-[#6B7280] dark:text-[#8B949E]">
              No trades logged for this filter yet — log or import to see analytics.
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onOpenQuickTrade}
                className="inline-flex items-center gap-1 rounded-full bg-[#00B386] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#009e77] active:scale-[0.98]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Log Trade</span>
              </button>
              <button
                type="button"
                onClick={onOpenSyncReport}
                className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#111827] transition hover:bg-[#F7F9FB] active:scale-[0.98] dark:border-white/[0.1] dark:bg-[#151B23] dark:text-slate-100 dark:hover:bg-white/[0.06]"
              >
                <Zap className="h-3.5 w-3.5 text-[#00B386]" />
                <span>Import</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] p-3.5 dark:border-white/[0.06] dark:bg-[#0D1117]">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-medium text-[#6B7280] dark:text-[#8B949E]">
                  Net Won After Taxes
                </span>
                <span className="font-num tabular-nums text-xs font-medium text-[#6B7280] dark:text-[#8B949E]">
                  {formatPct(kpi.roiPct)} ROI
                </span>
              </div>
              <p
                className={`font-num tabular-nums mt-1 text-xl font-semibold tracking-tight ${
                  isProfit
                    ? "text-[#00B386]"
                    : "text-[#EB5B3C] dark:text-[#F26D5B]"
                }`}
              >
                {formatINR(kpi.netTradingPnl, { showSign: true })}
              </p>
              <div className="mt-2.5 flex items-center justify-between border-t border-[#E5E7EB] pt-2 text-[11px] dark:border-white/[0.06]">
                <span className="text-[#6B7280] dark:text-[#8B949E]">
                  {kpi.tradeCount} trade{kpi.tradeCount === 1 ? "" : "s"} ·{" "}
                  {kpi.winDays}W / {kpi.lossDays}L
                </span>
                <span className="font-num tabular-nums font-medium text-[#111827] dark:text-slate-200">
                  {kpi.winRatePct.toFixed(1)}% Win
                </span>
              </div>
            </div>

            {/* Primary Quick Actions */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onOpenQuickTrade}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#00B386] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#009e77] active:scale-[0.98]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Log Trade</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!isProActive && onRequirePro) {
                    onRequirePro("Unlock CA Tax Report");
                    return;
                  }
                  onOpenTaxReport();
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] px-3 py-2 text-xs font-semibold text-[#111827] transition hover:border-[#00B386]/45 dark:border-white/[0.1] dark:bg-[#0D1117] dark:text-slate-100"
              >
                <FileText className="h-3.5 w-3.5 text-[#00B386]" />
                <span>CA Tax Report</span>
                {!isProActive && <ProLockBadge compact />}
              </button>
            </div>

            {/* Today's Risk Progress */}
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#6B7280] dark:text-[#8B949E]">
                  Today ({todayTradeCount}/{riskRules.maxTradesPerDay || "∞"} trades)
                </span>
                <span
                  className={`font-num tabular-nums font-semibold ${
                    todayNetPnl > 0
                      ? "text-[#00B386]"
                      : todayNetPnl < 0
                      ? "text-[#EB5B3C] dark:text-[#F26D5B]"
                      : "text-[#6B7280] dark:text-[#8B949E]"
                  }`}
                >
                  {formatINR(todayNetPnl, { showSign: true })}
                </span>
              </div>
              {riskRules.enabled && riskRules.maxDailyLoss > 0 && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F7F9FB] dark:bg-white/[0.06]">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      lossLimitPct >= 80
                        ? "bg-[#EB5B3C]"
                        : "bg-[#00B386]"
                    }`}
                    style={{ width: `${Math.max(4, lossLimitPct)}%` }}
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 2. Tools & Features Card */}
      <div className="rounded-2xl border border-[#E5E7EB] bg-white dark:border-white/[0.08] dark:bg-[#151B23]">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-3.5 dark:border-white/[0.08]">
          <h3 className="font-display text-sm font-semibold text-[#111827] dark:text-slate-100">
            Tools &amp; Features
          </h3>
          <span className="text-[11px] font-medium text-[#6B7280] dark:text-[#8B949E]">
            Quick Launch
          </span>
        </div>

        <div className="divide-y divide-[#E5E7EB] dark:divide-white/[0.08]">
          {toolItems.map((tool) => {
            const Icon = tool.icon;
            const locked = Boolean(tool.isPro) && !isProActive && Boolean(onRequirePro);
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => {
                  if (locked && onRequirePro) {
                    onRequirePro(tool.proFeature ?? "Upgrade to ArthaDesk Pro");
                    return;
                  }
                  tool.onClick();
                }}
                className="group flex w-full items-center justify-between gap-3 px-5 py-3 text-left transition hover:bg-[#F7F9FB] active:scale-[0.99] dark:hover:bg-white/[0.03]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${tool.tintClass}`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-xs font-semibold text-[#111827] dark:text-slate-100">
                        {tool.label}
                      </p>
                      {locked && <ProLockBadge compact />}
                    </div>
                    <p className="truncate text-[11px] text-[#6B7280] dark:text-[#8B949E]">
                      {tool.sub}
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#6B7280] transition-transform group-hover:translate-x-0.5 dark:text-[#8B949E]" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
