import {
  BROKER_ORDER,
  type BrokerAccount,
  type BrokerFilter,
  type BrokerName,
  type BrokerStats,
  type DailyCellSummary,
  type EnrichedLedgerEntry,
  type EquityCurvePoint,
  type ExpiryComparisonBucket,
  type KpiSummary,
  type LedgerEntry,
  type MistakeCostPoint,
  type MonthlyPnlPoint,
  type SegmentContributionPoint,
  type StrategyPerformancePoint,
} from "../types/trading";
import { formatDateIN, getTodayIST } from "./formatters";
import { lookupPreloadedHoliday } from "./nseHolidays";

const ENTRY_TYPE_SORT_WEIGHT: Record<string, number> = {
  DEPOSIT: 0,
  TRADE: 1,
  WITHDRAWAL: 2,
  HOLIDAY: 3,
};

const round2 = (n: number) => Number((Number.isFinite(n) ? n : 0).toFixed(2));

export function sortBrokersGrowwFirst(
  brokers: BrokerAccount[],
): BrokerAccount[] {
  return [...brokers].sort((a, b) => {
    if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
    return (
      BROKER_ORDER.indexOf(a.broker_name) - BROKER_ORDER.indexOf(b.broker_name)
    );
  });
}

export function getEntrySignedImpact(entry: LedgerEntry): number {
  if (entry.entry_type === "DEPOSIT") return Math.abs(entry.net_amount);
  if (entry.entry_type === "WITHDRAWAL") return -Math.abs(entry.net_amount);
  if (entry.entry_type === "TRADE") return entry.net_amount;
  return 0;
}

export function enrichLedgerEntries(
  brokers: BrokerAccount[],
  entries: LedgerEntry[],
): EnrichedLedgerEntry[] {
  const brokerMap = new Map<string, BrokerAccount>(
    brokers.map((b) => [b.id, b]),
  );

  // Sort chronologically (oldest first) for accurate running balance calculation
  const chronological = [...entries].sort((a, b) => {
    if (a.entry_date !== b.entry_date) {
      return a.entry_date.localeCompare(b.entry_date);
    }
    const wa = ENTRY_TYPE_SORT_WEIGHT[a.entry_type] ?? 9;
    const wb = ENTRY_TYPE_SORT_WEIGHT[b.entry_type] ?? 9;
    if (wa !== wb) return wa - wb;
    return a.created_at.localeCompare(b.created_at);
  });

  const runningByBroker = new Map<string, number>();
  let combinedRunning = 0;
  for (const b of brokers) {
    const initCap = Number(b.initial_capital || 0);
    runningByBroker.set(b.id, initCap);
    combinedRunning += initCap;
  }

  return chronological.map((entry) => {
    const broker = brokerMap.get(entry.broker_id);
    const brokerName: BrokerName = broker?.broker_name ?? "Groww";
    const impact = getEntrySignedImpact(entry);

    const prevBrokerBal = runningByBroker.get(entry.broker_id) ?? 0;
    const nextBrokerBal = round2(prevBrokerBal + impact);
    runningByBroker.set(entry.broker_id, nextBrokerBal);
    combinedRunning = round2(combinedRunning + impact);

    const marginUsed = round2(Number(entry.margin_used ?? 0));
    const strategy = entry.strategy ?? null;
    const tradeRoiPct =
      entry.entry_type === "TRADE" && marginUsed > 0
        ? round2((entry.net_amount / marginUsed) * 100)
        : null;

    return {
      ...entry,
      broker_name: brokerName,
      margin_used: marginUsed,
      strategy,
      mistake_tag: entry.mistake_tag ?? null,
      is_expiry_day: Boolean(entry.is_expiry_day),
      chart_image: entry.chart_image ?? null,
      trade_roi_pct: tradeRoiPct,
      broker_running_balance: nextBrokerBal,
      combined_total_balance: combinedRunning,
    };
  });
}

