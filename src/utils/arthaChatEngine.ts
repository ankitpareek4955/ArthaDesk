import { parseBulkStrategiesText } from "../data/arthaChatPlaybook";
import {
  BROKER_ORDER,
  type ArthaChatMessage,
  type ArthaChatSettings,
  type BotStrategy,
  type BrokerAccount,
  type BrokerName,
  type EnrichedLedgerEntry,
  type MarketRegime,
  type NewBotStrategyInput,
} from "../types/trading";
import { formatINR, formatPct } from "./formatters";
import {
  buildExpiryVsNormalPerformance,
  buildMistakeCostBreakdown,
  buildStrategyPerformance,
  computeBrokerStats,
} from "./ledgerAnalytics";
import { getMondayOfDateISO, getWeekEndISO } from "./timeframeBoards";
import { getServerApiBase } from "./nativePlatform";

export interface MatchedStrategyStats {
  tradeCount: number;
  winCount: number;
  lossCount: number;
  winRatePct: number;
  netPnl: number;
  totalMargin: number;
}

export interface PeriodMetricSnapshot {
  label: string;
  tradeCount: number;
  winTrades: number;
  lossTrades: number;
  winRatePct: number;
  grossPnl: number;
  brokerage: number;
  govtTaxes: number;
  totalCharges: number;
  netAfterTax: number;
  marginUsed: number;
  roiOnMarginPct: number;
  avgWin: number;
  avgLoss: number;
}

export interface RuleViolationReport {
  hasViolations: boolean;
  todayBreaches: string[];
  consecutiveLossesToday: number;
  recentMistakes: { tag: string; count: number; netPnl: number }[];
  noSlTrades: number;
  revengeTrades: number;
  overtradingDays: { date: string; count: number; netPnl: number }[];
}

export interface CompiledDeskContext {
  todayIST: string;
  overall: PeriodMetricSnapshot;
  monthly: PeriodMetricSnapshot;
  weekly: PeriodMetricSnapshot;
  today: PeriodMetricSnapshot;
  brokers: {
    name: BrokerName;
    balance: number;
    grossPnl: number;
    totalCharges: number;
    netPnl: number;
    tradeCount: number;
    winRatePct: number;
  }[];
  strategyPerformance: ReturnType<typeof buildStrategyPerformance>;
  mistakeCosts: ReturnType<typeof buildMistakeCostBreakdown>;
  expiryComparison: ReturnType<typeof buildExpiryVsNormalPerformance>;
  audit: RuleViolationReport;
  recentTrades: EnrichedLedgerEntry[];
  contextPromptText: string;
}

export function getEffectiveApiKey(settings: ArthaChatSettings): string {
  const manual = settings.apiKey.trim();
  if (manual) return manual;
  if (settings.provider === "gemini") {
    const envKey = (
      import.meta.env.VITE_GEMINI_API_KEY as string | undefined
    )?.trim();
    return envKey || "";
  }
  return "";
}

export function matchStrategyLedgerStats(
  strategyName: string,
  enrichedEntries: EnrichedLedgerEntry[],
): MatchedStrategyStats {
  const target = strategyName.trim().toLowerCase();
  const matched = enrichedEntries.filter((e) => {
    if (e.entry_type !== "TRADE" || !e.strategy) return false;
    const entryStrat = e.strategy.trim().toLowerCase();
    if (!entryStrat) return false;
    if (entryStrat === target) return true;
    if (entryStrat.length >= 5 && target.includes(entryStrat)) return true;
    if (target.length >= 5 && entryStrat.includes(target)) return true;
    return false;
  });

  let winCount = 0;
  let lossCount = 0;
  let netPnl = 0;
  let totalMargin = 0;

  for (const t of matched) {
    netPnl += t.net_amount;
    totalMargin += t.margin_used ?? 0;
    if (t.net_amount > 0) winCount += 1;
    else if (t.net_amount < 0) lossCount += 1;
  }

  const tradeCount = matched.length;
  return {
    tradeCount,
    winCount,
    lossCount,
    winRatePct: tradeCount > 0 ? (winCount / tradeCount) * 100 : 0,
    netPnl: Number(netPnl.toFixed(2)),
    totalMargin: Number(totalMargin.toFixed(2)),
  };
}

function summarizeTradeSlice(
  label: string,
  trades: EnrichedLedgerEntry[],
): PeriodMetricSnapshot {
  let grossPnl = 0;
  let brokerage = 0;
  let totalCharges = 0;
  let netAfterTax = 0;
  let marginUsed = 0;
  let winTrades = 0;
  let lossTrades = 0;
  let winSum = 0;
  let lossAbsSum = 0;

  for (const t of trades) {
    const chg = Math.max(0, t.charges ?? 0);
    const brok =
      t.tax_breakdown && typeof t.tax_breakdown.brokerage === "number"
        ? t.tax_breakdown.brokerage
        : chg >= 40
          ? 40
          : chg;

    grossPnl += t.gross_amount;
    brokerage += brok;
    totalCharges += chg;
    netAfterTax += t.net_amount;
    marginUsed += t.margin_used ?? 0;

    if (t.net_amount > 0) {
      winTrades += 1;
      winSum += t.net_amount;
    } else if (t.net_amount < 0) {
      lossTrades += 1;
      lossAbsSum += Math.abs(t.net_amount);
    }
  }

  const tradeCount = trades.length;
  const govtTaxes = Math.max(0, totalCharges - brokerage);
  return {
    label,
    tradeCount,
    winTrades,
    lossTrades,
    winRatePct: tradeCount > 0 ? (winTrades / tradeCount) * 100 : 0,
    grossPnl: Number(grossPnl.toFixed(2)),
    brokerage: Number(brokerage.toFixed(2)),
    govtTaxes: Number(govtTaxes.toFixed(2)),
    totalCharges: Number(totalCharges.toFixed(2)),
    netAfterTax: Number(netAfterTax.toFixed(2)),
    marginUsed: Number(marginUsed.toFixed(2)),
    roiOnMarginPct: marginUsed > 0 ? (netAfterTax / marginUsed) * 100 : 0,
    avgWin: winTrades > 0 ? winSum / winTrades : 0,
    avgLoss: lossTrades > 0 ? lossAbsSum / lossTrades : 0,
  };
}

