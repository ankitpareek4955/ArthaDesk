import type {
  BoardTimeframe,
  BrokerAccount,
  BrokerFilter,
  BrokerStats,
  DailyCellSummary,
  EnrichedLedgerEntry,
  KpiSummary,
  LedgerEntry,
} from "../types/trading";
import { getTodayIST } from "./formatters";
import { computeBrokerStats, computeKpiSummary } from "./ledgerAnalytics";
import { lookupPreloadedHoliday } from "./nseHolidays";

const round2 = (n: number) => Number((Number.isFinite(n) ? n : 0).toFixed(2));

export function parseISODateUTC(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
}

export function formatDateUTCtoISO(dt: Date): string {
  return dt.toISOString().slice(0, 10);
}

export function addDaysISO(iso: string, days: number): string {
  const dt = parseISODateUTC(iso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatDateUTCtoISO(dt);
}

/**
 * Returns Monday (YYYY-MM-DD) of the Mon-Sun week containing `isoDate`.
 */
export function getMondayOfDateISO(isoDate: string): string {
  const dt = parseISODateUTC(isoDate);
  const day = dt.getUTCDay(); // 0=Sun, 1=Mon, ... 6=Sat
  const diffToMon = (day + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - diffToMon);
  return formatDateUTCtoISO(dt);
}

export function getWeekEndISO(weekStartISO: string): string {
  return addDaysISO(weekStartISO, 6);
}

export function getISOWeekNumber(isoDate: string): number {
  const dt = parseISODateUTC(isoDate);
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  return Math.ceil(((dt.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

export function formatShortDayMonth(iso: string): string {
  const dt = parseISODateUTC(iso);
  return dt.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  });
}

export function formatWeekRangeLabel(weekStartISO: string): string {
  const endISO = getWeekEndISO(weekStartISO);
  const startDt = parseISODateUTC(weekStartISO);
  const endDt = parseISODateUTC(endISO);
  const startYear = startDt.getUTCFullYear();
  const endYear = endDt.getUTCFullYear();

  const startStr = startDt.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const endStr = endDt.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

  if (startYear !== endYear) {
    return `${startStr} ${startYear} – ${endStr} ${endYear}`;
  }
  return `${startStr} – ${endStr} ${endYear}`;
}

export function getMonthRangeInfo(year: number, month: number) {
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const mm = String(month + 1).padStart(2, "0");
  const startISO = `${year}-${mm}-01`;
  const endISO = `${year}-${mm}-${String(daysInMonth).padStart(2, "0")}`;
  const dt = new Date(Date.UTC(year, month, 1));
  const label = dt.toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const shortBadge = dt
    .toLocaleDateString("en-IN", {
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    })
    .toUpperCase();
  return { startISO, endISO, daysInMonth, label, shortBadge };
}

export interface TimeframeDateRange {
  startISO: string;
  endISO: string;
  badgeLabel: string;
  titleLabel: string;
}

export function resolveTimeframeRange(
  timeframe: BoardTimeframe,
  calYear: number,
  calMonth: number,
  weekStartISO: string,
): TimeframeDateRange | null {
  if (timeframe === "overall") return null;
  if (timeframe === "monthly") {
    const info = getMonthRangeInfo(calYear, calMonth);
    return {
      startISO: info.startISO,
      endISO: info.endISO,
      badgeLabel: info.shortBadge,
      titleLabel: info.label,
    };
  }
  const weekNum = getISOWeekNumber(weekStartISO);
  return {
    startISO: weekStartISO,
    endISO: getWeekEndISO(weekStartISO),
    badgeLabel: `WEEK ${weekNum}`,
    titleLabel: formatWeekRangeLabel(weekStartISO),
  };
}

/**
 * Computes period-scoped KPI & Broker stats while keeping live account balances
 * (Current Balance & Capital Base) accurate across the full account history.
 */
export function computeScopedBoardStats(params: {
  brokers: BrokerAccount[];
  entries: LedgerEntry[];
  activeFilter: BrokerFilter;
  timeframe: BoardTimeframe;
  calYear: number;
  calMonth: number;
  weekStartISO: string;
}): {
  kpi: KpiSummary;
  brokerStats: BrokerStats[];
  periodCapitalFlow: number;
  periodBadgeLabel: string;
  periodTitleLabel: string;
} {
  const {
    brokers,
    entries,
    activeFilter,
    timeframe,
    calYear,
    calMonth,
    weekStartISO,
  } = params;

  const range = resolveTimeframeRange(
    timeframe,
    calYear,
    calMonth,
    weekStartISO,
  );
  const overallKpi = computeKpiSummary(brokers, entries, activeFilter);
  const overallBrokers = computeBrokerStats(brokers, entries);

  if (!range) {
    return {
      kpi: overallKpi,
      brokerStats: overallBrokers,
      periodCapitalFlow: overallKpi.netDepositedCapital,
      periodBadgeLabel: "ALL TIME",
      periodTitleLabel: "All-Time Record",
    };
  }

  const inRangeEntries = entries.filter(
    (e) => e.entry_date >= range.startISO && e.entry_date <= range.endISO,
  );

  // Scoped entries for trading activity, but preserve live capital & balance baselines
  const targetBrokerIds = new Set(
    (activeFilter === "ALL"
      ? brokers
      : brokers.filter((b) => b.broker_name === activeFilter)
    ).map((b) => b.id),
  );

  let periodDeposits = 0;
  let periodWithdrawals = 0;
  for (const e of inRangeEntries) {
    if (!targetBrokerIds.has(e.broker_id)) continue;
    if (e.entry_type === "DEPOSIT") periodDeposits += Math.abs(e.net_amount);
    else if (e.entry_type === "WITHDRAWAL")
      periodWithdrawals += Math.abs(e.net_amount);
  }
  const periodCapitalFlow = round2(periodDeposits - periodWithdrawals);

  const periodKpiRaw = computeKpiSummary(brokers, inRangeEntries, activeFilter);
  const roiBase =
    overallKpi.tradingCapital > 0
      ? overallKpi.tradingCapital
      : periodKpiRaw.totalMarginUsed;

  const kpi: KpiSummary = {
    ...periodKpiRaw,
    currentTotalBalance: overallKpi.currentTotalBalance,
    tradingCapital: overallKpi.tradingCapital,
    availableFreeCash: overallKpi.availableFreeCash,
    netDepositedCapital: overallKpi.netDepositedCapital,
    roiPct:
      roiBase > 0 ? round2((periodKpiRaw.netTradingPnl / roiBase) * 100) : 0,
  };

  // Preserve each broker's live balance & capital base while scoping P&L, Charges, Win Rate & ROI %
  const periodBrokerRaw = computeBrokerStats(brokers, inRangeEntries);
  const overallById = new Map(overallBrokers.map((b) => [b.broker.id, b]));
  const brokerStats: BrokerStats[] = periodBrokerRaw.map((pb) => {
    const live = overallById.get(pb.broker.id);
    if (!live) return pb;
    const capBase =
      live.netCapital > 0 ? live.netCapital : live.depositedCapital;
    return {
      ...pb,
      depositedCapital: live.depositedCapital,
      withdrawals: live.withdrawals,
      netCapital: live.netCapital,
      currentBalance: live.currentBalance,
      marginUtilized: live.marginUtilized,
      availableCash: live.availableCash,
      roiPct: capBase > 0 ? round2((pb.netPnl / capBase) * 100) : 0,
    };
  });

  return {
    kpi,
    brokerStats,
    periodCapitalFlow,
    periodBadgeLabel: range.badgeLabel,
    periodTitleLabel: range.titleLabel,
  };
}

export interface MonthlyWeekBucket {
  weekNumber: number; // 1..5+
  weekStartISO: string; // Monday of that week (for jumping to Weekly Board)
  clipStartISO: string;
  clipEndISO: string;
  rangeLabel: string;
  tradeCount: number;
  winDays: number;
  lossDays: number;
  chargesPaid: number;
  netWonAfterTax: number;
}

export interface MonthlyBoardSummary {
  monthLabel: string;
  weeks: MonthlyWeekBucket[];
  bestDay: { date: string; netPnl: number } | null;
  worstDay: { date: string; netPnl: number } | null;
  bestStrategy: { name: string; netPnl: number } | null;
  totalChargesPaid: number;
}

export function buildMonthlyBoardSummary(
  enrichedEntries: EnrichedLedgerEntry[],
  activeFilter: BrokerFilter,
  year: number,
  month: number,
): MonthlyBoardSummary {
  const { startISO, endISO, label } = getMonthRangeInfo(year, month);

  const monthTrades = enrichedEntries.filter(
    (e) =>
      e.entry_type === "TRADE" &&
      e.entry_date >= startISO &&
      e.entry_date <= endISO &&
      (activeFilter === "ALL" || e.broker_name === activeFilter),
  );

  // Build week buckets covering 1st to last day of month (Monday-aligned)
  const weeks: MonthlyWeekBucket[] = [];
  let cursorMon = getMondayOfDateISO(startISO);
  let weekIdx = 1;

  while (cursorMon <= endISO) {
    const weekSun = getWeekEndISO(cursorMon);
    const clipStartISO = cursorMon < startISO ? startISO : cursorMon;
    const clipEndISO = weekSun > endISO ? endISO : weekSun;

    const weekTrades = monthTrades.filter(
      (t) => t.entry_date >= clipStartISO && t.entry_date <= clipEndISO,
    );

    const dayTotals = new Map<string, number>();
    let chargesPaid = 0;
    let netWonAfterTax = 0;
    for (const t of weekTrades) {
      chargesPaid += t.charges;
      netWonAfterTax += t.net_amount;
      dayTotals.set(
        t.entry_date,
        (dayTotals.get(t.entry_date) ?? 0) + t.net_amount,
      );
    }

    let winDays = 0;
    let lossDays = 0;
    for (const val of dayTotals.values()) {
      if (val > 0) winDays += 1;
      else if (val < 0) lossDays += 1;
    }

    const startLbl = formatShortDayMonth(clipStartISO);
    const endLbl = formatShortDayMonth(clipEndISO);

    weeks.push({
      weekNumber: weekIdx++,
      weekStartISO: cursorMon,
      clipStartISO,
      clipEndISO,
      rangeLabel: startLbl === endLbl ? startLbl : `${startLbl} – ${endLbl}`,
      tradeCount: weekTrades.length,
      winDays,
      lossDays,
      chargesPaid: round2(chargesPaid),
      netWonAfterTax: round2(netWonAfterTax),
    });

    cursorMon = addDaysISO(cursorMon, 7);
  }

  // Monthly Highlights
  const dayNetMap = new Map<string, number>();
  const stratNetMap = new Map<string, number>();
  let totalChargesPaid = 0;

  for (const t of monthTrades) {
    totalChargesPaid += t.charges;
    dayNetMap.set(
      t.entry_date,
      round2((dayNetMap.get(t.entry_date) ?? 0) + t.net_amount),
    );
    if (t.strategy?.trim()) {
      const k = t.strategy.trim();
      stratNetMap.set(k, round2((stratNetMap.get(k) ?? 0) + t.net_amount));
    }
  }

  let bestDay: { date: string; netPnl: number } | null = null;
  let worstDay: { date: string; netPnl: number } | null = null;
  for (const [date, netPnl] of dayNetMap.entries()) {
    if (!bestDay || netPnl > bestDay.netPnl) bestDay = { date, netPnl };
    if (!worstDay || netPnl < worstDay.netPnl) worstDay = { date, netPnl };
  }

  let bestStrategy: { name: string; netPnl: number } | null = null;
  for (const [name, netPnl] of stratNetMap.entries()) {
    if (!bestStrategy || netPnl > bestStrategy.netPnl) {
      bestStrategy = { name, netPnl };
    }
  }

  return {
    monthLabel: label,
    weeks,
    bestDay,
    worstDay,
    bestStrategy,
    totalChargesPaid: round2(totalChargesPaid),
  };
}

export interface WeeklyDayCardData {
  dateISO: string;
  weekdayShort: string; // MON, TUE, ...
  isToday: boolean;
  isWeekend: boolean;
  holidayName: string | null;
  tradeCount: number;
  grossPnl: number;
  charges: number;
  marginUsed: number;
  netWonAfterTax: number;
  topStrategy: string | null;
}

export interface WeeklyBoardSummary {
  weekStartISO: string;
  weekRangeLabel: string;
  weekNumber: number;
  days: WeeklyDayCardData[];
  weeklyNetPnl: number;
  winDays: number;
  lossDays: number;
  totalMarginUsed: number;
  weeklyChargesPaid: number;
  bestDay: { date: string; netPnl: number } | null;
  worstDay: { date: string; netPnl: number } | null;
}

const WEEKDAY_NAMES = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

export function buildWeeklyBoardSummary(
  enrichedEntries: EnrichedLedgerEntry[],
  dailyMap: Map<string, DailyCellSummary>,
  activeFilter: BrokerFilter,
  weekStartISO: string,
): WeeklyBoardSummary {
  const todayIST = getTodayIST();
  const weekEndISO = getWeekEndISO(weekStartISO);

  const weekTrades = enrichedEntries.filter(
    (e) =>
      e.entry_type === "TRADE" &&
      e.entry_date >= weekStartISO &&
      e.entry_date <= weekEndISO &&
      (activeFilter === "ALL" || e.broker_name === activeFilter),
  );

  const days: WeeklyDayCardData[] = [];
  let weeklyNetPnl = 0;
  let winDays = 0;
  let lossDays = 0;
  let totalMarginUsed = 0;
  let weeklyChargesPaid = 0;
  let bestDay: { date: string; netPnl: number } | null = null;
  let worstDay: { date: string; netPnl: number } | null = null;

  for (let offset = 0; offset < 7; offset++) {
    const dateISO = addDaysISO(weekStartISO, offset);
    const isWeekend = offset >= 5;
    const summary = dailyMap.get(dateISO);
    const holidayName =
      summary?.holidayName ?? lookupPreloadedHoliday(dateISO);

    const dayTrades = weekTrades.filter((t) => t.entry_date === dateISO);

    // Show MON-FRI always; show SAT/SUN only if trades or custom entries/holiday exist
    if (isWeekend && dayTrades.length === 0 && !summary?.hasCapitalFlow) {
      continue;
    }

    let grossPnl = 0;
    let charges = 0;
    let marginUsed = 0;
    let netWonAfterTax = 0;
    const stratMap = new Map<string, number>();

    for (const t of dayTrades) {
      grossPnl += t.gross_amount;
      charges += t.charges;
      marginUsed += Number(t.margin_used ?? 0);
      netWonAfterTax += t.net_amount;
      if (t.strategy?.trim()) {
        const s = t.strategy.trim();
        stratMap.set(s, (stratMap.get(s) ?? 0) + Math.abs(t.net_amount));
      }
    }

    let topStrategy: string | null = null;
    let topVal = -1;
    for (const [s, v] of stratMap.entries()) {
      if (v > topVal) {
        topVal = v;
        topStrategy = s;
      }
    }

    const rNet = round2(netWonAfterTax);
    const rGross = round2(grossPnl);
    const rCharges = round2(charges);
    const rMargin = round2(marginUsed);

    weeklyNetPnl += rNet;
    totalMarginUsed += rMargin;
    weeklyChargesPaid += rCharges;

    if (dayTrades.length > 0) {
      if (rNet > 0) winDays += 1;
      else if (rNet < 0) lossDays += 1;

      if (!bestDay || rNet > bestDay.netPnl) {
        bestDay = { date: dateISO, netPnl: rNet };
      }
      if (!worstDay || rNet < worstDay.netPnl) {
        worstDay = { date: dateISO, netPnl: rNet };
      }
    }

    days.push({
      dateISO,
      weekdayShort: WEEKDAY_NAMES[offset],
      isToday: dateISO === todayIST,
      isWeekend,
      holidayName,
      tradeCount: dayTrades.length,
      grossPnl: rGross,
      charges: rCharges,
      marginUsed: rMargin,
      netWonAfterTax: rNet,
      topStrategy,
    });
  }

  return {
    weekStartISO,
    weekRangeLabel: formatWeekRangeLabel(weekStartISO),
    weekNumber: getISOWeekNumber(weekStartISO),
    days,
    weeklyNetPnl: round2(weeklyNetPnl),
    winDays,
    lossDays,
    totalMarginUsed: round2(totalMarginUsed),
    weeklyChargesPaid: round2(weeklyChargesPaid),
    bestDay,
    worstDay,
  };
}