export function computeBrokerStats(
  brokers: BrokerAccount[],
  entries: LedgerEntry[],
): BrokerStats[] {
  const ordered = sortBrokersGrowwFirst(brokers);
  const today = getTodayIST();

  return ordered.map((broker) => {
    const bEntries = entries.filter((e) => e.broker_id === broker.id);
    let depositedCapital = Number(broker.initial_capital || 0);
    let withdrawals = 0;
    let grossPnl = 0;
    let totalCharges = 0;
    let netPnl = 0;
    let tradeCount = 0;
    let todayNetPnl = 0;

    const dailyPnlMap = new Map<string, number>();

    for (const e of bEntries) {
      if (e.entry_type === "DEPOSIT") {
        depositedCapital += Math.abs(e.net_amount);
      } else if (e.entry_type === "WITHDRAWAL") {
        withdrawals += Math.abs(e.net_amount);
      } else if (e.entry_type === "TRADE") {
        grossPnl += e.gross_amount;
        totalCharges += e.charges;
        netPnl += e.net_amount;
        tradeCount += 1;
        dailyPnlMap.set(
          e.entry_date,
          (dailyPnlMap.get(e.entry_date) ?? 0) + e.net_amount,
        );
        if (e.entry_date === today) {
          todayNetPnl += e.net_amount;
        }
      }
    }

    let winDays = 0;
    let lossDays = 0;
    let sumWins = 0;
    let sumLosses = 0;

    for (const dayNet of dailyPnlMap.values()) {
      if (dayNet > 0) {
        winDays += 1;
        sumWins += dayNet;
      } else if (dayNet < 0) {
        lossDays += 1;
        sumLosses += Math.abs(dayNet);
      }
    }

    const tradingDays = winDays + lossDays;
    const netCapital = round2(depositedCapital - withdrawals);
    const currentBalance = round2(netCapital + netPnl);
    const marginUtilized = round2(Number(broker.margin_utilized || 0));
    const availableCash = round2(Math.max(0, currentBalance - marginUtilized));
    const denom = netCapital > 0 ? netCapital : depositedCapital;
    const roiPct = denom > 0 ? round2((netPnl / denom) * 100) : 0;

    return {
      broker,
      depositedCapital: round2(depositedCapital),
      withdrawals: round2(withdrawals),
      netCapital,
      grossPnl: round2(grossPnl),
      totalCharges: round2(totalCharges),
      netPnl: round2(netPnl),
      currentBalance,
      marginUtilized,
      availableCash,
      roiPct,
      winDays,
      lossDays,
      tradingDays,
      winRatePct:
        tradingDays > 0 ? round2((winDays / tradingDays) * 100) : 0,
      avgWin: winDays > 0 ? round2(sumWins / winDays) : 0,
      avgLoss: lossDays > 0 ? round2(sumLosses / lossDays) : 0,
      tradeCount,
      todayNetPnl: round2(todayNetPnl),
    };
  });
}