export function compileLiveDeskContext(params: {
  enrichedEntries: EnrichedLedgerEntry[];
  brokers: BrokerAccount[];
  strategies: BotStrategy[];
  rules: string[];
  settings: ArthaChatSettings;
  todayIST: string;
}): CompiledDeskContext {
  const { enrichedEntries, brokers, strategies, rules, settings, todayIST } =
    params;

  const allTrades = enrichedEntries.filter((e) => e.entry_type === "TRADE");
  const monthPrefix = todayIST.slice(0, 7);
  const weekStart = getMondayOfDateISO(todayIST);
  const weekEnd = getWeekEndISO(weekStart);

  const overall = summarizeTradeSlice("Overall", allTrades);
  const monthly = summarizeTradeSlice(
    "This Month",
    allTrades.filter((t) => t.entry_date.startsWith(monthPrefix)),
  );
  const weekly = summarizeTradeSlice(
    "This Week",
    allTrades.filter(
      (t) => t.entry_date >= weekStart && t.entry_date <= weekEnd,
    ),
  );
  const todayTrades = allTrades.filter((t) => t.entry_date === todayIST);
  const today = summarizeTradeSlice("Today", todayTrades);

  const rawBrokerStats = computeBrokerStats(brokers, enrichedEntries);
  const brokerSummary = BROKER_ORDER.map((bName) => {
    const found = rawBrokerStats.find((s) => s.broker.broker_name === bName);
    return {
      name: bName,
      balance: found?.currentBalance ?? 0,
      grossPnl: found?.grossPnl ?? 0,
      totalCharges: found?.totalCharges ?? 0,
      netPnl: found?.netPnl ?? 0,
      tradeCount: found?.tradeCount ?? 0,
      winRatePct: found?.winRatePct ?? 0,
    };
  });

  const strategyPerformance = buildStrategyPerformance(enrichedEntries, "ALL");
  const mistakeCosts = buildMistakeCostBreakdown(enrichedEntries, "ALL");
  const expiryComparison = buildExpiryVsNormalPerformance(
    enrichedEntries,
    "ALL",
  );

  // Rule Violation Audit
  const todayBreaches: string[] = [];
  if (
    settings.maxDailyLoss > 0 &&
    today.netAfterTax < 0 &&
    Math.abs(today.netAfterTax) > settings.maxDailyLoss
  ) {
    todayBreaches.push(
      `Today's net loss (${formatINR(today.netAfterTax)}) breached Daily Max Loss (${formatINR(settings.maxDailyLoss)}).`,
    );
  }
  if (
    settings.maxTradesPerDay > 0 &&
    today.tradeCount > settings.maxTradesPerDay
  ) {
    todayBreaches.push(
      `Logged ${today.tradeCount} trades today (Max Trades/Day limit: ${settings.maxTradesPerDay}).`,
    );
  }

  let consecutiveLossesToday = 0;
  for (let i = todayTrades.length - 1; i >= 0; i--) {
    if (todayTrades[i].net_amount < 0) consecutiveLossesToday += 1;
    else break;
  }
  if (consecutiveLossesToday >= 2) {
    todayBreaches.push(
      `Two-Strike Rule alert: ${consecutiveLossesToday} consecutive losing trades at the end of today's session.`,
    );
  }

  const dayMap = new Map<string, { count: number; netPnl: number }>();
  let noSlTrades = 0;
  let revengeTrades = 0;

  for (const t of allTrades) {
    const prev = dayMap.get(t.entry_date) ?? { count: 0, netPnl: 0 };
    prev.count += 1;
    prev.netPnl += t.net_amount;
    dayMap.set(t.entry_date, prev);

    const tag = (t.mistake_tag ?? "").toLowerCase();
    if (tag.includes("no stop")) noSlTrades += 1;
    if (tag.includes("revenge")) revengeTrades += 1;
  }

  const overtradingDays = Array.from(dayMap.entries())
    .filter(([, v]) => settings.maxTradesPerDay > 0 && v.count > settings.maxTradesPerDay)
    .map(([date, v]) => ({ date, count: v.count, netPnl: v.netPnl }))
    .sort((a, b) => b.date.localeCompare(a.date));

  const recentMistakes = mistakeCosts
    .filter((m) => m.mistakeTag !== "Followed Plan" && m.mistakeTag !== "Untagged")
    .map((m) => ({
      tag: m.mistakeTag,
      count: m.trades,
      netPnl: m.netPnl,
    }));

  const audit: RuleViolationReport = {
    hasViolations:
      todayBreaches.length > 0 ||
      noSlTrades > 0 ||
      revengeTrades > 0 ||
      overtradingDays.length > 0 ||
      recentMistakes.some((m) => m.netPnl < 0),
    todayBreaches,
    consecutiveLossesToday,
    recentMistakes,
    noSlTrades,
    revengeTrades,
    overtradingDays,
  };

  const recentTrades = allTrades.slice(-8).reverse();

  const activeVaultLines = strategies
    .filter((s) => s.is_active)
    .map(
      (s) =>
        `- ${s.name} | ${s.category} | ${s.market_regime} | ${s.instruments.join(",")} | ${s.timeframe}`,
    )
    .join("\n");

  const contextPromptText = [
    `LIVE DESK (${todayIST}):`,
    `Today: ${today.tradeCount}T, Gross ${formatINR(today.grossPnl, { showSign: true })}, Fees ${formatINR(today.totalCharges)}, Net ${formatINR(today.netAfterTax, { showSign: true })}`,
    `Week (${weekStart}..${weekEnd}): ${weekly.tradeCount}T, Net ${formatINR(weekly.netAfterTax, { showSign: true })}, Win ${weekly.winRatePct.toFixed(0)}%`,
    `Month (${monthPrefix}): ${monthly.tradeCount}T, Net ${formatINR(monthly.netAfterTax, { showSign: true })}, Win ${monthly.winRatePct.toFixed(0)}%`,
    `Overall: ${overall.tradeCount}T, Gross ${formatINR(overall.grossPnl, { showSign: true })}, Brok ${formatINR(overall.brokerage)}, Tax ${formatINR(overall.govtTaxes)}, Net ${formatINR(overall.netAfterTax, { showSign: true })}, Margin ${formatINR(overall.marginUsed)}, ROM ${formatPct(overall.roiOnMarginPct)}, Win ${overall.winRatePct.toFixed(0)}%`,
    `BROKERS: ${brokerSummary.map((b) => `${b.name}: Bal ${formatINR(b.balance)}, Net ${formatINR(b.netPnl, { showSign: true })}, Chg ${formatINR(b.totalCharges)}, ${b.tradeCount}T (${b.winRatePct.toFixed(0)}%W)`).join(" | ")}`,
    `STRATEGIES: ${strategyPerformance.slice(0, 6).map((s) => `${s.strategy}: ${s.trades}T, ${s.winRatePct.toFixed(0)}%W, Net ${formatINR(s.netWonAfterTax, { showSign: true })}`).join(" | ") || "None"}`,
    `EXPIRY: ${expiryComparison.map((e) => `${e.label}: ${e.trades}T, ${e.winRatePct.toFixed(0)}%W, Net ${formatINR(e.netWonAfterTaxes, { showSign: true })}`).join(" | ")}`,
    `MISTAKES: ${mistakeCosts.map((m) => `${m.mistakeTag}: ${m.trades}T, ${formatINR(m.netPnl, { showSign: true })}`).join(" | ") || "None"}`,
    `LIMITS: MaxLoss ${formatINR(settings.maxDailyLoss)}, MaxTrades ${settings.maxTradesPerDay} | Breaches: ${audit.todayBreaches.join("; ") || "None"}`,
    `RECENT TRADES (${recentTrades.length}):\n${recentTrades.map((t) => `  ${t.entry_date} ${t.broker_name} ${t.segment ?? "F&O"} ${t.strategy ?? "-"} ${t.mistake_tag ?? "-"} Net ${formatINR(t.net_amount, { showSign: true })}`).join("\n") || "  None"}`,
    `VAULT (${strategies.filter((s) => s.is_active).length} active):\n${activeVaultLines || "None"}`,
    `RULES (${rules.length}):\n${rules.map((r, i) => `  ${i + 1}. ${r}`).join("\n")}`,
  ].join("\n");

  return {
    todayIST,
    overall,
    monthly,
    weekly,
    today,
    brokers: brokerSummary,
    strategyPerformance,
    mistakeCosts,
    expiryComparison,
    audit,
    recentTrades,
    contextPromptText,
  };
}

