import {
  STRATEGY_PRESETS,
  type BrokerName,
  type SegmentType,
} from "../types/trading";
import { detectIndexSpec } from "./growwScreenshotParser";

export interface ParsedVoiceTrade {
  brokerName?: BrokerName;
  symbol: string;
  segment: SegmentType;
  lotSize: number;
  lots: number;
  qty: number;
  buyAvg: number | null;
  sellAvg: number | null;
  grossPnl: number | null;
  marginUsed: number | null;
  turnover: number | null;
  strategy: string | null;
  notes: string;
}

const NUMBER_WORDS: Record<string, string> = {
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
};

function normalizeTranscript(raw: string): string {
  let text = raw.trim();
  for (const [word, digit] of Object.entries(NUMBER_WORDS)) {
    text = text.replace(new RegExp(`\\b${word}\\b`, "gi"), digit);
  }
  return text
    .replace(/\bcall\s+option\b/gi, "Call")
    .replace(/\bput\s+option\b/gi, "Put")
    .replace(/\bc\s*e\b/gi, "CE")
    .replace(/\bp\s*e\b/gi, "PE")
    .replace(/\bbank\s+nifty\b/gi, "BANKNIFTY")
    .replace(/\bsense\s*x\b/gi, "SENSEX");
}

function detectSpokenBroker(lower: string): BrokerName | undefined {
  if (lower.includes("groww") || lower.includes("grow")) return "Groww";
  if (lower.includes("upstox") || lower.includes("upstock")) return "Upstox";
  if (lower.includes("angel")) return "Angel One";
  if (lower.includes("zerodha") || lower.includes("kite")) return "Zerodha";
  return undefined;
}

function detectSpokenStrategy(lower: string): string | null {
  if (lower.includes("orb")) return "ORB Breakout";
  if (lower.includes("vwap")) return "VWAP Rejection";
  if (lower.includes("ema")) return "EMA Crossover";
  if (lower.includes("support") || lower.includes("resistance")) {
    return "Support / Resistance";
  }
  if (
    lower.includes("gamma") ||
    lower.includes("straddle") ||
    lower.includes("expiry")
  ) {
    return "Expiry Gamma / Straddle";
  }
  if (lower.includes("scalp") || lower.includes("momentum")) {
    return "Momentum Scalp";
  }
  if (lower.includes("trend")) return "Trend Continuation";
  for (const preset of STRATEGY_PRESETS) {
    if (lower.includes(preset.toLowerCase())) return preset;
  }
  return null;
}

/**
 * Parses natural Indian F&O voice phrases into structured trade fields.
 * Examples:
 * - "NIFTY 26000 Call 1 lot buy 81.10 sell 85.70 ORB strategy Groww"
 * - "SENSEX 83800 Put 2 lots buy 120 sell 150 VWAP"
 */
export function parseVoiceTradeTranscript(raw: string): ParsedVoiceTrade {
  const normalized = normalizeTranscript(raw);
  const lower = normalized.toLowerCase();

  const brokerName = detectSpokenBroker(lower);
  const { lotSize, segment, indexLabel } = detectIndexSpec(normalized);

  // Extract strike price (e.g. 26000, 83800, 52400) + Call/Put/CE/PE
  const strikeMatch = normalized.match(
    /\b(1\d{4}|[2-9]\d{4})\s*(Call|Put|CE|PE|FUT)?\b/i,
  );
  const optTypeMatch = normalized.match(/\b(Call|Put|CE|PE|FUT)\b/i);
  const strikePart = strikeMatch?.[1] ?? "";
  const optPart = strikeMatch?.[2] ?? optTypeMatch?.[1] ?? "";
  const symbol = [
    ["NIFTY", "BANKNIFTY", "SENSEX", "FINNIFTY", "MIDCPNIFTY", "BANKEX"].includes(
      indexLabel,
    )
      ? indexLabel
      : "NIFTY",
    strikePart,
    optPart ? optPart.toUpperCase() : "",
  ]
    .filter(Boolean)
    .join(" ");

  // Lots or direct quantity
  const lotsMatch = lower.match(/(\d+(?:\.\d+)?)\s*lots?\b/);
  const qtyMatch = lower.match(/(?:qty|quantity|shares)\s*(\d+)/);

  let lots = 1;
  let qty = lotSize;
  if (qtyMatch) {
    qty = Math.max(1, Math.round(Number(qtyMatch[1])));
    lots = Math.max(1, Math.round(qty / lotSize));
  } else if (lotsMatch) {
    lots = Math.max(1, Math.round(Number(lotsMatch[1])));
    qty = lots * lotSize;
  }

  // Buy avg / Sell avg
  const buyMatch = lower.match(
    /(?:buy|bought|entry)\s*(?:at|avg|average|price|for)?\s*(?:₹|rs\.?)?\s*(\d+(?:\.\d+)?)/,
  );
  const sellMatch = lower.match(
    /(?:sell|sold|exit)\s*(?:at|avg|average|price|for)?\s*(?:₹|rs\.?)?\s*(\d+(?:\.\d+)?)/,
  );

  const buyAvg = buyMatch ? Number(Number(buyMatch[1]).toFixed(2)) : null;
  const sellAvg = sellMatch ? Number(Number(sellMatch[1]).toFixed(2)) : null;

  let grossPnl: number | null = null;
  if (buyAvg !== null && sellAvg !== null) {
    grossPnl = Number(((sellAvg - buyAvg) * qty).toFixed(2));
  } else {
    const profitMatch = lower.match(
      /(?:profit|pnl|made|won)\s*(?:of)?\s*(?:₹|rs\.?)?\s*(\d+(?:\.\d+)?)/,
    );
    const lossMatch = lower.match(
      /(?:loss|lost)\s*(?:of)?\s*(?:₹|rs\.?)?\s*(\d+(?:\.\d+)?)/,
    );
    if (profitMatch) grossPnl = Number(Number(profitMatch[1]).toFixed(2));
    else if (lossMatch) grossPnl = -Number(Number(lossMatch[1]).toFixed(2));
  }

  const marginUsed =
    buyAvg !== null && buyAvg > 0 ? Number((buyAvg * qty).toFixed(2)) : null;
  const turnover =
    buyAvg !== null && sellAvg !== null
      ? Number(((buyAvg + sellAvg) * qty).toFixed(2))
      : null;

  const strategy = detectSpokenStrategy(lower);

  const noteParts = [`${symbol} (${lots} Lot${lots === 1 ? "" : "s"} · Qty ${qty})`];
  if (buyAvg !== null && sellAvg !== null) {
    noteParts.push(`Buy ₹${buyAvg.toFixed(2)} → Sell ₹${sellAvg.toFixed(2)}`);
  }

  return {
    brokerName,
    symbol,
    segment,
    lotSize,
    lots,
    qty,
    buyAvg,
    sellAvg,
    grossPnl,
    marginUsed,
    turnover,
    strategy,
    notes: noteParts.join(" · "),
  };
}