export function computeKpiSummary(
  brokers: BrokerAccount[],
  entries: LedgerEntry[],
  filter: BrokerFilter,
): KpiSummary {
  const targetBrokers =
    filter === "ALL"
      ? brokers
      : brokers.filter((b) => b.broker_name === filter);
  const brokerIds = new Set(targetBrokers.map((b) => b.id));
  const filteredEntries = entries.filter((e) => brokerIds.has(e.broker_id));

  const today = getTodayIST();
  let totalDeposits = targetBrokers.reduce(
    (sum, b) => sum + Number(b.initial_capital || 0),
    0,
  );
  let totalWithdrawals = 0;
  let grossTradingPnl = 0;
  let totalCharges = 0;
  let netTradingPnl = 0;
  let todayNetPnl = 0;
  let totalMarginUsed = 0;
  let tradesWithMargin = 0;
  let tradeCount = 0;

  const holidayDates = new Set<string>(
    entries
      .filter((e) => e.entry_type === "HOLIDAY")
      .map((e) => e.entry_date),
  );

  const dayMap = new Map<string, number>();

  for (const e of filteredEntries) {
    if (e.entry_type === "DEPOSIT") {
      totalDeposits += Math.abs(e.net_amount);
    } else if (e.entry_type === "WITHDRAWAL") {
      totalWithdrawals += Math.abs(e.net_amount);
    } else if (e.entry_type === "TRADE") {
      grossTradingPnl += e.gross_amount;
      totalCharges += e.charges;
      netTradingPnl += e.net_amount;
      tradeCount += 1;
      const m = Number(e.margin_used ?? 0);
      if (m > 0) {
        totalMarginUsed += m;
        tradesWithMargin += 1;
      }
      dayMap.set(e.entry_date, (dayMap.get(e.entry_date) ?? 0) + e.net_amount);
      if (e.entry_date === today) {
        todayNetPnl += e.net_amount;
      }
    }
  }

  let winDays = 0;
  let lossDays = 0;
  let sumWins = 0;
  let sumLosses = 0;

  for (const [date, dayNet] of dayMap.entries()) {
    if (holidayDates.has(date) && dayNet === 0) continue;
    if (dayNet > 0) {
      winDays += 1;
      sumWins += dayNet;
    } else if (dayNet < 0) {
      lossDays += 1;
      sumLosses += Math.abs(dayNet);
    }
  }

  const netDepositedCapital = round2(totalDeposits - totalWithdrawals);
  const activeBrokerMargin = round2(
    targetBrokers.reduce((sum, b) => sum + Number(b.margin_utilized || 0), 0),
  );
  const effectiveMarginDeployed =
    totalMarginUsed > 0 ? round2(totalMarginUsed) : activeBrokerMargin;
  const avgMarginPerTrade =
    tradesWithMargin > 0
      ? round2(totalMarginUsed / tradesWithMargin)
      : tradeCount > 0 && effectiveMarginDeployed > 0
      ? round2(effectiveMarginDeployed / tradeCount)
      : 0;

  // Fallback to active broker margin/capital if no explicit deposit entry exists yet
  const tradingCapital =
    netDepositedCapital > 0
      ? netDepositedCapital
      : activeBrokerMargin > 0
      ? activeBrokerMargin
      : round2(totalMarginUsed);

  const currentTotalBalance = round2(
    (netDepositedCapital > 0 ? netDepositedCapital : activeBrokerMargin) +
      netTradingPnl,
  );
  const availableFreeCash = round2(
    Math.max(0, currentTotalBalance - activeBrokerMargin),
  );
  const tradingDays = winDays + lossDays;
  const roiBase = tradingCapital > 0 ? tradingCapital : totalDeposits;
  const returnOnMarginPct =
    effectiveMarginDeployed > 0
      ? round2((netTradingPnl / effectiveMarginDeployed) * 100)
      : 0;

  return {
    currentTotalBalance,
    tradingCapital,
    availableFreeCash,
    netDepositedCapital,
    totalDeposits: round2(totalDeposits),
    totalWithdrawals: round2(totalWithdrawals),
    totalMarginUsed: effectiveMarginDeployed,
    avgMarginPerTrade,
    returnOnMarginPct,
    grossTradingPnl: round2(grossTradingPnl),
    totalCharges: round2(totalCharges),
    netTradingPnl: round2(netTradingPnl),
    roiPct: roiBase > 0 ? round2((netTradingPnl / roiBase) * 100) : 0,
    winDays,
    lossDays,
    tradingDays,
    winRatePct: tradingDays > 0 ? round2((winDays / tradingDays) * 100) : 0,
    avgWin: winDays > 0 ? round2(sumWins / winDays) : 0,
    avgLoss: lossDays > 0 ? round2(sumLosses / lossDays) : 0,
    todayNetPnl: round2(todayNetPnl),
    tradeCount,
  };
}