export type ChatSaveCommand =
  | { type: "STRATEGY"; strategy: NewBotStrategyInput }
  | { type: "RULE"; ruleText: string };

export function tryParseChatSaveCommand(message: string): ChatSaveCommand | null {
  const trimmed = message.trim();
  const stratMatch = trimmed.match(/^save\s+strategy\s*:\s*([\s\S]+)$/i);
  if (stratMatch) {
    const body = stratMatch[1].trim();
    if (!body) return null;

    if (/Regime\s*:|Entry\s*:|SL\s*:|Timeframe\s*:/i.test(body)) {
      const bulk = parseBulkStrategiesText(body);
      if (bulk.length > 0) {
        return { type: "STRATEGY", strategy: bulk[0] };
      }
    }

    const parts = body.split(/\s*[—–|-]\s*/);
    const name = (parts[0] || body).trim().slice(0, 80);
    const rulesText =
      parts.slice(1).join(" - ").trim() ||
      "Wait for candle close confirmation with VWAP alignment.";
    const lower = body.toLowerCase();
    let market_regime: MarketRegime = "Trending";
    if (lower.includes("sideway") || lower.includes("range")) market_regime = "Sideways";
    else if (lower.includes("expir")) market_regime = "Expiry Day";
    else if (lower.includes("volatil") || lower.includes("scalp")) market_regime = "Volatile";

    const instruments: string[] = [];
    if (lower.includes("nifty") && !lower.includes("banknifty")) instruments.push("NIFTY");
    if (lower.includes("banknifty")) instruments.push("BANKNIFTY");
    if (lower.includes("sensex")) instruments.push("SENSEX");
    if (instruments.length === 0) instruments.push("NIFTY", "SENSEX");

    return {
      type: "STRATEGY",
      strategy: {
        name,
        category: lower.includes("sell") || lower.includes("straddle") || lower.includes("strangle")
          ? "Option Selling"
          : lower.includes("scalp")
            ? "Scalping"
            : "Option Buying",
        market_regime,
        instruments,
        timeframe: lower.includes("15m") ? "15m" : lower.includes("3m") ? "3m" : "5m",
        entry_rules: rulesText,
        sl_target_rules: "System SL 15-20% premium or structure swing; trail 1:2 RR.",
        avoid_conditions: "Avoid counter-trend choppy consolidation windows.",
        is_active: true,
      },
    };
  }

  const ruleMatch = trimmed.match(/^add\s+rule\s*:\s*([\s\S]+)$/i);
  if (ruleMatch) {
    const ruleText = ruleMatch[1].trim();
    if (!ruleText) return null;
    return { type: "RULE", ruleText };
  }

  return null;
}

