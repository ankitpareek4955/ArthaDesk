import type { MarketRegime, NewBotStrategyInput } from "../types/trading";

export const MARKET_REGIMES: MarketRegime[] = [
  "Trending",
  "Sideways",
  "Volatile",
  "Expiry Day",
];

export const STRATEGY_CATEGORIES = [
  "Option Buying",
  "Option Selling",
  "Scalping",
  "Swing / Equity",
] as const;

export const STARTER_16_STRATEGIES: NewBotStrategyInput[] = [
  {
    name: "9:20 ORB Breakout",
    category: "Option Buying",
    market_regime: "Trending",
    instruments: ["NIFTY", "SENSEX"],
    timeframe: "5m",
    entry_rules:
      "Mark high & low of first 5-min candle (9:15-9:20). Buy ATM/1-step ITM CE above ORB high or PE below ORB low with 5m candle close + volume expansion.",
    sl_target_rules:
      "SL at opposite end of 5m ORB candle or max 15% option premium risk; Trail 1:2 to 1:3 RR along 9 EMA.",
    avoid_conditions:
      "Wide opening candle (>0.7% index range) or chop inside PDH-PDL.",
    is_active: true,
  },
  {
    name: "VWAP Pullback & Trend Continuation",
    category: "Option Buying",
    market_regime: "Trending",
    instruments: ["NIFTY", "SENSEX", "BANKNIFTY"],
    timeframe: "5m",
    entry_rules:
      "Wait for strong directional impulse away from VWAP. Enter on controlled pullback touching VWAP/9 EMA with rejection wick in trend direction.",
    sl_target_rules:
      "SL below pullback swing candle low (spot/futures reference); Book 50% at 1:1.5, trail rest to day high/low.",
    avoid_conditions:
      "Flat horizontal VWAP with repeated upper/lower crosses on sideways days.",
    is_active: true,
  },
  {
    name: "Previous Day High/Low (PDH-PDL) Breakout",
    category: "Option Buying",
    market_regime: "Trending",
    instruments: ["NIFTY", "SENSEX"],
    timeframe: "15m",
    entry_rules:
      "Enter on decisive 15m close above PDH (CE) or below PDL (PE) after at least 15 minutes of consolidation near the level.",
    sl_target_rules:
      "SL inside prior PDH/PDL zone (max 12-18 option pts); Target next daily pivot R1/S1 or 1:2.5 RR.",
    avoid_conditions:
      "Overextended gap-up/down already >1.2% away from previous close.",
    is_active: true,
  },
  {
    name: "PDH/PDL Fakeout Trap Reversal",
    category: "Option Buying",
    market_regime: "Sideways",
    instruments: ["NIFTY", "SENSEX"],
    timeframe: "5m",
    entry_rules:
      "Price sweeps PDH/PDL slightly to grab retail liquidity and closes swiftly back inside the prior day range on 5m.",
    sl_target_rules:
      "Strict SL just beyond liquidity sweep wick; Target VWAP first, then midpoint of previous day range.",
    avoid_conditions:
      "Strong macro news breakout or heavy futures short-covering volume.",
    is_active: true,
  },
  {
    name: "9 EMA + 21 EMA Momentum Crossover",
    category: "Option Buying",
    market_regime: "Trending",
    instruments: ["NIFTY", "SENSEX"],
    timeframe: "5m",
    entry_rules:
      "Buy ATM/ITM option when 9 EMA crosses cleanly above 21 EMA (for CE) or spot breaks down with 9 EMA below 21 EMA (for PE) above/below VWAP.",
    sl_target_rules:
      "SL below 21 EMA swing; Trail stop candle-by-candle below 9 EMA until momentum stalls.",
    avoid_conditions:
      "Tangled EMAs inside tight <60-pt NIFTY range.",
    is_active: true,
  },
  {
    name: "Inside Bar Volatility Compression Breakout",
    category: "Option Buying",
    market_regime: "Volatile",
    instruments: ["NIFTY", "BANKNIFTY"],
    timeframe: "15m",
    entry_rules:
      "Spot prints 1-2 tight inside bars inside a large mother candle. Enter CE/PE on break of mother-bar high/low with expanding option delta.",
    sl_target_rules:
      "SL at inside bar midpoint/opposite edge; Target 1x mother-bar range expansion.",
    avoid_conditions:
      "Dead afternoon dull theta decay between 12:00 PM and 1:00 PM.",
    is_active: true,
  },
  {
    name: "Opening Drive Scalp (9:15 Momentum)",
    category: "Scalping",
    market_regime: "Volatile",
    instruments: ["SENSEX", "BANKNIFTY"],
    timeframe: "3m",
    entry_rules:
      "Catch immediate institutional imbalance right after 9:16-9:18 follow-through above opening 1m/3m high or low with ITM strikes.",
    sl_target_rules:
      "Hard fast SL (10-12% premium); Book quick 15-25% scalp within 5-10 minutes.",
    avoid_conditions:
      "Wide bid-ask spreads or erratic 9:15 spike wicks on budget/RBI event days.",
    is_active: true,
  },
  {
    name: "Gap-Up / Gap-Down Fill Reversal",
    category: "Option Buying",
    market_regime: "Sideways",
    instruments: ["NIFTY", "SENSEX"],
    timeframe: "5m",
    entry_rules:
      "Wait 15-30m after large opening gap. Enter counter-trend toward yesterday's close once price breaks below VWAP + 9 EMA with lower high.",
    sl_target_rules:
      "SL above opening 15m high/low; Target previous day close gap-fill zone.",
    avoid_conditions:
      "Gap-and-go days holding cleanly above first 15m high with rising OI.",
    is_active: true,
  },
  {
    name: "Narrow CPR Trend Day Setup",
    category: "Option Buying",
    market_regime: "Trending",
    instruments: ["NIFTY", "BANKNIFTY"],
    timeframe: "5m",
    entry_rules:
      "When daily Central Pivot Range (CPR) width is narrow (<0.25%), trade first clean breakout away from TC/BC pivot aligned with VWAP.",
    sl_target_rules:
      "SL inside CPR zone; Trail for big 1:3+ directional trend day move.",
    avoid_conditions:
      "Switching bias repeatedly if price re-enters middle CPR.",
    is_active: true,
  },
  {
    name: "Wide CPR Mean-Reversion Scalp",
    category: "Option Buying",
    market_regime: "Sideways",
    instruments: ["NIFTY", "SENSEX"],
    timeframe: "5m",
    entry_rules:
      "On wide CPR days, fade exhaustion reversals at R1/S1 back toward CPR center after clear bearish/bullish engulfing rejection.",
    sl_target_rules:
      "Tight SL outside R1/S1 wick; Take partial profits early at CPR edge to beat theta decay.",
    avoid_conditions:
      "Holding losing option buyers past 30 mins waiting for miracles.",
    is_active: true,
  },
  {
    name: "Institutional Round-Number Breakout (000/500)",
    category: "Scalping",
    market_regime: "Volatile",
    instruments: ["NIFTY", "SENSEX"],
    timeframe: "3m",
    entry_rules:
      "Wait for tight buildup under major strike/round levels (e.g., 26000, 84000) where call/put writers panic-cover on decisive break.",
    sl_target_rules:
      "SL 15-20 index pts back inside round number; Quick trailing exit on velocity surge.",
    avoid_conditions:
      "Entering right into overhead OI wall before confirmation break.",
    is_active: true,
  },
  {
    name: "Post-Lunch 1:15 PM Range Breakout",
    category: "Option Buying",
    market_regime: "Trending",
    instruments: ["NIFTY", "SENSEX"],
    timeframe: "5m",
    entry_rules:
      "Mark tight 11:30 AM - 1:15 PM lunch consolidation high/low. Enter ATM/ITM CE/PE on European open volume breakout.",
    sl_target_rules:
      "SL at midpoint of lunch box; Target 1:2 RR toward fresh day high/low.",
    avoid_conditions:
      "Breaking out without spot index futures participation.",
    is_active: true,
  },
  {
    name: "2:15 PM Expiry Gamma Move Scalp",
    category: "Scalping",
    market_regime: "Expiry Day",
    instruments: ["NIFTY", "SENSEX"],
    timeframe: "3m",
    entry_rules:
      "Strictly ATM or 1-step ITM strikes on expiry between 2:10-2:45 PM when spot breaks 15m tightening wedge and OI unwinds rapidly.",
    sl_target_rules:
      "Max 25% option premium SL (zero averaging); Trail aggressively every 15-20% burst.",
    avoid_conditions:
      "OTM ₹5-₹15 lottery tickets or entering mid-range before breakout.",
    is_active: true,
  },
  {
    name: "Expiry 1:30 PM ATM Straddle Decay",
    category: "Option Selling",
    market_regime: "Expiry Day",
    instruments: ["NIFTY", "SENSEX"],
    timeframe: "5m",
    entry_rules:
      "Sell ATM CE + ATM PE straddle around 1:30 PM when VIX is steady, spot stays anchored inside tight range, and PCR shows balanced writing.",
    sl_target_rules:
      "25-30% leg-wise SL in system or combined MTM stop <= ₹2,000; Exit by 3:10 PM.",
    avoid_conditions:
      "Narrow CPR breakout days or pre-event volatility spikes.",
    is_active: true,
  },
  {
    name: "9:30 AM Short Strangle With Fixed Hedges",
    category: "Option Selling",
    market_regime: "Sideways",
    instruments: ["NIFTY", "SENSEX"],
    timeframe: "5m",
    entry_rules:
      "Buy far OTM protective wings first (margin benefit + black-swan cap), then sell 15-20 delta CE & PE once morning 15m volatility cools.",
    sl_target_rules:
      "Leg-wise 35% SL + portfolio daily loss cap ₹2,000; Adjust untested side only when breakeven tested.",
    avoid_conditions:
      "Opening bare naked legs before buying protective hedge wings.",
    is_active: true,
  },
  {
    name: "Late-Day 2:45 PM Trend Reversal Squeeze",
    category: "Option Buying",
    market_regime: "Volatile",
    instruments: ["NIFTY", "SENSEX"],
    timeframe: "5m",
    entry_rules:
      "When intraday trend stalls near key support/resistance after 2:35 PM and VWAP flips on 5m close, catch rapid short-covering squeeze.",
    sl_target_rules:
      "Strict swing-low/high SL; Book fast before 3:15 PM closing auction fluctuations.",
    avoid_conditions:
      "Low-liquidity strikes or fighting strong relentless trend days.",
    is_active: true,
  },
];

