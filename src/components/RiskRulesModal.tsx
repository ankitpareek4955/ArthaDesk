import { useEffect, useState } from "react";
import { AlertOctagon, CheckCircle2, ShieldAlert, X } from "lucide-react";
import type { RiskRulesConfig } from "../types/trading";
import { formatINR } from "../utils/formatters";
import { triggerHammerBuzzerAlert } from "./HammerBuzzerOverlay";

interface RiskRulesModalProps {
  isOpen: boolean;
  onClose: () => void;
  rules: RiskRulesConfig;
  onSaveRules: (next: RiskRulesConfig) => void;
  todayNetPnl: number;
  todayTradeCount: number;
  isKillSwitchActive: boolean;
  breachReasons: string[];
}

export function RiskRulesModal({
  isOpen,
  onClose,
  rules,
  onSaveRules,
  todayNetPnl,
  todayTradeCount,
  isKillSwitchActive,
  breachReasons,
}: RiskRulesModalProps) {
  const [enabled, setEnabled] = useState(rules.enabled);
  const [maxDailyLoss, setMaxDailyLoss] = useState(String(rules.maxDailyLoss));
  const [maxTradesPerDay, setMaxTradesPerDay] = useState(
    String(rules.maxTradesPerDay),
  );

  useEffect(() => {
    if (!isOpen) return;
    setEnabled(rules.enabled);
    setMaxDailyLoss(String(rules.maxDailyLoss));
    setMaxTradesPerDay(String(rules.maxTradesPerDay));
  }, [isOpen, rules]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lossVal = Math.max(0, Number(maxDailyLoss) || 0);
    const tradesVal = Math.max(0, Math.round(Number(maxTradesPerDay) || 0));
    onSaveRules({
      enabled,
      maxDailyLoss: lossVal,
      maxTradesPerDay: tradesVal,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm dark:bg-black/75 sm:p-4">
      <div className="flex max-h-[88vh] w-[calc(100vw-24px)] max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#1C212C] dark:bg-[#0B0E14] sm:w-full">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-[#1A1F29] sm:px-5 sm:py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 dark:border-red-500/35 dark:bg-red-500/10 dark:text-red-400">
              <ShieldAlert className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Risk Rules &amp; Daily Kill-Switch
              </h2>
              <p className="text-[11px] text-slate-500">
                Guardrails saved per user · triggers Hammer &amp; Red Buzzer on breach
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-500 hover:text-slate-900 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-400 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto p-4 sm:p-6">
          {/* Today's Live Status */}
          <div
            className={`rounded-xl border p-3.5 text-xs ${
              isKillSwitchActive
                ? "border-red-300 bg-red-50 text-red-800 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-200"
                : "border-slate-200 bg-slate-50 text-slate-700 dark:border-[#1C212C] dark:bg-[#10131A] dark:text-slate-300"
            }`}
          >
            <div className="flex items-center justify-between font-medium">
              <span className="inline-flex items-center gap-1.5">
                <AlertOctagon
                  className={`h-3.5 w-3.5 ${
                    isKillSwitchActive
                      ? "text-red-600 dark:text-red-400"
                      : "text-emerald-600 dark:text-[#00D09C]"
                  }`}
                />
                Today&apos;s Real Desk Exposure
              </span>
              <span className="font-num">
                {todayTradeCount} Trade{todayTradeCount === 1 ? "" : "s"} ·{" "}
                <strong
                  className={
                    todayNetPnl >= 0
                      ? "text-emerald-600 dark:text-[#00D09C]"
                      : "text-red-600 dark:text-red-400"
                  }
                >
                  {formatINR(todayNetPnl, { showSign: true })}
                </strong>
              </span>
            </div>
            {isKillSwitchActive && breachReasons.length > 0 && (
              <p className="mt-1.5 text-[11px] font-medium text-red-700 dark:text-red-300">
                Breach: {breachReasons.join(" · ")}
              </p>
            )}
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-[#1C212C] dark:bg-[#10131A]">
            <span className="font-medium text-slate-800 dark:text-slate-200">
              Enable Daily Kill-Switch Protection
            </span>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-red-600 focus:ring-red-500 dark:border-slate-600 dark:bg-[#090B0F]"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Max Daily Loss (₹)
              </label>
              <input
                type="number"
                min="0"
                step="50"
                value={maxDailyLoss}
                onChange={(e) => setMaxDailyLoss(e.target.value)}
                placeholder="1500"
                className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-red-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
              />
              <p className="mt-1 text-[10px] text-slate-500">
                Triggers when today&apos;s loss reaches ₹{maxDailyLoss || 0} (0 = off)
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Max Trades Per Day
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={maxTradesPerDay}
                onChange={(e) => setMaxTradesPerDay(e.target.value)}
                placeholder="3"
                className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-red-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
              />
              <p className="mt-1 text-[10px] text-slate-500">
                Triggers when today&apos;s trades exceed {maxTradesPerDay || 0} (0 = off)
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => triggerHammerBuzzerAlert({ force: true })}
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 transition hover:bg-red-100 dark:border-red-500/35 dark:bg-red-500/10 dark:text-red-300 dark:hover:bg-red-500/20"
            >
              Test Kill-Switch Buzzer
            </button>

            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 dark:bg-[#00D09C] dark:text-[#06120E] dark:hover:bg-[#19DFAD]"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Save Risk Rules
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