export function generateOfflineQuantReply(
  query: string,
  ctx: CompiledDeskContext,
  strategies: BotStrategy[],
  settings: ArthaChatSettings,
): string {
  const q = query.toLowerCase();
  const isHi = settings.language === "Hinglish";

  // 1. Audit trades vs rules
  if (
    q.includes("audit") ||
    q.includes("rule") ||
    q.includes("violation") ||
    q.includes("mistake") ||
    q.includes("discipline")
  ) {
    const lines: string[] = [];
    lines.push(
      isHi
        ? `**Rule Audit Report (${ctx.todayIST})**`
        : `**Rule Violation & Discipline Audit (${ctx.todayIST})**`,
    );

    if (ctx.overall.tradeCount === 0) {
      lines.push(
        isHi
          ? "Abhi aapke desk me 0 trades logged hain. Pehle kuch trades log ya Sync karein, phir main rule-by-rule audit dunga."
          : "No trades are logged on this desk yet. Log or sync trades first to run a complete rule audit.",
      );
      lines.push(
        `• Active Limits: Daily Max Loss ${formatINR(settings.maxDailyLoss)} | Max Trades/Day ${settings.maxTradesPerDay}`,
      );
      return lines.join("\n");
    }

    if (ctx.audit.todayBreaches.length > 0) {
      lines.push(
        isHi
          ? "⚠️ **Aaj Ke Rule Breaches:**"
          : "⚠️ **Active Today Breaches:**",
      );
      for (const b of ctx.audit.todayBreaches) lines.push(`• ${b}`);
    } else {
      lines.push(
        isHi
          ? `✅ **Today Status Clean:** Daily loss cap (${formatINR(settings.maxDailyLoss)}) aur max trades (${settings.maxTradesPerDay}) safe zone me hain (${ctx.today.tradeCount} trades today, Net ${formatINR(ctx.today.netAfterTax, { showSign: true })}).`
          : `✅ **Today Status Clean:** Within daily loss limit (${formatINR(settings.maxDailyLoss)}) and max ${settings.maxTradesPerDay} trades/day (${ctx.today.tradeCount} trades today, Net ${formatINR(ctx.today.netAfterTax, { showSign: true })}).`,
      );
    }

    if (ctx.audit.overtradingDays.length > 0) {
      const topOver = ctx.audit.overtradingDays.slice(0, 3);
      lines.push(
        isHi
          ? `⚠️ **Overtrading Days (>${settings.maxTradesPerDay} trades):** ${topOver.map((d) => `${d.date} (${d.count}T, ${formatINR(d.netPnl, { showSign: true })})`).join(", ")}`
          : `⚠️ **Overtrading Days (>${settings.maxTradesPerDay} trades):** ${topOver.map((d) => `${d.date} (${d.count}T, ${formatINR(d.netPnl, { showSign: true })})`).join(", ")}`,
      );
    }

    if (ctx.audit.recentMistakes.length > 0) {
      lines.push(
        isHi
          ? "**Sabse Mehengi Execution Mistakes (Cost of Mistakes):**"
          : "**Biggest Execution Leaks:**",
      );
      for (const m of ctx.audit.recentMistakes.slice(0, 4)) {
        lines.push(
          `• **${m.tag}**: ${m.count} trade(s) → ${formatINR(m.netPnl, { showSign: true })} net`,
        );
      }
    } else {
      lines.push(
        isHi
          ? "✅ Koi negative Mistake Tag (`FOMO`, `Revenge Trade`, `No Stop-Loss`) recorded nahi hai."
          : "✅ Zero negative Mistake Tags (`FOMO`, `Revenge Trade`, `No Stop-Loss`) recorded.",
      );
    }

    const normal = ctx.expiryComparison.find((e) => !e.isExpiry);
    const expiry = ctx.expiryComparison.find((e) => e.isExpiry);
    if (expiry && expiry.trades > 0) {
      lines.push(
        `• **Expiry Day vs Normal:** Expiry ${expiry.trades}T (${expiry.winRatePct.toFixed(0)}%W, ${formatINR(expiry.netWonAfterTaxes, { showSign: true })}) vs Normal ${normal?.trades ?? 0}T (${(normal?.winRatePct ?? 0).toFixed(0)}%W, ${formatINR(normal?.netWonAfterTaxes ?? 0, { showSign: true })}).`,
      );
    }

    return lines.join("\n");
  }

  // 2. Broker comparison
  if (
    q.includes("groww") ||
    q.includes("upstox") ||
    q.includes("angel") ||
    q.includes("zerodha") ||
    q.includes("broker") ||
    q.includes("tax") ||
    q.includes("charge")
  ) {
    const activeBrokers = ctx.brokers.filter(
      (b) => b.tradeCount > 0 || b.balance !== 0,
    );
    const list = activeBrokers.length > 0 ? activeBrokers : ctx.brokers;
    const header = isHi
      ? "**Broker-Wise P&L, Charges & Balance Comparison:**"
      : "**Broker-Wise P&L, Charges & Balance Comparison:**";
    const rows = list.map(
      (b) =>
        `• **${b.name}**: Balance ${formatINR(b.balance)} | Net After Tax ${formatINR(b.netPnl, { showSign: true })} | Brokerage+Taxes ${formatINR(b.totalCharges)} | ${b.tradeCount}T (${b.winRatePct.toFixed(0)}% Win)`,
    );
    const taxTip = isHi
      ? `\n📊 **Overall Taxes Breakdown:** Gross ${formatINR(ctx.overall.grossPnl, { showSign: true })} − Brokerage ${formatINR(ctx.overall.brokerage)} − Govt Taxes ${formatINR(ctx.overall.govtTaxes)} = **${formatINR(ctx.overall.netAfterTax, { showSign: true })} Net Won After Tax**.`
      : `\n📊 **Overall Charges Breakdown:** Gross ${formatINR(ctx.overall.grossPnl, { showSign: true })} − Brokerage ${formatINR(ctx.overall.brokerage)} − Govt Taxes ${formatINR(ctx.overall.govtTaxes)} = **${formatINR(ctx.overall.netAfterTax, { showSign: true })} Net Won After Tax**.`;
    return [header, ...rows, taxTip].join("\n");
  }

  // 3. Most profitable strategy
  if (
    q.includes("most profitable") ||
    q.includes("strategy performance") ||
    q.includes("which strategy") ||
    q.includes("best strategy") ||
    q.includes("konsi strategy")
  ) {
    if (ctx.strategyPerformance.length === 0) {
      return isHi
        ? "Abhi aapke trades par koi `strategy` tag logged nahi hai. `+ Log Trade` ya `Sync Brokers` me apne Vault ke strategies tag karein, tab main exact ROI % & Win Rate rank nikal paunga!"
        : "No trades have a `strategy` tag logged yet. Tag trades using your Vault strategies to see exact Net P&L and ROI % rankings.";
    }
    const sorted = [...ctx.strategyPerformance].sort(
      (a, b) => b.netWonAfterTax - a.netWonAfterTax,
    );
    const top = sorted[0];
    const bottom = sorted[sorted.length - 1];
    const lines = [
      isHi
        ? `🏆 **Sabse Profitable Strategy:** **${top.strategy}** (${formatINR(top.netWonAfterTax, { showSign: true })} after tax, ${top.winRatePct.toFixed(0)}% Win Rate across ${top.trades} trades, ROI ${formatPct(top.roiPct)})`
        : `🏆 **Top Performing Strategy:** **${top.strategy}** (${formatINR(top.netWonAfterTax, { showSign: true })} after tax, ${top.winRatePct.toFixed(0)}% Win Rate across ${top.trades} trades, ROI ${formatPct(top.roiPct)})`,
      "",
      "**All Logged Strategies (Ranked):**",
      ...sorted.slice(0, 6).map(
        (s) =>
          `• **${s.strategy}**: ${formatINR(s.netWonAfterTax, { showSign: true })} | ${s.trades}T (${s.winRatePct.toFixed(0)}%W) | Margin ${formatINR(s.totalMarginUsed)}`,
      ),
    ];
    if (sorted.length > 1 && bottom.netWonAfterTax < 0) {
      lines.push(
        isHi
          ? `\n⚠️ **Leak Alert:** **${bottom.strategy}** ne abhi tak ${formatINR(bottom.netWonAfterTax, { showSign: true })} loss diya hai — iske setups ko pause/review karein.`
          : `\n⚠️ **Weakest Setup:** **${bottom.strategy}** is at ${formatINR(bottom.netWonAfterTax, { showSign: true })} — consider pausing or tightening its rules in Strategy Vault.`,
      );
    }
    return lines.join("\n");
  }

  // 4. Market Regime Setup Recommendations
  if (
    q.includes("sideways") ||
    q.includes("trending") ||
    q.includes("volatile") ||
    q.includes("expiry") ||
    q.includes("setup") ||
    q.includes("recommend")
  ) {
    let targetRegime: MarketRegime = "Trending";
    if (q.includes("sideways") || q.includes("range") || q.includes("chop")) {
      targetRegime = "Sideways";
    } else if (q.includes("expiry") || q.includes("thursday") || q.includes("tuesday")) {
      targetRegime = "Expiry Day";
    } else if (q.includes("volatile") || q.includes("gamma") || q.includes("spike")) {
      targetRegime = "Volatile";
    }

    const activeMatches = strategies.filter(
      (s) => s.is_active && s.market_regime === targetRegime,
    );
    const header = isHi
      ? `**${targetRegime} Market ke liye aapke Strategy Vault ke Active Setups (${activeMatches.length}):**`
      : `**Active Vault Setups for ${targetRegime} Market (${activeMatches.length}):**`;

    if (activeMatches.length === 0) {
      return isHi
        ? `Aapke Strategy Vault me **${targetRegime}** ke liye koi active setup nahi mila. ` +
            "`Strategy Vault` tab se pause kiye hue setups enable karein ya `Bulk Import` karein."
        : `No active strategies found for **${targetRegime}** in your vault. Enable one in the \`Strategy Vault\` tab.`;
    }

    const rows = activeMatches.slice(0, 5).map((s) => {
      const perf = matchStrategyLedgerStats(s.name, ctx.recentTrades);
      const perfText =
        perf.tradeCount > 0
          ? ` | Vault Stats: ${perf.tradeCount}T (${perf.winRatePct.toFixed(0)}%W, ${formatINR(perf.netPnl, { showSign: true })})`
          : "";
      return `• **${s.name}** (${s.category} · ${s.instruments.join("/")} · ${s.timeframe}${perfText})\n  - *Entry:* ${s.entry_rules}\n  - *SL/Target:* ${s.sl_target_rules}\n  - *Avoid:* ${s.avoid_conditions}`;
    });

    return [header, ...rows].join("\n");
  }

  // 5. Safe Lot Size & Risk Calculator
  if (
    q.includes("lot") ||
    q.includes("risk") ||
    q.includes("position") ||
    q.includes("size")
  ) {
    const rupeeMatch = query.match(/₹?\s*(\d[\d,]*)/);
    const customRisk = rupeeMatch
      ? Number(rupeeMatch[1].replace(/,/g, ""))
      : NaN;
    const riskBudget =
      Number.isFinite(customRisk) && customRisk >= 100
        ? customRisk
        : settings.maxDailyLoss > 0
          ? settings.maxDailyLoss
          : 2000;

    const specs = [
      { index: "NIFTY", lotSize: 65, sampleSlPts: 15 },
      { index: "SENSEX", lotSize: 20, sampleSlPts: 35 },
      { index: "BANKNIFTY", lotSize: 30, sampleSlPts: 25 },
    ];

    const lines = [
      isHi
        ? `**Safe Indian F&O Lot Sizing (${formatINR(riskBudget)} Risk Budget par):**`
        : `**Safe Indian F&O Position Sizing (for ${formatINR(riskBudget)} Risk):**`,
      isHi
        ? `• Formula: \`Lots = floor((Risk − ₹60 taxes/brokerage) / (SL Pts × Lot Size))\``
        : `• Formula: \`Lots = floor((Risk − ₹60 taxes/brokerage) / (SL Pts × Lot Size))\``,
      ...specs.map((sp) => {
        const netRisk = Math.max(0, riskBudget - 60);
        const perLotRisk = sp.sampleSlPts * sp.lotSize;
        const safeLots = Math.max(0, Math.floor(netRisk / perLotRisk));
        const maxSlFor1Lot = Math.floor(netRisk / sp.lotSize);
        return `• **${sp.index} (1 Lot = ${sp.lotSize} qty)**: At ${sp.sampleSlPts}-pt SL (${formatINR(perLotRisk)}/lot risk) → **${safeLots} Lot(s)** (${safeLots * sp.lotSize} qty). Max SL for 1 lot = **${maxSlFor1Lot} pts**`;
      }),
      isHi
        ? `\n💡 Har round-trip par **₹40 flat brokerage + ~₹20+ Govt taxes** lagte hain — isliye 1 lot ke sath max risk ${formatINR(riskBudget)} ke andar hi rakhein.`
        : `\n💡 Remember ~₹40 brokerage + statutory taxes per round-trip trade before scaling lots.`,
    ];
    return lines.join("\n");
  }

  // 6. General Live Desk Summary fallback
  const topStrat = ctx.strategyPerformance[0];
  return [
    isHi
      ? `**Live Desk Snapshot (${ctx.todayIST})**`
      : `**Live Desk Snapshot (${ctx.todayIST})**`,
    `• **Today:** ${ctx.today.tradeCount}T | Net After Tax ${formatINR(ctx.today.netAfterTax, { showSign: true })}`,
    `• **This Week:** ${ctx.weekly.tradeCount}T | Net After Tax ${formatINR(ctx.weekly.netAfterTax, { showSign: true })} (${ctx.weekly.winRatePct.toFixed(0)}% Win)`,
    `• **This Month:** ${ctx.monthly.tradeCount}T | Net After Tax ${formatINR(ctx.monthly.netAfterTax, { showSign: true })} | Charges ${formatINR(ctx.monthly.totalCharges)}`,
    `• **Overall:** ${ctx.overall.tradeCount}T | Gross ${formatINR(ctx.overall.grossPnl, { showSign: true })} − Fees ${formatINR(ctx.overall.totalCharges)} = **${formatINR(ctx.overall.netAfterTax, { showSign: true })}**`,
    topStrat
      ? `• **Top Strategy:** ${topStrat.strategy} (${formatINR(topStrat.netWonAfterTax, { showSign: true })}, ${topStrat.winRatePct.toFixed(0)}% Win)`
      : "• **Vault Ready:** 16+ structured Indian F&O strategies active.",
    isHi
      ? "\nAap mujhse rule audit, strategy ranking, sideways/expiry setups, broker P&L comparison, ya `save strategy: ...` / `add rule: ...` bolkar direct training bhi kar sakte hain!"
      : "\nAsk me for a rule violation audit, strategy ranking, regime setup recommendations, broker comparison, lot sizing math, or type `save strategy: ...` / `add rule: ...`.",
  ].join("\n");
}