export function buildDailyCellMap(
  enrichedEntries: EnrichedLedgerEntry[],
  filter: BrokerFilter,
): Map<string, DailyCellSummary> {
  const map = new Map<string, DailyCellSummary>();

  const getOrInit = (date: string): DailyCellSummary => {
    const existing = map.get(date);
    if (existing) return existing;
    const preloaded = lookupPreloadedHoliday(date);
    const created: DailyCellSummary = {
      date,
      netPnl: 0,
      grossPnl: 0,
      charges: 0,
      tradeCount: 0,
      deposits: 0,
      withdrawals: 0,
      hasCapitalFlow: false,
      isHoliday: Boolean(preloaded),
      holidayName: preloaded,
      entries: [],
    };
    map.set(date, created);
    return created;
  };

  for (const e of enrichedEntries) {
    // Market holidays apply globally across all broker views
    if (e.entry_type === "HOLIDAY") {
      const cell = getOrInit(e.entry_date);
      cell.isHoliday = true;
      cell.holidayName = e.notes || cell.holidayName || "Market Holiday";
      cell.entries.push(e);
      continue;
    }

    if (filter !== "ALL" && e.broker_name !== filter) {
      continue;
    }

    const cell = getOrInit(e.entry_date);
    cell.entries.push(e);

    if (e.entry_type === "TRADE") {
      cell.netPnl = round2(cell.netPnl + e.net_amount);
      cell.grossPnl = round2(cell.grossPnl + e.gross_amount);
      cell.charges = round2(cell.charges + e.charges);
      cell.tradeCount += 1;
    } else if (e.entry_type === "DEPOSIT") {
      cell.deposits = round2(cell.deposits + Math.abs(e.net_amount));
      cell.hasCapitalFlow = true;
    } else if (e.entry_type === "WITHDRAWAL") {
      cell.withdrawals = round2(cell.withdrawals + Math.abs(e.net_amount));
      cell.hasCapitalFlow = true;
    }
  }

  return map;
}

export function buildEquityCurve(
  brokers: BrokerAccount[],
  enrichedEntries: EnrichedLedgerEntry[],
): EquityCurvePoint[] {
  const balances: Record<BrokerName, number> = {
    Groww: 0,
    Upstox: 0,
    "Angel One": 0,
    Zerodha: 0,
  };

  for (const b of brokers) {
    balances[b.broker_name] = Number(b.initial_capital || 0);
  }

  // Group chronological entries by date so each point represents end-of-day balance
  const dates = Array.from(
    new Set(
      enrichedEntries
        .filter((e) => e.entry_type !== "HOLIDAY")
        .map((e) => e.entry_date),
    ),
  ).sort();

  let cumTradingPnl = 0;
  const points: EquityCurvePoint[] = [];

  for (const date of dates) {
    const dayEntries = enrichedEntries.filter(
      (e) => e.entry_date === date && e.entry_type !== "HOLIDAY",
    );

    for (const e of dayEntries) {
      const impact = getEntrySignedImpact(e);
      balances[e.broker_name] = round2(balances[e.broker_name] + impact);
      if (e.entry_type === "TRADE") {
        cumTradingPnl = round2(cumTradingPnl + e.net_amount);
      }
    }

    const combined = round2(
      balances.Groww +
        balances.Upstox +
        balances["Angel One"] +
        balances.Zerodha,
    );

    points.push({
      date,
      label: formatDateIN(date).replace(/ \d{4}$/, ""),
      Combined: combined,
      Groww: balances.Groww,
      Upstox: balances.Upstox,
      "Angel One": balances["Angel One"],
      Zerodha: balances.Zerodha,
      netTradingCum: cumTradingPnl,
    });
  }

  return points;
}

export function buildMonthlyPnl(
  enrichedEntries: EnrichedLedgerEntry[],
  filter: BrokerFilter,
): MonthlyPnlPoint[] {
  const map = new Map<string, MonthlyPnlPoint>();

  for (const e of enrichedEntries) {
    if (e.entry_type !== "TRADE") continue;
    if (filter !== "ALL" && e.broker_name !== filter) continue;

    const monthKey = e.entry_date.slice(0, 7);
    const [y, m] = monthKey.split("-").map(Number);
    const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", {
      month: "short",
      year: "2-digit",
      timeZone: "UTC",
    });

    const cur = map.get(monthKey) ?? {
      monthKey,
      label,
      netPnl: 0,
      grossPnl: 0,
      charges: 0,
      trades: 0,
    };

    cur.netPnl = round2(cur.netPnl + e.net_amount);
    cur.grossPnl = round2(cur.grossPnl + e.gross_amount);
    cur.charges = round2(cur.charges + e.charges);
    cur.trades += 1;
    map.set(monthKey, cur);
  }

  return Array.from(map.values()).sort((a, b) =>
    a.monthKey.localeCompare(b.monthKey),
  );
}