export const DEFAULT_DISCIPLINE_RULES: string[] = [
  "Fixed Indian Index Lot Sizes: NIFTY = 65 qty/lot, SENSEX = 20 qty/lot, BANKNIFTY = 30 qty/lot — verify qty before firing order.",
  "Always factor ₹40 flat round-trip brokerage (₹20 buy + ₹20 sell) + statutory Govt taxes (STT, Exchange, SEBI, Stamp Duty, 18% GST) into breakeven.",
  "Hard Daily Max Loss Limit: ₹2,000 net realized loss — shut terminal immediately once hit.",
  "Two-Strike Rule: After 2 consecutive losing trades in a session, stop trading or step away for 60 minutes.",
  "Zero Revenge Lot Doubling: Never increase lot size after a red trade to recover losses faster.",
  "Mandatory System Stop-Loss: Place SL order in broker terminal immediately after entry — never keep mental SL only.",
  "Max Trades Cap: Strictly max 4 round-trip trades per day to stop overtrading and tax bleed.",
  "Expiry Discipline: Trade only ATM or 1-step ITM strikes on expiry days — avoid cheap OTM zero-hero decay traps.",
];

function normalizeRegime(raw: string): MarketRegime {
  const lower = raw.toLowerCase();
  if (lower.includes("sideway") || lower.includes("range")) return "Sideways";
  if (lower.includes("volatil")) return "Volatile";
  if (lower.includes("expir")) return "Expiry Day";
  return "Trending";
}