export const GEMINI_MODEL_CACHE_KEY = "arthachat_gemini_model";
export const GROQ_MODEL_CACHE_KEY = "arthachat_groq_model";

const RETRYABLE_HTTP_STATUSES = new Set([400, 404, 429, 500, 503]);

const EXCLUDED_GEMINI_TERMS = [
  "embedding",
  "image",
  "tts",
  "audio",
  "veo",
  "lyria",
  "robotics",
  "computer-use",
  "aqa",
  "deep-research",
  "thinking",
];

function isExcludedGeminiModel(modelId: string): boolean {
  const lower = modelId.toLowerCase();
  if (!lower.startsWith("gemini-")) return true;
  if (EXCLUDED_GEMINI_TERMS.some((term) => lower.includes(term))) return true;
  if (/(?:^|-)pro(?:-|$)/.test(lower)) return true;
  return false;
}

const EXCLUDED_GROQ_TERMS = [
  "whisper",
  "tts",
  "playai",
  "orpheus",
  "guard",
  "safeguard",
  "embed",
  "moderation",
];

function readLocalModelCache(key: string): string {
  try {
    return (localStorage.getItem(key) || "").trim();
  } catch {
    return "";
  }
}

function writeLocalModelCache(key: string, modelId: string): void {
  try {
    localStorage.setItem(key, modelId);
  } catch {
    // Ignore storage limits
  }
}

function deleteLocalModelCache(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage limits
  }
}

export const getCachedGeminiModel = () =>
  readLocalModelCache(GEMINI_MODEL_CACHE_KEY);
export const clearCachedGeminiModel = () =>
  deleteLocalModelCache(GEMINI_MODEL_CACHE_KEY);

export const getCachedGroqModel = () =>
  readLocalModelCache(GROQ_MODEL_CACHE_KEY);
export const clearCachedGroqModel = () =>
  deleteLocalModelCache(GROQ_MODEL_CACHE_KEY);

function scoreGeminiModel(modelId: string): number {
  const lower = modelId.toLowerCase();
  if (lower === "gemini-flash-lite-latest") return 9850;
  if (lower === "gemini-flash-latest") return 9350;

  const verMatch = lower.match(/gemini-(\d+)(?:\.(\d+))?/);
  const major = verMatch ? Number(verMatch[1]) : 0;
  const minor = verMatch && verMatch[2] ? Number(verMatch[2]) : 0;
  const verScore = major * 30 + minor * 5;

  const isLite = lower.includes("lite");
  const isFlash = lower.includes("flash");
  const isPreviewOrExp =
    lower.includes("exp") ||
    lower.includes("preview") ||
    lower.includes("latest");
  const stabilityAdj = isPreviewOrExp ? -400 : 350;
  const provenFastBonus =
    (lower.startsWith("gemini-2.5-flash-lite") ||
      lower.startsWith("gemini-2.0-flash-lite") ||
      lower.startsWith("gemini-2.0-flash") ||
      lower.startsWith("gemini-2.5-flash")) &&
    !isPreviewOrExp
      ? 350
      : 0;

  if (isLite && isFlash) {
    return 9400 + verScore + stabilityAdj + provenFastBonus;
  }
  if (isFlash) {
    return 9000 + verScore + stabilityAdj + provenFastBonus;
  }
  return 5000 + verScore + stabilityAdj;
}

interface GeminiListModelsResponse {
  models?: Array<{
    name?: string;
    supportedGenerationMethods?: string[];
  }>;
}

