import { useMemo } from "react";
import { ChevronLeft, ChevronRight, Share2 } from "lucide-react";
import {
  BROKER_ORDER,
  type BrokerFilter,
  type BrokerName,
  type DailyCellSummary,
} from "../types/trading";
import { formatINR, getTodayIST } from "../utils/formatters";
import { isWeekendISO, lookupPreloadedHoliday } from "../utils/nseHolidays";

interface TradingCalendarProps {
  year: number;
  month: number;
  onMonthChange: (year: number, month: number) => void;
  dailyMap: Map<string, DailyCellSummary>;
  activeFilter: BrokerFilter;
  availableBrokers?: BrokerName[];
  onBrokerFilterChange?: (filter: BrokerFilter) => void;
  selectedDate: string | null;
  onSelectDate: (isoDate: string) => void;
  onSharePnlCard?: () => void;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function formatMobileCellPnl(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1000) {
    return formatINR(value, { showSign: true, compact: true });
  }
  return formatINR(value, { showSign: true, decimals: 0 });
}

export function TradingCalendar({
  year,
  month,
  onMonthChange,
  dailyMap,
  activeFilter,
  availableBrokers,
  onBrokerFilterChange,
  selectedDate,
  onSelectDate,
  onSharePnlCard,
}: TradingCalendarProps) {
  const dropdownBrokers = availableBrokers ?? BROKER_ORDER;
  const todayIST = getTodayIST();

  const { cells, monthLabel, monthNetPnl, monthTradeDays, monthWinDays } =
    useMemo(() => {
      const firstDay = new Date(Date.UTC(year, month, 1));
      const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      const startOffset = (firstDay.getUTCDay() + 6) % 7;

      const list: (string | null)[] = [];
      for (let i = 0; i < startOffset; i++) list.push(null);
      for (let d = 1; d <= daysInMonth; d++) {
        const iso = `${year}-${String(month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        list.push(iso);
      }
      while (list.length % 7 !== 0) list.push(null);

      let netSum = 0;
      let tradeDays = 0;
      let winDays = 0;
      for (const iso of list) {
        if (!iso) continue;
        const summary = dailyMap.get(iso);
        if (summary && summary.tradeCount > 0) {
          netSum += summary.netPnl;
          tradeDays += 1;
          if (summary.netPnl > 0) winDays += 1;
        }
      }

      const label = firstDay.toLocaleDateString("en-IN", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });

      return {
        cells: list,
        monthLabel: label,
        monthNetPnl: netSum,
        monthTradeDays: tradeDays,
        monthWinDays: winDays,
      };
    }, [year, month, dailyMap]);

  const handlePrev = () => {
    if (month === 0) onMonthChange(year - 1, 11);
    else onMonthChange(year, month - 1);
  };

  const handleNext = () => {
    if (month === 11) onMonthChange(year + 1, 0);
    else onMonthChange(year, month + 1);
  };

  const handleToday = () => {
    const [y, m] = todayIST.split("-").map(Number);
    onMonthChange(y, m - 1);
  };

  return (
    <section className="rounded-2xl border border-slate-200/75 bg-white p-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-[#1F2937] dark:bg-[#111827] sm:p-5">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 dark:border-slate-700/60 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white sm:text-base">
            {monthLabel}
          </h2>
          {onBrokerFilterChange ? (
            <select
              value={activeFilter}
              onChange={(e) =>
                onBrokerFilterChange(e.target.value as BrokerFilter)
              }
              aria-label="Filter calendar by broker"
              className="rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-200"
            >
              <option value="ALL">Broker: All Brokers</option>
              {dropdownBrokers.map((b) => (
                <option key={b} value={b}>
                  Broker: {b}
                </option>
              ))}
            </select>
          ) : (
            <span className="rounded-md border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-800 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100">
              {activeFilter === "ALL" ? "All Brokers" : activeFilter}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950/60">
            <span className="text-slate-500 dark:text-slate-400">Month Net</span>
            <span
              className={`font-num tabular-nums font-semibold ${
                monthNetPnl > 0
                  ? "text-emerald-600 dark:text-emerald-400"
                  : monthNetPnl < 0
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-slate-600 dark:text-slate-300"
              }`}
            >
              {formatINR(monthNetPnl, { showSign: true })}
            </span>
            <span className="font-num tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
              ({monthWinDays}/{monthTradeDays}W)
            </span>
          </div>

          {onSharePnlCard && (
            <button
              type="button"
              onClick={onSharePnlCard}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
            >
              <Share2 className="h-3.5 w-3.5" />
              <span>Share P&amp;L Card</span>
            </button>
          )}

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handlePrev}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-50 hover:text-slate-950 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700"
              aria-label="Previous Month"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleToday}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 hover:text-slate-950 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Today
            </button>
            <button
              type="button"
              onClick={handleNext}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-50 hover:text-slate-950 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-700"
              aria-label="Next Month"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Compact Legend */}
      <div className="mt-3.5 flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-emerald-500 dark:bg-[#00D09C]" />
          Profit
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-red-500" />
          Loss
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm bg-amber-500 dark:bg-amber-400" />
          Market Holiday
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-indigo-500 dark:bg-indigo-400" />
          Capital Flow
        </span>
      </div>

      {/* Weekday Headers */}
      <div className="mt-3 grid grid-cols-7 gap-0.5 text-center font-num text-[10px] font-semibold uppercase tracking-wider text-slate-500 sm:gap-1.5">
        {WEEKDAYS.map((w) => (
          <div key={w} className="truncate py-1">
            <span className="sm:hidden">{w.slice(0, 1)}</span>
            <span className="hidden sm:inline">{w}</span>
          </div>
        ))}
      </div>

      {/* Day Grid */}
      <div className="grid grid-cols-7 gap-0.5 sm:gap-1.5">
        {cells.map((iso, idx) => {
          if (!iso) {
            return (
              <div
                key={`empty-${idx}`}
                className="min-h-[48px] rounded-lg bg-slate-50/70 dark:bg-[#0B0E14]/40 sm:min-h-[84px]"
              />
            );
          }

          const dayNum = Number(iso.slice(8, 10));
          const summary = dailyMap.get(iso);
          const weekend = isWeekendISO(iso);
          const preloadedHoliday = lookupPreloadedHoliday(iso);
          const isHoliday = summary?.isHoliday ?? Boolean(preloadedHoliday);
          const holidayName = summary?.holidayName ?? preloadedHoliday;
          const hasTrades = (summary?.tradeCount ?? 0) > 0;
          const hasCapFlow = summary?.hasCapitalFlow ?? false;
          const netPnl = summary?.netPnl ?? 0;
          const isToday = iso === todayIST;
          const isSelected = iso === selectedDate;

          let cellStyle =
            "border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-[#191E28] dark:bg-[#0B0E14] dark:hover:border-[#2C3445]";
          if (hasTrades && netPnl > 0) {
            cellStyle =
              "border-emerald-300 bg-emerald-50 hover:border-emerald-400 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/[0.08] dark:hover:border-[#00D09C]/65";
          } else if (hasTrades && netPnl < 0) {
            cellStyle =
              "border-red-300 bg-red-50 hover:border-red-400 dark:border-red-500/35 dark:bg-red-500/[0.08] dark:hover:border-red-400/65";
          } else if (isHoliday) {
            cellStyle =
              "border-amber-300 bg-amber-50 hover:border-amber-400 dark:border-amber-500/35 dark:bg-amber-500/[0.08] dark:hover:border-amber-400/65";
          } else if (weekend) {
            cellStyle =
              "border-slate-100 bg-slate-100/60 text-slate-400 hover:border-slate-200 dark:border-[#151922] dark:bg-[#0C0F14]/60 dark:text-slate-600 dark:hover:border-[#242A37]";
          }

          return (
            <button
              key={iso}
              type="button"
              onClick={() => onSelectDate(iso)}
              className={`group relative flex min-h-[48px] flex-col justify-between overflow-hidden rounded-lg border p-1 text-left transition active:scale-[0.97] sm:min-h-[84px] sm:p-2 ${cellStyle} ${
                isSelected
                  ? "ring-2 ring-emerald-500 dark:ring-1 dark:ring-[#00D09C]"
                  : ""
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`font-num inline-flex h-4 w-4 items-center justify-center rounded text-[11px] font-semibold sm:h-5 sm:w-5 sm:text-xs ${
                    isToday
                      ? "bg-emerald-600 text-white dark:bg-[#00D09C] dark:text-[#06120E]"
                      : weekend
                      ? "text-slate-400 dark:text-slate-600"
                      : "text-slate-700 dark:text-slate-300"
                  }`}
                >
                  {dayNum}
                </span>

                <div className="flex items-center gap-1">
                  {hasCapFlow && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-indigo-500 dark:bg-indigo-400"
                      title={`Capital flow: +${formatINR(summary?.deposits ?? 0, { decimals: 0 })} / -${formatINR(summary?.withdrawals ?? 0, { decimals: 0 })}`}
                    />
                  )}
                  {hasTrades && (
                    <span className="font-num hidden text-[10px] text-slate-500 sm:inline">
                      {summary?.tradeCount}T
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-0.5 w-full min-w-0 sm:mt-1">
                {hasTrades ? (
                  <>
                    <p
                      className={`font-num truncate text-[10px] font-bold leading-tight sm:hidden ${
                        netPnl > 0
                          ? "text-emerald-700 dark:text-[#00D09C]"
                          : netPnl < 0
                          ? "text-red-600 dark:text-red-400"
                          : "text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {formatMobileCellPnl(netPnl)}
                    </p>
                    <p
                      className={`font-num hidden truncate text-xs font-bold leading-tight sm:block ${
                        netPnl > 0
                          ? "text-emerald-700 dark:text-[#00D09C]"
                          : netPnl < 0
                          ? "text-red-600 dark:text-red-400"
                          : "text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {formatINR(netPnl, {
                        showSign: true,
                        compact: Math.abs(netPnl) >= 100000,
                      })}
                    </p>
                  </>
                ) : isHoliday ? (
                  <>
                    <span className="inline-block max-w-full truncate rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-semibold leading-tight text-amber-800 dark:text-amber-300 sm:hidden">
                      Holiday
                    </span>
                    <p className="hidden line-clamp-2 text-[10px] font-semibold leading-tight text-amber-700 dark:text-amber-300 sm:block">
                      {holidayName || "Holiday"}
                    </p>
                  </>
                ) : hasCapFlow ? (
                  <p className="font-num truncate text-[9px] font-medium leading-tight text-indigo-600 dark:text-indigo-300 sm:text-[10px]">
                    {(summary?.deposits ?? 0) > 0
                      ? `+${formatINR(summary?.deposits ?? 0, { compact: true })}`
                      : `-${formatINR(summary?.withdrawals ?? 0, { compact: true })}`}
                  </p>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