export function buildSegmentContribution(
  enrichedEntries: EnrichedLedgerEntry[],
  filter: BrokerFilter,
): SegmentContributionPoint[] {
  const map = new Map<
    string,
    {
      netPnl: number;
      grossPnl: number;
      charges: number;
      trades: number;
      winTrades: number;
      lossTrades: number;
    }
  >();

  for (const e of enrichedEntries) {
    if (e.entry_type !== "TRADE") continue;
    if (filter !== "ALL" && e.broker_name !== filter) continue;

    const seg = e.segment || "Other";
    const cur = map.get(seg) ?? {
      netPnl: 0,
      grossPnl: 0,
      charges: 0,
      trades: 0,
      winTrades: 0,
      lossTrades: 0,
    };

    cur.netPnl = round2(cur.netPnl + e.net_amount);
    cur.grossPnl = round2(cur.grossPnl + e.gross_amount);
    cur.charges = round2(cur.charges + e.charges);
    cur.trades += 1;
    if (e.net_amount > 0) cur.winTrades += 1;
    else if (e.net_amount < 0) cur.lossTrades += 1;
    map.set(seg, cur);
  }

  return Array.from(map.entries())
    .map(([segment, s]) => ({
      segment,
      ...s,
      winRatePct: s.trades > 0 ? round2((s.winTrades / s.trades) * 100) : 0,
    }))
    .sort((a, b) => Math.abs(b.netPnl) - Math.abs(a.netPnl));
}

export function buildStrategyPerformance(
  enrichedEntries: EnrichedLedgerEntry[],
  filter: BrokerFilter,
): StrategyPerformancePoint[] {
  const map = new Map<
    string,
    {
      trades: number;
      winTrades: number;
      lossTrades: number;
      totalMarginUsed: number;
      grossPnl: number;
      totalCharges: number;
      netWonAfterTax: number;
    }
  >();

  for (const e of enrichedEntries) {
    if (e.entry_type !== "TRADE") continue;
    if (filter !== "ALL" && e.broker_name !== filter) continue;

    const strat = e.strategy?.trim() || "Untagged";
    const cur = map.get(strat) ?? {
      trades: 0,
      winTrades: 0,
      lossTrades: 0,
      totalMarginUsed: 0,
      grossPnl: 0,
      totalCharges: 0,
      netWonAfterTax: 0,
    };

    cur.trades += 1;
    if (e.net_amount > 0) cur.winTrades += 1;
    else if (e.net_amount < 0) cur.lossTrades += 1;
    cur.totalMarginUsed = round2(cur.totalMarginUsed + Number(e.margin_used ?? 0));
    cur.grossPnl = round2(cur.grossPnl + e.gross_amount);
    cur.totalCharges = round2(cur.totalCharges + e.charges);
    cur.netWonAfterTax = round2(cur.netWonAfterTax + e.net_amount);
    map.set(strat, cur);
  }

  return Array.from(map.entries())
    .map(([strategy, s]) => ({
      strategy,
      ...s,
      winRatePct: s.trades > 0 ? round2((s.winTrades / s.trades) * 100) : 0,
      roiPct:
        s.totalMarginUsed > 0
          ? round2((s.netWonAfterTax / s.totalMarginUsed) * 100)
          : 0,
    }))
    .sort((a, b) => b.netWonAfterTax - a.netWonAfterTax);
}

const EXPIRY_MONTHS: Record<string, string> = {
  JAN: "01",
  FEB: "02",
  MAR: "03",
  APR: "04",
  MAY: "05",
  JUN: "06",
  JUL: "07",
  AUG: "08",
  SEP: "09",
  OCT: "10",
  NOV: "11",
  DEC: "12",
};