async function discoverGeminiCandidates(
  apiKey: string,
  signal: AbortSignal,
): Promise<string[]> {
  const res = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models",
    {
      method: "GET",
      headers: {
        "x-goog-api-key": apiKey.trim(),
      },
      signal,
    },
  );

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new Error(
      `Gemini ListModels HTTP ${res.status}: ${errBody.slice(0, 140)}`,
    );
  }

  const data = (await res.json()) as GeminiListModelsResponse;
  const models = Array.isArray(data.models) ? data.models : [];

  const filtered = models
    .filter((m) => {
      const methods = m.supportedGenerationMethods ?? [];
      if (!methods.includes("generateContent")) return false;
      const id = (m.name || "").replace(/^models\//, "").trim();
      return id ? !isExcludedGeminiModel(id) : false;
    })
    .map((m) => (m.name || "").replace(/^models\//, "").trim())
    .filter(Boolean);

  const unique = Array.from(new Set(filtered));
  unique.sort((a, b) => scoreGeminiModel(b) - scoreGeminiModel(a));
  return unique;
}

class ProviderHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function isRetryableModelError(err: unknown): boolean {
  if (!(err instanceof ProviderHttpError)) return false;
  if (!RETRYABLE_HTTP_STATUSES.has(err.status)) return false;
  // Don't retry multiple candidates if the API key itself was rejected
  if (err.status === 400 && /api[_ ]?key/i.test(err.message)) {
    return false;
  }
  return true;
}

async function executeWithModelFallback(params: {
  providerLabel: string;
  cachedModel: string;
  clearCache: () => void;
  saveCache: (modelId: string) => void;
  discoverCandidates: () => Promise<string[]>;
  attemptModel: (modelId: string) => Promise<string>;
  maxCandidates?: number;
}): Promise<{ reply: string; modelId: string }> {
  const {
    providerLabel,
    cachedModel,
    clearCache,
    saveCache,
    discoverCandidates,
    attemptModel,
    maxCandidates = 4,
  } = params;

  const tried = new Set<string>();
  let lastErr: unknown = null;

  if (cachedModel) {
    tried.add(cachedModel);
    try {
      const reply = await attemptModel(cachedModel);
      return { reply, modelId: cachedModel };
    } catch (err) {
      lastErr = err;
      if (isRetryableModelError(err)) {
        clearCache();
      } else {
        throw err;
      }
    }
  }

  const candidates = await discoverCandidates();
  const remaining = candidates.filter((id) => !tried.has(id));
  const limit = Math.max(1, maxCandidates - tried.size);
  const queue = remaining.slice(0, limit);

  if (queue.length === 0) {
    if (lastErr instanceof Error) throw lastErr;
    throw new Error(
      `No active text chat models available on ${providerLabel} for this API key.`,
    );
  }

  for (const candidateId of queue) {
    tried.add(candidateId);
    try {
      const reply = await attemptModel(candidateId);
      saveCache(candidateId);
      return { reply, modelId: candidateId };
    } catch (err) {
      lastErr = err;
      if (isRetryableModelError(err)) {
        clearCache();
        continue;
      }
      throw err;
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error(`${providerLabel} models exhausted without a valid response.`);
}

async function postGeminiGenerateContent(
  apiKey: string,
  modelId: string,
  systemPrompt: string,
  history: ArthaChatMessage[],
  userText: string,
  signal: AbortSignal,
): Promise<string> {
  const contents = [
    ...history.slice(-6).map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    { role: "user", parts: [{ text: userText }] },
  ];

  const sendAttempt = (includeZeroThinking: boolean) => {
    const generationConfig: Record<string, unknown> = {
      temperature: 0.35,
      maxOutputTokens: 450,
    };
    if (includeZeroThinking) {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }
    return fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey.trim(),
        },
        signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents,
          generationConfig,
        }),
      },
    );
  };

  const tryThinkingZero = !modelId.toLowerCase().includes("gemini-2.0");
  let res = await sendAttempt(tryThinkingZero);

  if (res.status === 400 && tryThinkingZero) {
    const errBody = await res.text().catch(() => "");
    if (/thinking/i.test(errBody)) {
      res = await sendAttempt(false);
    } else {
      throw new ProviderHttpError(
        res.status,
        `Gemini API HTTP ${res.status} (${modelId}): ${errBody.slice(0, 140)}`,
      );
    }
  }

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new ProviderHttpError(
      res.status,
      `Gemini API HTTP ${res.status} (${modelId}): ${errBody.slice(0, 140)}`,
    );
  }

  const json = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text =
    json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ??
    "";
  if (!text.trim()) throw new Error(`Empty response from ${modelId}.`);
  return text.trim();
}

async function callGemini(
  apiKey: string,
  systemPrompt: string,
  history: ArthaChatMessage[],
  userText: string,
): Promise<{ reply: string; modelId: string }> {
  const cleanKey = apiKey.trim();
  const controller = new AbortController();
  const timeout = window.setTimeout(
    () => controller.abort(new Error("Gemini client timeout after 45s")),
    45000,
  );

  try {
    return await executeWithModelFallback({
      providerLabel: "Gemini",
      cachedModel: getCachedGeminiModel(),
      clearCache: clearCachedGeminiModel,
      saveCache: (id) => writeLocalModelCache(GEMINI_MODEL_CACHE_KEY, id),
      discoverCandidates: () =>
        discoverGeminiCandidates(cleanKey, controller.signal),
      attemptModel: (modelId) =>
        postGeminiGenerateContent(
          cleanKey,
          modelId,
          systemPrompt,
          history,
          userText,
          controller.signal,
        ),
      maxCandidates: 4,
    });
  } finally {
    window.clearTimeout(timeout);
  }
}

function scoreGroqModel(modelId: string): number {
  const lower = modelId.toLowerCase();
  let score = 500;

  if (lower.includes("llama-4")) score = 1000;
  else if (lower.includes("llama-3.3")) score = 920;
  else if (lower.includes("llama-3.1")) score = 860;
  else if (lower.includes("qwen")) score = 850;
  else if (lower.includes("deepseek")) score = 840;
  else if (lower.includes("gpt-oss")) score = 830;
  else if (lower.includes("llama-3")) score = 800;
  else if (lower.includes("compound")) score = 790;
  else if (lower.includes("gemma")) score = 760;

  if (
    lower.includes("maverick") ||
    lower.includes("scout") ||
    lower.includes("70b") ||
    lower.includes("120b")
  ) {
    score += 80;
  } else if (lower.includes("versatile")) {
    score += 70;
  } else if (lower.includes("32b") || lower.includes("20b")) {
    score += 50;
  } else if (lower.includes("instant") || lower.includes("8b")) {
    score += 40;
  }

  return score;
}

interface GroqListModelsResponse {
  data?: Array<{
    id?: string;
    active?: boolean;
  }>;
}

