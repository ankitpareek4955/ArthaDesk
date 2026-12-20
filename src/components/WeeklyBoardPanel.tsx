import { CalendarDays } from "lucide-react";
import { formatDateIN, formatINR } from "../utils/formatters";
import {
  formatShortDayMonth,
  type WeeklyBoardSummary,
} from "../utils/timeframeBoards";

interface WeeklyBoardPanelProps {
  summary: WeeklyBoardSummary;
  onSelectDay: (dateISO: string) => void;
}

export function WeeklyBoardPanel({
  summary,
  onSelectDay,
}: WeeklyBoardPanelProps) {
  const isNetProfit = summary.weeklyNetPnl >= 0;

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700/60 dark:bg-[#0f172a]/90 dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
      {/* Weekly Summary Header */}
      <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-700/60 lg:flex-row lg:items-center">
        <div className="flex items-center gap-2.5">
          <CalendarDays className="h-4 w-4 text-emerald-600 dark:text-[#00D09C]" />
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Weekly Trading Board · Week {summary.weekNumber}
              </h3>
              <span className="font-num rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:border-[#232936] dark:bg-[#151922] dark:text-slate-300">
                {summary.weekRangeLabel}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              MON–FRI trading sessions · click any day card to view or log trades
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:flex lg:flex-wrap lg:items-center lg:gap-5">
          <div>
            <span className="block text-[10px] uppercase tracking-wider text-slate-500">
              Weekly Net After Tax
            </span>
            <span
              className={`font-num text-sm font-bold ${
                isNetProfit
                  ? "text-emerald-600 dark:text-[#00D09C]"
                  : "text-red-600 dark:text-red-400"
              }`}
            >
              {formatINR(summary.weeklyNetPnl, { showSign: true })}
            </span>
          </div>

          <div>
            <span className="block text-[10px] uppercase tracking-wider text-slate-500">
              Win Days
            </span>
            <span className="font-num text-xs font-semibold text-slate-800 dark:text-slate-200">
              <strong className="text-emerald-600 dark:text-[#00D09C]">
                {summary.winDays}W
              </strong>{" "}
              /{" "}
              <strong className="text-red-600 dark:text-red-400">
                {summary.lossDays}L
              </strong>
            </span>
          </div>

          <div>
            <span className="block text-[10px] uppercase tracking-wider text-slate-500">
              Margin Used
            </span>
            <span className="font-num text-xs font-semibold text-slate-800 dark:text-slate-200">
              {formatINR(summary.totalMarginUsed, { decimals: 0 })}
            </span>
          </div>

          <div>
            <span className="block text-[10px] uppercase tracking-wider text-slate-500">
              Charges Paid
            </span>
            <span className="font-num text-xs font-semibold text-amber-700 dark:text-amber-300">
              -{formatINR(summary.weeklyChargesPaid)}
            </span>
          </div>

          <div>
            <span className="block text-[10px] uppercase tracking-wider text-slate-500">
              Best / Worst Day
            </span>
            <span className="font-num text-[11px] text-slate-700 dark:text-slate-300">
              {summary.bestDay
                ? `+${formatINR(summary.bestDay.netPnl, { decimals: 0 }).replace(/^[+-]/, "")}`
                : "—"}{" "}
              /{" "}
              {summary.worstDay
                ? formatINR(summary.worstDay.netPnl, {
                    showSign: true,
                    decimals: 0,
                  })
                : "—"}
            </span>
          </div>
        </div>
      </div>

      {/* 5-Day Trading Grid (+ optional Weekend cards) */}
      <div
        className={`grid grid-cols-1 gap-2.5 sm:grid-cols-2 ${
          summary.days.length > 5 ? "lg:grid-cols-6 xl:grid-cols-7" : "lg:grid-cols-5"
        }`}
      >
        {summary.days.map((day) => {
          const isWin = day.tradeCount > 0 && day.netWonAfterTax > 0;
          const isLoss = day.tradeCount > 0 && day.netWonAfterTax < 0;
          const isHoliday = Boolean(day.holidayName);

          return (
            <button
              key={day.dateISO}
              type="button"
              onClick={() => onSelectDay(day.dateISO)}
              className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition ${
                isWin
                  ? "border-emerald-300 bg-emerald-50/70 hover:border-emerald-400 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/[0.07] dark:hover:border-[#00D09C]/65"
                  : isLoss
                  ? "border-red-300 bg-red-50/70 hover:border-red-400 dark:border-red-500/35 dark:bg-red-500/[0.07] dark:hover:border-red-400/65"
                  : isHoliday
                  ? "border-amber-300 bg-amber-50/70 hover:border-amber-400 dark:border-amber-500/35 dark:bg-amber-500/[0.06]"
                  : "border-slate-200 bg-slate-50/70 hover:border-slate-300 dark:border-[#1E2430] dark:bg-[#0B0E14] dark:hover:border-[#2C3548]"
              }`}
              title={`Open trades for ${formatDateIN(day.dateISO)}`}
            >
              <div>
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-num text-[11px] font-bold tracking-wider text-slate-800 dark:text-slate-200">
                      {day.weekdayShort}
                    </span>
                    <span className="font-num text-[11px] text-slate-500">
                      {formatShortDayMonth(day.dateISO)}
                    </span>
                  </div>

                  {day.isToday ? (
                    <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white dark:bg-[#00D09C] dark:text-[#06120E]">
                      Today
                    </span>
                  ) : day.isWeekend ? (
                    <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-slate-700 dark:bg-[#1B202C] dark:text-slate-300">
                      Wknd
                    </span>
                  ) : null}
                </div>

                {isHoliday ? (
                  <p className="mt-1.5 inline-block rounded border border-amber-300 bg-amber-100/80 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                    {day.holidayName}
                  </p>
                ) : (
                  <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-slate-500">
                    <span className="font-num">
                      {day.tradeCount} trade{day.tradeCount === 1 ? "" : "s"}
                    </span>
                    {day.topStrategy && (
                      <span className="truncate rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[9px] font-medium text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300">
                        {day.topStrategy}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-3 space-y-1 border-t border-slate-200/70 pt-2 dark:border-[#1B212E]">
                <p
                  className={`font-num text-base font-bold ${
                    isWin
                      ? "text-emerald-600 dark:text-[#00D09C]"
                      : isLoss
                      ? "text-red-600 dark:text-red-400"
                      : "text-slate-500 dark:text-slate-400"
                  }`}
                >
                  {day.tradeCount > 0
                    ? formatINR(day.netWonAfterTax, { showSign: true })
                    : isHoliday
                    ? "Market Closed"
                    : "₹0.00"}
                </p>

                <div className="font-num flex items-center justify-between text-[10px] text-slate-500">
                  <span>
                    Gross:{" "}
                    {day.tradeCount > 0
                      ? formatINR(day.grossPnl, { showSign: true, decimals: 0 })
                      : "—"}
                  </span>
                  <span className="text-amber-700 dark:text-amber-300/85">
                    {day.charges > 0 ? `-${formatINR(day.charges, { decimals: 0 })}` : "—"}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