/**
 * Auto-detects whether a trade was executed on an Indian Index/Contract Expiry day.
 */
export function inferExpiryDay(params: {
  date: string;
  segment?: string | null;
  text?: string | null;
  strategy?: string | null;
}): boolean {
  const { date, segment = "", text = "", strategy = "" } = params;
  const combined = `${text ?? ""} ${strategy ?? ""}`;
  if (/expiry|gamma|straddle|hero[- ]?zero|zero[- ]?hero/i.test(combined)) {
    return true;
  }

  // Exact match between contract expiry text (e.g. "15 DEC 26" or "15DEC26") and trade date
  const m = combined
    .toUpperCase()
    .match(/\b(\d{1,2})\s*(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\s*'?(\d{2,4})\b/);
  if (m && date) {
    const dd = String(Number(m[1])).padStart(2, "0");
    const mm = EXPIRY_MONTHS[m[2]];
    let yr = Number(m[3]);
    if (yr < 100) yr += 2000;
    if (`${yr}-${mm}-${dd}` === date) return true;
  }

  const [y, mo, d] = date.split("-").map(Number);
  if (!y || !mo || !d) return false;
  const dow = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  const segUpper = (segment ?? "").toUpperCase();

  if (segUpper.includes("SENSEX")) {
    return dow === 4 || dow === 5;
  }
  if (segUpper.includes("NIFTY") || segUpper.includes("BANKNIFTY")) {
    return dow === 2 || dow === 4;
  }
  return false;
}

export function buildMistakeCostBreakdown(
  enrichedEntries: EnrichedLedgerEntry[],
  filter: BrokerFilter,
): MistakeCostPoint[] {
  const map = new Map<
    string,
    { trades: number; grossPnl: number; totalCharges: number; netPnl: number }
  >();

  for (const e of enrichedEntries) {
    if (e.entry_type !== "TRADE") continue;
    if (filter !== "ALL" && e.broker_name !== filter) continue;

    const tag = e.mistake_tag?.trim();
    if (!tag) continue;

    const cur = map.get(tag) ?? {
      trades: 0,
      grossPnl: 0,
      totalCharges: 0,
      netPnl: 0,
    };
    cur.trades += 1;
    cur.grossPnl = round2(cur.grossPnl + e.gross_amount);
    cur.totalCharges = round2(cur.totalCharges + e.charges);
    cur.netPnl = round2(cur.netPnl + e.net_amount);
    map.set(tag, cur);
  }

  // Sort by biggest rupee leak (most negative Net P&L) first
  return Array.from(map.entries())
    .map(([mistakeTag, s]) => ({ mistakeTag, ...s }))
    .sort((a, b) => a.netPnl - b.netPnl);
}

export function buildExpiryVsNormalPerformance(
  enrichedEntries: EnrichedLedgerEntry[],
  filter: BrokerFilter,
): [ExpiryComparisonBucket, ExpiryComparisonBucket] {
  const makeBucket = (label: string, isExpiry: boolean) => ({
    label,
    isExpiry,
    trades: 0,
    winTrades: 0,
    lossTrades: 0,
    winRatePct: 0,
    chargesPaid: 0,
    netWonAfterTaxes: 0,
  });

  const expiry = makeBucket("Expiry Day Trades", true);
  const normal = makeBucket("Normal Day Trades", false);

  for (const e of enrichedEntries) {
    if (e.entry_type !== "TRADE") continue;
    if (filter !== "ALL" && e.broker_name !== filter) continue;

    const target = e.is_expiry_day ? expiry : normal;
    target.trades += 1;
    if (e.net_amount > 0) target.winTrades += 1;
    else if (e.net_amount < 0) target.lossTrades += 1;
    target.chargesPaid = round2(target.chargesPaid + e.charges);
    target.netWonAfterTaxes = round2(target.netWonAfterTaxes + e.net_amount);
  }

  for (const b of [expiry, normal]) {
    b.winRatePct = b.trades > 0 ? round2((b.winTrades / b.trades) * 100) : 0;
  }

  return [expiry, normal];
}