async function discoverGroqCandidates(
  apiKey: string,
  signal: AbortSignal,
): Promise<string[]> {
  const res = await fetch("https://api.groq.com/openai/v1/models", {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    signal,
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new ProviderHttpError(
      res.status,
      `Groq ListModels HTTP ${res.status}: ${errBody.slice(0, 140)}`,
    );
  }

  const json = (await res.json()) as GroqListModelsResponse;
  const models = Array.isArray(json.data) ? json.data : [];

  const filtered = models
    .filter((m) => {
      if (m.active === false) return false;
      const id = (m.id || "").trim();
      if (!id) return false;
      const lower = id.toLowerCase();
      return !EXCLUDED_GROQ_TERMS.some((term) => lower.includes(term));
    })
    .map((m) => (m.id || "").trim());

  const unique = Array.from(new Set(filtered));
  unique.sort((a, b) => scoreGroqModel(b) - scoreGroqModel(a));
  return unique;
}

async function postGroqChatCompletion(
  apiKey: string,
  modelId: string,
  systemPrompt: string,
  history: ArthaChatMessage[],
  userText: string,
  signal: AbortSignal,
): Promise<string> {
  const messages = [
    { role: "system", content: systemPrompt },
    ...history.slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    })),
    { role: "user", content: userText },
  ];

  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    signal,
    body: JSON.stringify({
      model: modelId,
      messages,
      temperature: 0.35,
      max_tokens: 900,
    }),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => "");
    throw new ProviderHttpError(
      res.status,
      `Groq API HTTP ${res.status} (${modelId}): ${errBody.slice(0, 140)}`,
    );
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = json.choices?.[0]?.message?.content ?? "";
  if (!text.trim()) throw new Error(`Empty response from ${modelId}.`);
  return text.trim();
}

async function callGroq(
  apiKey: string,
  systemPrompt: string,
  history: ArthaChatMessage[],
  userText: string,
): Promise<{ reply: string; modelId: string }> {
  const cleanKey = apiKey.trim();
  const controller = new AbortController();
  const timeout = window.setTimeout(
    () => controller.abort(new Error("Groq client timeout after 45s")),
    45000,
  );

  try {
    return await executeWithModelFallback({
      providerLabel: "Groq",
      cachedModel: getCachedGroqModel(),
      clearCache: clearCachedGroqModel,
      saveCache: (id) => writeLocalModelCache(GROQ_MODEL_CACHE_KEY, id),
      discoverCandidates: () =>
        discoverGroqCandidates(cleanKey, controller.signal),
      attemptModel: (modelId) =>
        postGroqChatCompletion(
          cleanKey,
          modelId,
          systemPrompt,
          history,
          userText,
          controller.signal,
        ),
      maxCandidates: 4,
    });
  } finally {
    window.clearTimeout(timeout);
  }
}

export interface ServerChatStatus {
  hasServerGeminiKey: boolean;
  hasServerGroqKey: boolean;
}

export async function fetchServerChatStatus(): Promise<ServerChatStatus> {
  if (typeof window === "undefined") {
    return { hasServerGeminiKey: false, hasServerGroqKey: false };
  }
  if (window.location.hostname.endsWith("github.io")) {
    return { hasServerGeminiKey: false, hasServerGroqKey: false };
  }

  try {
    const res = await fetch(`${getServerApiBase()}/api/chat`, { method: "GET" });
    const contentType = res.headers.get("content-type") || "";
    if (!res.ok || !contentType.includes("application/json")) {
      return { hasServerGeminiKey: false, hasServerGroqKey: false };
    }
    const data = (await res.json()) as Partial<ServerChatStatus>;
    return {
      hasServerGeminiKey: Boolean(data.hasServerGeminiKey),
      hasServerGroqKey: Boolean(data.hasServerGroqKey),
    };
  } catch {
    return { hasServerGeminiKey: false, hasServerGroqKey: false };
  }
}

