import {
  ArrowRight,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  FileSpreadsheet,
  FileText,
  Lightbulb,
  Plus,
  ShieldCheck,
  Sliders,
  Target,
} from "lucide-react";
import { ProLockBadge } from "./ProLockBadge";

export interface GetStartedChecklistProps {
  tradeCount: number;
  hasTaggedStrategy: boolean;
  hasReviewedWeakest: boolean;
  hasSavedFeeProfile: boolean;
  hasTaxOrProofAction: boolean;
  hasProAccess: boolean;
  onLogTrade: () => void;
  onSyncBroker: () => void;
  onOpenLedger: () => void;
  onReviewWeakest: () => void;
  onOpenFeeProfiles: () => void;
  onOpenTaxReport: () => void;
  onOpenMlProof: () => void;
}

export function GetStartedChecklist({
  tradeCount,
  hasTaggedStrategy,
  hasReviewedWeakest,
  hasSavedFeeProfile,
  hasTaxOrProofAction,
  hasProAccess,
  onLogTrade,
  onSyncBroker,
  onOpenLedger,
  onReviewWeakest,
  onOpenFeeProfiles,
  onOpenTaxReport,
  onOpenMlProof,
}: GetStartedChecklistProps) {
  const steps = [
    {
      id: "first-trade",
      title: "Import or log your first trade",
      description:
        tradeCount > 0
          ? `${tradeCount} trade${tradeCount === 1 ? "" : "s"} recorded in your active desk.`
          : "Start by manually logging your first F&O / Equity trade or syncing a broker statement.",
      done: tradeCount > 0,
      icon: Plus,
      primaryLabel: "Log Trade",
      onPrimary: onLogTrade,
      secondaryLabel: "Sync Statement",
      secondaryLocked: !hasProAccess,
      onSecondary: onSyncBroker,
    },
    {
      id: "tag-strategy",
      title: "Tag a strategy on your trades",
      description:
        hasTaggedStrategy
          ? "Strategy tagging active — setups now rank automatically on your Overview."
          : "Attach setups like ORB Breakout, VWAP Rejection, or custom strategies inside Ledger.",
      done: hasTaggedStrategy,
      icon: Target,
      primaryLabel: "Open Ledger",
      onPrimary: onOpenLedger,
    },
    {
      id: "review-weakest",
      title: "Review your weakest setup & leaks",
      description:
        hasReviewedWeakest
          ? "Discipline review completed — keep tracking mistake cost trends weekly."
          : "Inspect losing setups, FOMO/overtrading tags, and biggest drawdown leaks in Analytics.",
      done: hasReviewedWeakest,
      icon: ClipboardCheck,
      primaryLabel: "Review Analytics",
      onPrimary: onReviewWeakest,
    },
    {
      id: "fee-profile",
      title: "Set broker statutory fee profile",
      description:
        hasSavedFeeProfile
          ? "Custom statutory fee profile configured."
          : "Verify brokerage, STT, exchange transaction, SEBI, stamp duty, and GST rates per broker.",
      done: hasSavedFeeProfile,
      icon: Sliders,
      primaryLabel: "Fee Profiles",
      primaryLocked: !hasProAccess,
      onPrimary: onOpenFeeProfiles,
    },
    {
      id: "export-proof",
      title: "Export CA tax report or verify proof",
      description:
        hasTaxOrProofAction
          ? "Report export or integrity proof step completed."
          : "Prepare your ITR-3 F&O turnover schedule or anchor a zero-PII Polygon Merkle proof.",
      done: hasTaxOrProofAction,
      icon: ShieldCheck,
      primaryLabel: "CA Tax Report",
      primaryLocked: !hasProAccess,
      onPrimary: onOpenTaxReport,
      secondaryLabel: "ML & Proof",
      secondaryLocked: !hasProAccess,
      onSecondary: onOpenMlProof,
    },
  ];

  const completed = steps.filter((s) => s.done).length;
  const pct = Math.round((completed / steps.length) * 100);

  return (
    <div className="space-y-5">
      {/* Progress Overview Card */}
      <div className="rounded-2xl border border-slate-200/75 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-[#1F2937] dark:bg-[#111827]">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
              <Lightbulb className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Trading Desk Assessment Checklist
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Computed live from your active workspace state — complete all 5 steps for a full trading audit.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="font-num tabular-nums text-2xl font-bold text-slate-900 dark:text-white">
                {completed}/{steps.length}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {pct}% Complete
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-blue-600 via-blue-500 to-emerald-500 transition-all duration-300"
            style={{ width: `${Math.max(4, pct)}%` }}
          />
        </div>
      </div>

      {/* Step Cards */}
      <div className="space-y-3">
        {steps.map((step, idx) => {
          const StepIcon = step.icon;
          return (
            <div
              key={step.id}
              className={`flex flex-col justify-between gap-4 rounded-2xl border p-5 transition-all duration-150 sm:flex-row sm:items-center ${
                step.done
                  ? "border-emerald-200/80 bg-emerald-50/40 dark:border-emerald-500/25 dark:bg-emerald-500/[0.04]"
                  : "border-slate-200/75 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-slate-300 dark:border-[#1F2937] dark:bg-[#111827] dark:hover:border-slate-700"
              }`}
            >
              <div className="flex items-start gap-3.5">
                {step.done ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
                ) : (
                  <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-300 dark:text-slate-600" />
                )}

                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-num text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      Step {idx + 1}
                    </span>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {step.title}
                    </h3>
                    {step.done && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                        Done
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {step.description}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2 pl-8 sm:pl-0">
                <button
                  type="button"
                  onClick={step.onPrimary}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                    step.done
                      ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      : "bg-blue-600 text-white hover:bg-blue-700"
                  }`}
                >
                  <StepIcon className="h-3.5 w-3.5" />
                  <span>{step.primaryLabel}</span>
                  {step.primaryLocked && <ProLockBadge compact />}
                  {!step.primaryLocked && <ArrowRight className="h-3 w-3" />}
                </button>

                {step.secondaryLabel && step.onSecondary && (
                  <button
                    type="button"
                    onClick={step.onSecondary}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {step.id === "first-trade" ? (
                      <FileSpreadsheet className="h-3.5 w-3.5 text-slate-500" />
                    ) : (
                      <FileText className="h-3.5 w-3.5 text-slate-500" />
                    )}
                    <span>{step.secondaryLabel}</span>
                    {step.secondaryLocked && <ProLockBadge compact />}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
