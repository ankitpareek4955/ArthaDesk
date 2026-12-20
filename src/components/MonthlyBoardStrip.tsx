import { Award, CalendarRange, TrendingDown, TrendingUp } from "lucide-react";
import { formatDateIN, formatINR } from "../utils/formatters";
import type { MonthlyBoardSummary } from "../utils/timeframeBoards";

interface MonthlyBoardStripProps {
  summary: MonthlyBoardSummary;
  onSelectWeek: (weekStartISO: string) => void;
}

export function MonthlyBoardStrip({
  summary,
  onSelectWeek,
}: MonthlyBoardStripProps) {
  const maxAbsWeek = Math.max(
    1,
    ...summary.weeks.map((w) => Math.abs(w.netWonAfterTax)),
  );

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700/60 dark:bg-[#0f172a]/90 dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-700/60">
        <div className="flex items-center gap-2">
          <CalendarRange className="h-4 w-4 text-emerald-600 dark:text-[#00D09C]" />
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Monthly Board · {summary.monthLabel}
            </h3>
            <p className="text-[11px] text-slate-500">
              Week-by-week after-tax breakdown · click any week to drill into its Weekly Board
            </p>
          </div>
        </div>

        <span className="font-num rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-amber-700 dark:border-[#222835] dark:bg-[#0B0E14] dark:text-amber-300">
          Month Charges: -{formatINR(summary.totalChargesPaid)}
        </span>
      </div>

      {/* Week-by-Week Grid (Week 1 to Week 5/6) */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
        {summary.weeks.map((week) => {
          const isProfit = week.netWonAfterTax > 0;
          const isLoss = week.netWonAfterTax < 0;
          const barWidth =
            week.netWonAfterTax === 0
              ? 0
              : Math.max(8, Math.round((Math.abs(week.netWonAfterTax) / maxAbsWeek) * 100));

          return (
            <button
              key={week.weekNumber}
              type="button"
              onClick={() => onSelectWeek(week.weekStartISO)}
              className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left transition hover:border-emerald-400 hover:bg-white dark:border-[#1E2430] dark:bg-[#0B0E14] dark:hover:border-[#00D09C]/50 dark:hover:bg-[#111621]"
            >
              <div>
                <div className="flex items-center justify-between gap-1">
                  <span className="font-num text-[11px] font-bold uppercase tracking-wider text-slate-800 group-hover:text-emerald-700 dark:text-slate-200 dark:group-hover:text-[#00D09C]">
                    Week {week.weekNumber}
                  </span>
                  <span className="font-num text-[10px] text-slate-500">
                    {week.tradeCount}T · {week.winDays}W/{week.lossDays}L
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {week.rangeLabel}
                </p>
              </div>

              <div className="mt-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-num tabular-nums inline-flex rounded px-1.5 py-0.5 text-xs font-bold ${
                      isProfit
                        ? "border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                        : isLoss
                        ? "border border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                        : "border border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-300"
                    }`}
                  >
                    {formatINR(week.netWonAfterTax, { showSign: true })}
                  </span>
                  <span className="font-num text-[10px] text-amber-700 dark:text-amber-300/80">
                    {week.chargesPaid > 0 ? `-${formatINR(week.chargesPaid, { decimals: 0 })}` : "₹0"}
                  </span>
                </div>

                <div className="h-1 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#1A202C]">
                  <div
                    className={`h-full rounded-full transition-all ${
                      isProfit
                        ? "bg-emerald-500 dark:bg-[#00D09C]"
                        : isLoss
                        ? "bg-red-500"
                        : "bg-slate-400"
                    }`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Compact Monthly Highlights Strip */}
      <div className="grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-3 text-xs dark:border-[#1A1F29] sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-[#1B202C] dark:bg-[#0B0E14]">
          <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
            <TrendingUp className="h-3 w-3 text-emerald-500" /> Best Day
          </span>
          {summary.bestDay ? (
            <p className="font-num mt-0.5 font-semibold text-emerald-600 dark:text-[#00D09C]">
              {formatINR(summary.bestDay.netPnl, { showSign: true })}{" "}
              <span className="text-[10px] font-normal text-slate-500">
                ({formatDateIN(summary.bestDay.date).slice(0, 6)})
              </span>
            </p>
          ) : (
            <p className="font-num mt-0.5 text-slate-400">—</p>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-[#1B202C] dark:bg-[#0B0E14]">
          <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
            <TrendingDown className="h-3 w-3 text-red-500" /> Worst Day
          </span>
          {summary.worstDay ? (
            <p
              className={`font-num mt-0.5 font-semibold ${
                summary.worstDay.netPnl < 0
                  ? "text-red-600 dark:text-red-400"
                  : "text-emerald-600 dark:text-[#00D09C]"
              }`}
            >
              {formatINR(summary.worstDay.netPnl, { showSign: true })}{" "}
              <span className="text-[10px] font-normal text-slate-500">
                ({formatDateIN(summary.worstDay.date).slice(0, 6)})
              </span>
            </p>
          ) : (
            <p className="font-num mt-0.5 text-slate-400">—</p>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-[#1B202C] dark:bg-[#0B0E14]">
          <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-slate-500">
            <Award className="h-3 w-3 text-indigo-500" /> Top Strategy
          </span>
          {summary.bestStrategy ? (
            <p className="mt-0.5 truncate font-semibold text-indigo-600 dark:text-indigo-300">
              {summary.bestStrategy.name}{" "}
              <span className="font-num text-[10px]">
                ({formatINR(summary.bestStrategy.netPnl, { showSign: true, decimals: 0 })})
              </span>
            </p>
          ) : (
            <p className="font-num mt-0.5 text-slate-400">—</p>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-[#1B202C] dark:bg-[#0B0E14]">
          <span className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
            Taxes &amp; Charges Paid
          </span>
          <p className="font-num mt-0.5 font-semibold text-amber-700 dark:text-amber-300">
            -{formatINR(summary.totalChargesPaid)}
          </p>
        </div>
      </div>
    </section>
  );
}