async function tryVercelChatBackend(params: {
  provider: "gemini" | "groq";
  apiKey: string;
  accessToken?: string;
  systemPrompt: string;
  history: ArthaChatMessage[];
  userText: string;
}): Promise<{ reply: string; modelId: string; provider: "gemini" | "groq" } | null> {
  if (typeof window === "undefined") return null;
  if (window.location.hostname.endsWith("github.io")) return null;
  if (!params.accessToken) return null;

  const controller = new AbortController();
  let clientTimedOut = false;
  const timeout = window.setTimeout(() => {
    clientTimedOut = true;
    controller.abort(new Error("Request to /api/chat timed out after 32s"));
  }, 32000);

  try {
    const res = await fetch(`${getServerApiBase()}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${params.accessToken}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        provider: params.provider,
        apiKey: params.apiKey,
        systemPrompt: params.systemPrompt,
        history: params.history.slice(-8).map((m) => ({
          role: m.role,
          content: m.content,
        })),
        userText: params.userText,
      }),
    });

    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      return null;
    }

    const data = (await res.json()) as {
      reply?: string;
      modelId?: string;
      provider?: "gemini" | "groq";
      error?: string;
      retryAfterSeconds?: number;
    };

    if (!res.ok) {
      if (res.status === 401) {
        const authErr = new Error(
          data.error || "Sign in to My Real Desk to use ArthaChat Cloud AI.",
        );
        (authErr as Error & { code?: string }).code = "AUTH_REQUIRED";
        throw authErr;
      }
      if (res.status === 429) {
        const retry =
          res.headers.get("Retry-After") || data.retryAfterSeconds || 30;
        const rateErr = new Error(
          `Chat rate limit reached. Wait ${retry}s before sending another Cloud AI message.`,
        );
        (rateErr as Error & { code?: string }).code = "RATE_LIMITED";
        throw rateErr;
      }
      // If server has no API key configured and browser has none, let Quant Engine handle it
      if (res.status === 400 && /No API key configured/i.test(data.error || "")) {
        console.warn("[ArthaChat] /api/chat returned 400 (no key configured):", data.error);
        return null;
      }
      const msg = data.error || `Server /api/chat HTTP ${res.status}`;
      console.warn(`[ArthaChat] /api/chat error (HTTP ${res.status}):`, msg);
      throw new Error(msg);
    }

    if (data.reply && data.modelId) {
      return {
        reply: data.reply,
        modelId: data.modelId,
        provider: data.provider === "groq" || data.provider === "gemini"
          ? data.provider
          : params.provider,
      };
    }
    return null;
  } catch (err) {
    if (clientTimedOut) {
      const timeoutErr = new Error("Server /api/chat timed out after 45s.");
      console.warn("[ArthaChat] /api/chat timed out:", timeoutErr.message);
      throw timeoutErr;
    }
    // Ignore network/JSON parse errors only when running static local dev without /api backend
    if (err instanceof TypeError) {
      console.warn("[ArthaChat] /api/chat unreachable in static mode:", err.message);
      return null;
    }
    if (err instanceof DOMException && err.name === "AbortError") {
      console.warn("[ArthaChat] /api/chat aborted:", err.message);
      throw new Error(err.message || "Server /api/chat aborted.");
    }
    throw err;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function runArthaChatTurn(params: {
  userText: string;
  history: ArthaChatMessage[];
  ctx: CompiledDeskContext;
  strategies: BotStrategy[];
  settings: ArthaChatSettings;
  accessToken?: string;
  forceLocalQuantOnly?: boolean;
  onSaveStrategyCommand: (s: NewBotStrategyInput) => Promise<BotStrategy>;
  onAddRuleCommand: (ruleText: string) => void;
}): Promise<{
  reply: string;
  engineUsed: string;
  detectedModel?: string;
  usedProvider?: "gemini" | "groq";
  requiresSignInForCloud?: boolean;
  requiresPro?: boolean;
  rateLimitMessage?: string;
}> {
  const {
    userText,
    history,
    ctx,
    strategies,
    settings,
    accessToken,
    forceLocalQuantOnly = false,
    onSaveStrategyCommand,
    onAddRuleCommand,
  } = params;

  // Conversational Training ("save strategy: ..." or "add rule: ...")
  const cmd = tryParseChatSaveCommand(userText);
  if (cmd) {
    if (forceLocalQuantOnly) {
      return {
        engineUsed: "Quant Engine",
        requiresPro: true,
        reply:
          settings.language === "Hinglish"
            ? "🔒 Strategy Vault aur custom rules save karna **ArthaDesk Pro Pass** me unlocked hai. Upgrade karke aap unlimited setups & Cloud AI audit save kar sakte hain."
            : "🔒 Saving strategies to Strategy Vault or custom rules is available on **ArthaDesk Pro Pass**. Upgrade to unlock unlimited vault setups & Cloud AI audits.",
      };
    }
    if (cmd.type === "STRATEGY") {
      const saved = await onSaveStrategyCommand(cmd.strategy);
      return {
        engineUsed: "Quant Engine",
        reply:
          settings.language === "Hinglish"
            ? `✅ Strategy **${saved.name}** aapke Strategy Vault me save ho gayi!\n• Category: ${saved.category} | Regime: ${saved.market_regime} | ${saved.instruments.join("/")} (${saved.timeframe})\n• Entry: ${saved.entry_rules}\n• Ab ye strategy \`+ Log Trade\` aur \`OCR Staging\` dropdown me bhi available hai.`
            : `✅ Saved strategy **${saved.name}** to your Strategy Vault!\n• Category: ${saved.category} | Regime: ${saved.market_regime} | ${saved.instruments.join("/")} (${saved.timeframe})\n• Entry: ${saved.entry_rules}\n• It is now synced with \`+ Log Trade\` and \`OCR Staging\` dropdowns.`,
      };
    } else {
      onAddRuleCommand(cmd.ruleText);
      return {
        engineUsed: "Quant Engine",
        reply:
          settings.language === "Hinglish"
            ? `✅ New Discipline Rule save ho gaya: "${cmd.ruleText}"`
            : `✅ Added new Discipline Rule: "${cmd.ruleText}"`,
      };
    }
  }

  const languageRule =
    settings.language === "Hinglish"
      ? "Respond in crisp, natural Indian trader Hinglish (mix of clear English trading terms + conversational Hindi like 'aaj', 'dekho', 'risk'). Use ₹ formatting cleanly."
      : "Respond in crisp, concise institutional English suitable for Indian F&O and equity traders. Use ₹ formatting cleanly.";

  const isCasualGreeting =
    /^(?:hi+|hello+|hey+|namaste|hola|yo|good\s+(?:morning|afternoon|evening)|how\s+are\s+you|thanks?|thank\s+you|ok|okay|k)\b[!?. ]*$/i.test(
      userText.trim(),
    ) ||
    (userText.trim().length < 18 &&
      !/(?:pnl|p&l|trade|audit|rule|strategy|broker|groww|upstox|angel|zerodha|lot|risk|margin|expiry|sideways|trending|volatile|tax|loss|profit|win)/i.test(
        userText,
      ));

  const trimmedContext = isCasualGreeting
    ? [
        `LIVE DESK SUMMARY (${ctx.todayIST}):`,
        `Today: ${ctx.today.tradeCount}T, Net ${formatINR(ctx.today.netAfterTax, { showSign: true })}. Overall: ${ctx.overall.tradeCount}T, Net ${formatINR(ctx.overall.netAfterTax, { showSign: true })}.`,
        `Active Vault Setups: ${strategies.filter((s) => s.is_active).length} | Discipline Rules: ${ctx.audit.todayBreaches.length > 0 ? `${ctx.audit.todayBreaches.length} active breach(es)` : "All clear"}.`,
      ].join("\n")
    : ctx.contextPromptText;

  const systemPrompt = [
    "You are ArthaChat, a concise Indian Stock Market (NIFTY, SENSEX, BANKNIFTY F&O & Equity) trading coach and rule auditor inside ArthaDesk.",
    languageRule,
    "CRITICAL GUARDRAILS: Never give buy/sell calls, stock tips, or price predictions. Analyze only the user's ledger stats, ₹40 brokerage + taxes, lot sizes (NIFTY=65, SENSEX=20, BANKNIFTY=30), active Strategy Vault setups, and Discipline Rules. Keep answers crisp and concise.",
    trimmedContext,
  ].join("\n\n");

  const apiKey = forceLocalQuantOnly ? "" : getEffectiveApiKey(settings);

  if (forceLocalQuantOnly) {
    return {
      engineUsed: "Quant Engine",
      reply: generateOfflineQuantReply(userText, ctx, strategies, settings),
    };
  }

  try {
    // Prefer Vercel /api/chat backend when signed in to Supabase (protects server keys via JWT)
    const serverResult = await tryVercelChatBackend({
      provider: settings.provider,
      apiKey,
      accessToken,
      systemPrompt,
      history,
      userText,
    });
    if (serverResult) {
      if (serverResult.provider === "groq") {
        writeLocalModelCache(GROQ_MODEL_CACHE_KEY, serverResult.modelId);
        return {
          reply: serverResult.reply,
          engineUsed: `Groq · ${serverResult.modelId}`,
          detectedModel: serverResult.modelId,
          usedProvider: "groq",
        };
      }
      writeLocalModelCache(GEMINI_MODEL_CACHE_KEY, serverResult.modelId);
      return {
        reply: serverResult.reply,
        engineUsed: `Gemini · ${serverResult.modelId}`,
        detectedModel: serverResult.modelId,
        usedProvider: "gemini",
      };
    }

    if (!apiKey) {
      return {
        engineUsed: "Quant Engine",
        reply: generateOfflineQuantReply(userText, ctx, strategies, settings),
        requiresSignInForCloud: !accessToken,
      };
    }

    if (settings.provider === "groq") {
      const { reply, modelId } = await callGroq(
        apiKey,
        systemPrompt,
        history,
        userText,
      );
      return {
        reply,
        engineUsed: `Groq · ${modelId}`,
        detectedModel: modelId,
        usedProvider: "groq",
      };
    }
    const { reply, modelId } = await callGemini(
      apiKey,
      systemPrompt,
      history,
      userText,
    );
    return {
      reply,
      engineUsed: `Gemini · ${modelId}`,
      detectedModel: modelId,
      usedProvider: "gemini",
    };
  } catch (err) {
    const code = (err as Error & { code?: string })?.code;
    const errMsg = err instanceof Error ? err.message : "Cloud LLM request failed";
    console.warn("[ArthaChat] Cloud AI fallback -> Offline Quant Engine:", errMsg);
    const fallback = generateOfflineQuantReply(userText, ctx, strategies, settings);
    return {
      engineUsed: "Quant Engine",
      reply: fallback,
      requiresSignInForCloud: code === "AUTH_REQUIRED",
      rateLimitMessage: code === "RATE_LIMITED" ? errMsg : undefined,
    };
  }
}