export function parseBulkStrategiesText(rawText: string): NewBotStrategyInput[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  // Split blocks either by `---` lines or `## Strategy:` headers
  let chunks: string[] = [];
  if (/^\s*---+\s*$/m.test(trimmed)) {
    chunks = trimmed
      .split(/^\s*---+\s*$/m)
      .map((c) => c.trim())
      .filter(Boolean);
  } else if (/^##\s*(?:Strategy\s*:)?/im.test(trimmed)) {
    chunks = trimmed
      .split(/(?=^##\s*)/im)
      .map((c) => c.trim())
      .filter(Boolean);
  } else {
    chunks = trimmed
      .split(/\n{2,}/)
      .map((c) => c.trim())
      .filter(Boolean);
  }

  const parsed: NewBotStrategyInput[] = [];

  for (const block of chunks) {
    const lines = block
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    let name = "";
    let category = "Option Buying";
    let marketRegime: MarketRegime = "Trending";
    let instruments: string[] = ["NIFTY", "SENSEX"];
    let timeframe = "5m";
    let entryRules = "";
    let slTargetRules = "";
    let avoidConditions = "";

    for (const line of lines) {
      const cleaned = line.replace(/^[-*]\s*/, "");
      const headerMatch = cleaned.match(
        /^#*\s*(?:Strategy(?:\s*Name)?\s*:)?\s*(.+)$/i,
      );

      if (/^#{1,4}\s*/.test(cleaned) || /^Strategy(?:\s*Name)?\s*:/i.test(cleaned)) {
        const candidate = (headerMatch?.[1] ?? cleaned)
          .replace(/^Strategy(?:\s*Name)?\s*:\s*/i, "")
          .trim();
        if (candidate && !name) {
          name = candidate;
          continue;
        }
      }

      const kv = cleaned.match(/^([A-Za-z &/+-]+?)\s*:\s*(.+)$/);
      if (kv) {
        const key = kv[1].trim().toLowerCase();
        const val = kv[2].trim();
        if (key === "name" || key === "strategy" || key === "title" || key === "setup") {
          name = val;
        } else if (key.includes("categor") || key === "type") {
          category = val;
        } else if (key.includes("regime") || key.includes("market")) {
          marketRegime = normalizeRegime(val);
        } else if (key.includes("instrument") || key.includes("symbol") || key.includes("index")) {
          instruments = val
            .split(/[,/|]+/)
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean);
        } else if (key.includes("time") || key === "tf") {
          timeframe = val;
        } else if (key.includes("entry") || key.includes("rule")) {
          entryRules = entryRules ? `${entryRules} ${val}` : val;
        } else if (key.includes("sl") || key.includes("stop") || key.includes("target") || key.includes("exit")) {
          slTargetRules = slTargetRules ? `${slTargetRules} ${val}` : val;
        } else if (key.includes("avoid") || key.includes("skip") || key.includes("filter")) {
          avoidConditions = avoidConditions ? `${avoidConditions} ${val}` : val;
        }
      } else if (!name) {
        name = cleaned.replace(/^#+\s*/, "").trim();
      } else if (!entryRules) {
        entryRules = cleaned;
      } else {
        entryRules += ` ${cleaned}`;
      }
    }

    if (!name) continue;
    parsed.push({
      name: name.slice(0, 90),
      category,
      market_regime: marketRegime,
      instruments: instruments.length > 0 ? instruments : ["NIFTY", "SENSEX"],
      timeframe: timeframe || "5m",
      entry_rules: entryRules || "Follow price action confirmation with volume.",
      sl_target_rules: slTargetRules || "Fixed system SL + 1:2 RR trail.",
      avoid_conditions: avoidConditions || "Avoid chop & sideways no-volume windows.",
      is_active: true,
    });
  }

  return parsed;
}
