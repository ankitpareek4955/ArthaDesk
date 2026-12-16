import type { Page } from "tesseract.js";
import type { BrokerName, SegmentType, TaxBreakdown } from "../types/trading";
import { getTodayIST } from "./formatters";
import { estimateGrowwCharges } from "./growwCharges";
import { inferExpiryDay } from "./ledgerAnalytics";

export const LOT_SIZE_MAP: Record<string, number> = {
  NIFTY: 65,
  SENSEX: 20,
  BANKNIFTY: 30,
  FINNIFTY: 65,
  MIDCPNIFTY: 120,
  BANKEX: 30,
  EQUITY: 1,
};

export interface OcrBbox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrWordToken {
  text: string;
  bbox: OcrBbox;
  confidence: number;
}

export interface ReconstructedRow {
  rowIndex: number;
  midY: number;
  words: OcrWordToken[];
  text: string;
}

export interface StagedScreenshotTrade {
  localId: string;
  sourceImageId: string;
  entry_date: string;
  symbol: string;
  segment: SegmentType;
  lotSize: number;
  qty: number;
  buyAvg: number;
  sellAvg: number;
  ltpEstimate: number;
  marginUsed: number;
  isMarginEstimated: boolean;
  grossPnl: number;
  totalCharges: number;
  chargesEstimated: boolean;
  brokerage: number;
  govtTaxes: number;
  netAfterTax: number;
  strategy: string;
  mistakeTag: string;
  isExpiryDay: boolean;
  rawPnlToken?: string;
  autoCorrectedNote?: string;
}

export interface UniversalOcrResult {
  detectedBroker: BrokerName | null;
  tradeDate: string;
  screenTotalPnl: number | null;
  screenTotalCharges: number | null;
  extractedBalance: number | null;
  verifiedVsScreenTotal: boolean;
  verificationMessage: string | null;
  trades: StagedScreenshotTrade[];
  rawText: string;
  reconstructedLines: string[];
}

// Legacy single-trade interfaces preserved for compatibility
export interface ParsedGrowwScreenshot {
  brokerName: BrokerName;
  symbol: string;
  segment: SegmentType;
  lotSize: number;
  tradeDate: string;
  buyAvg: number;
  sellAvg: number;
  qty: number;
  tradeCount: number;
  extractedRealisedPnl: number | null;
  extractedNetRealisedPnl: number | null;
  totalCharges: number;
  rawText: string;
}

export type ParsedBrokerScreenshot = ParsedGrowwScreenshot;

export interface ComputedScreenshotMetrics {
  lotSize: number;
  lotsTraded: number;
  marginUsed: number;
  sellValue: number;
  grossPnl: number;
  brokerage: number;
  govtTaxes: number;
  netWonAfterTaxes: number;
  tradeRoiPct: number;
  pnlMismatchWarning: string | null;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const round2 = (n: number) => Number((Number.isFinite(n) ? n : 0).toFixed(2));

export function detectIndexSpec(symbolOrText: string): {
  lotSize: number;
  segment: SegmentType;
  indexLabel: string;
} {
  const upper = symbolOrText.toUpperCase();
  if (upper.includes("BANKNIFTY") || upper.includes("BANK NIFTY")) {
    return {
      lotSize: LOT_SIZE_MAP.BANKNIFTY,
      segment: "BANKNIFTY F&O",
      indexLabel: "BANKNIFTY",
    };
  }
  if (upper.includes("MIDCPNIFTY")) {
    return {
      lotSize: LOT_SIZE_MAP.MIDCPNIFTY,
      segment: "NIFTY F&O",
      indexLabel: "MIDCPNIFTY",
    };
  }
  if (upper.includes("FINNIFTY")) {
    return {
      lotSize: LOT_SIZE_MAP.FINNIFTY,
      segment: "NIFTY F&O",
      indexLabel: "FINNIFTY",
    };
  }
  if (upper.includes("BANKEX")) {
    return {
      lotSize: LOT_SIZE_MAP.BANKEX,
      segment: "SENSEX F&O",
      indexLabel: "BANKEX",
    };
  }
  if (upper.includes("SENSEX")) {
    return {
      lotSize: LOT_SIZE_MAP.SENSEX,
      segment: "SENSEX F&O",
      indexLabel: "SENSEX",
    };
  }
  if (upper.includes("NIFTY")) {
    return {
      lotSize: LOT_SIZE_MAP.NIFTY,
      segment: "NIFTY F&O",
      indexLabel: "NIFTY",
    };
  }
  if (
    /\b(CALL|PUT|CE|PE|FUT|FUTURES)\b/i.test(upper) ||
    /\d{3,6}(CE|PE|FUT)\b/i.test(upper)
  ) {
    return { lotSize: 1, segment: "Stock Options", indexLabel: "F&O" };
  }
  if (upper.includes("INTRADAY") || /\bMIS\b/.test(upper)) {
    return {
      lotSize: LOT_SIZE_MAP.EQUITY,
      segment: "Equity Intraday",
      indexLabel: "EQUITY",
    };
  }
  return {
    lotSize: LOT_SIZE_MAP.EQUITY,
    segment: "Equity Delivery",
    indexLabel: "EQUITY",
  };
}

/**
 * Extracts flattened word tokens + bounding boxes from Tesseract v7 Page output.
 */
export function extractWordTokensFromPage(page: Partial<Page>): OcrWordToken[] {
  const out: OcrWordToken[] = [];
  if (Array.isArray(page.blocks)) {
    for (const block of page.blocks) {
      for (const para of block.paragraphs ?? []) {
        for (const line of para.lines ?? []) {
          for (const word of line.words ?? []) {
            if (word.text?.trim() && word.bbox) {
              out.push({
                text: word.text.trim(),
                bbox: word.bbox,
                confidence: word.confidence ?? 0,
              });
            }
          }
        }
      }
    }
  }
  if (out.length === 0 && Array.isArray((page as { words?: OcrWordToken[] }).words)) {
    for (const w of (page as { words: OcrWordToken[] }).words) {
      if (w.text?.trim() && w.bbox) out.push(w);
    }
  }
  return out;
}

/**
 * Spatial Row-Reconstruction Engine:
 * Groups words into visual horizontal rows using 0.6 * medianWordHeight tolerance
 * and sorts every row left-to-right by x0.
 */
export function reconstructSpatialRows(
  words: OcrWordToken[],
  fallbackText = "",
): ReconstructedRow[] {
  const cleanWords = words.filter(
    (w) => w.text.trim().length > 0 && w.bbox.y1 >= w.bbox.y0,
  );

  if (cleanWords.length === 0) {
    return fallbackText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((text, idx) => ({
        rowIndex: idx,
        midY: idx * 20,
        words: [],
        text,
      }));
  }

  const heights = cleanWords
    .map((w) => Math.max(4, w.bbox.y1 - w.bbox.y0))
    .sort((a, b) => a - b);
  const medianHeight = Math.max(
    8,
    heights[Math.floor(heights.length / 2)] ?? 14,
  );
  const yTolerance = medianHeight * 0.6;

  const sortedByY = [...cleanWords].sort(
    (a, b) => (a.bbox.y0 + a.bbox.y1) / 2 - (b.bbox.y0 + b.bbox.y1) / 2,
  );

  const rowGroups: { anchorMidY: number; words: OcrWordToken[] }[] = [];

  for (const word of sortedByY) {
    const midY = (word.bbox.y0 + word.bbox.y1) / 2;
    let bestGroup: { anchorMidY: number; words: OcrWordToken[] } | null = null;
    let bestDist = Infinity;

    for (const g of rowGroups) {
      const dist = Math.abs(midY - g.anchorMidY);
      if (dist <= yTolerance && dist < bestDist) {
        bestDist = dist;
        bestGroup = g;
      }
    }

    if (bestGroup) {
      const n = bestGroup.words.length;
      bestGroup.anchorMidY = (bestGroup.anchorMidY * n + midY) / (n + 1);
      bestGroup.words.push(word);
    } else {
      rowGroups.push({ anchorMidY: midY, words: [word] });
    }
  }

  return rowGroups
    .sort((a, b) => a.anchorMidY - b.anchorMidY)
    .map((g, idx) => {
      const sortedX = [...g.words].sort((a, b) => a.bbox.x0 - b.bbox.x0);
      return {
        rowIndex: idx,
        midY: g.anchorMidY,
        words: sortedX,
        text: sortedX.map((w) => w.text).join(" "),
      };
    });
}

/**
 * Strips browser URLs, OS taskbars, navigation tabs, and live spot ticker bars.
 */
function isNoiseRow(text: string): boolean {
  const t = text.trim();
  if (!t) return true;
  if (/https?:\/\/|localhost:\d+|\.in\/|\.com\/|groww\.in|kite\.zerodha|upstox\.com|angelone/i.test(t)) {
    return true;
  }
  if (/^(?:eng\s+in|wi-fi|\d{1,2}:\d{2}(?:\s*[ap]m)?|\d{2}-\d{2}-\d{4})$/i.test(t)) {
    return true;
  }
  const navMatches = t.match(
    /\b(explore|dashboard|orders|holdings|positions|bids|funds|profile|watchlist|portfolio|markets|discover)\b/gi,
  );
  if (
    navMatches &&
    navMatches.length >= 2 &&
    !/\b(CE|PE|CALL|PUT|FUT)\b|\d{4,6}/i.test(t)
  ) {
    return true;
  }

  // Live spot index ticker bars (e.g. "NIFTY 50 24,619.00 +120.50 (+0.49%)") without option/fut/qty
  const isSpotIndex =
    /\b(NIFTY\s*50|SENSEX|BANK\s*NIFTY|FINNIFTY|INDIA\s*VIX)\b/i.test(t) &&
    !/\b(CE|PE|CALL|PUT|FUT|FUTURES)\b/i.test(t) &&
    !/\b\d{4,6}(CE|PE|FUT)\b/i.test(t);
  if (isSpotIndex && /[+-]?\d+(?:\.\d+)?\s*%/.test(t)) {
    return true;
  }

  return false;
}

/**
 * Universal Indian currency & sign sanitizer.
 * Handles +₹1,250.50, -₹840.00, ₹-840.00, (840.00), and common Tesseract ₹ misreads (R, F, z, ¥, %).
 */
export function parseSanitizedNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  let s = raw.trim();
  if (!s) return null;

  let isNegative = false;
  if (/^\(.*\)$/.test(s)) {
    isNegative = true;
    s = s.slice(1, -1).trim();
  }
  if (/^[₹RsFz¥%\s]*-/.test(s) || /^-[₹RsFz¥%\s]*/.test(s)) {
    isNegative = true;
  }

  // Strip currency symbols / OCR artifacts (₹ misread as R, Rs, F, z, ¥, %)
  s = s
    .replace(/[₹¥%]/g, "")
    .replace(/\bRs\.?/gi, "")
    .replace(/^([+-]?)\s*[RFz]+\s*(?=\d)/i, "$1")
    .replace(/[+-]/g, "")
    .replace(/,/g, "")
    .replace(/\s+/g, "");

  if (!/^\d+(?:\.\d+)?$/.test(s)) return null;
  const val = Number(s);
  if (!Number.isFinite(val)) return null;
  return isNegative ? -val : val;
}

function parseOCRDateToISO(raw: string | undefined): string | null {
  if (!raw) return null;
  const s = raw.trim();

  const ymd = s.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (ymd) {
    const m = Number(ymd[2]);
    const d = Number(ymd[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${ymd[1]}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }

  const dMon = s.match(
    /(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*[\s,'-]*(\d{2,4})?/i,
  );
  if (dMon) {
    const day = Number(dMon[1]);
    const month = MONTH_MAP[dMon[2].toLowerCase().slice(0, 3)];
    const defaultYear = Number(getTodayIST().slice(0, 4));
    let year = dMon[3] ? Number(dMon[3]) : defaultYear;
    if (year < 100) year += 2000;
    if (month && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  const dmy = s.match(/(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  return null;
}

export function detectBrokerFromText(rawText: string): BrokerName | null {
  const lower = rawText.toLowerCase();
  if (
    lower.includes("zerodha") ||
    lower.includes("kite") ||
    lower.includes("console")
  ) {
    return "Zerodha";
  }
  if (lower.includes("upstox")) return "Upstox";
  if (
    lower.includes("angel one") ||
    lower.includes("angelone") ||
    lower.includes("angel broking")
  ) {
    return "Angel One";
  }
  if (lower.includes("groww")) return "Groww";
  return null;
}

type ColumnRole = "symbol" | "qty" | "buyAvg" | "sellAvg" | "pnl" | "charges";

interface HeaderColumnSpec {
  role: ColumnRole;
  centerX: number;
  minX: number;
  maxX: number;
}

function classifyHeaderToken(phrase: string): ColumnRole | null {
  const p = phrase.toLowerCase().replace(/[^a-z0-9&/\s]/g, "").trim();
  if (/^(contract|symbol|instrument|scrip|stock|tradingsymbol|product)$/.test(p)) {
    return "symbol";
  }
  if (/^(qty|quantity|shares|pos|position|net\s*qty|buy\s*qty)$/.test(p)) {
    return "qty";
  }
  if (
    /^(buy\s*avg|avg|avg\.?\s*buy|buy\s*price|entry|avg\s*cost|buy)$/.test(p)
  ) {
    return "buyAvg";
  }
  if (
    /^(sell\s*avg|ltp|market|avg\.?\s*sell|sell\s*price|exit|cmp|sell)$/.test(p)
  ) {
    return "sellAvg";
  }
  if (
    /^(p&l|p\/l|pnl|returns?|realis[ea]d|profit|booked|m2m|net\s*p&l)$/.test(
      p,
    )
  ) {
    return "pnl";
  }
  if (/^(charges|fees|taxes|brokerage)$/.test(p)) {
    return "charges";
  }
  return null;
}

function detectHeaderColumns(row: ReconstructedRow): HeaderColumnSpec[] | null {
  if (row.words.length === 0) return null;
  const found: { role: ColumnRole; centerX: number }[] = [];

  for (let i = 0; i < row.words.length; i++) {
    const w1 = row.words[i];
    const w2 = row.words[i + 1];
    let role = w2 ? classifyHeaderToken(`${w1.text} ${w2.text}`) : null;
    let spanEnd = w1.bbox.x1;

    if (role && w2) {
      spanEnd = w2.bbox.x1;
      i += 1;
    } else {
      role = classifyHeaderToken(w1.text);
    }

    if (role && !found.some((f) => f.role === role)) {
      found.push({ role, centerX: (w1.bbox.x0 + spanEnd) / 2 });
    }
  }

  if (found.length < 2) return null;
  const sorted = [...found].sort((a, b) => a.centerX - b.centerX);

  return sorted.map((col, idx) => {
    const prevMid =
      idx === 0 ? -Infinity : (sorted[idx - 1].centerX + col.centerX) / 2;
    const nextMid =
      idx === sorted.length - 1
        ? Infinity
        : (col.centerX + sorted[idx + 1].centerX) / 2;
    return {
      role: col.role,
      centerX: col.centerX,
      minX: prevMid,
      maxX: nextMid,
    };
  });
}

function extractUniversalSymbol(text: string): string | null {
  // 1. Options contract (any symbol + optional expiry + 3-6 digit strike + CE/PE/CALL/PUT)
  const optSpaced = text.match(
    /\b([A-Z][A-Z0-9&-]{1,14}(?:\s+\d{1,2}\s*(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)(?:\s*'?\d{2,4})?|\s+\d{1,2}\s*[A-Z]{3}|\s+(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC))?\s+\d{3,6}\s*(?:CE|PE|CALL|PUT))\b/i,
  );
  if (optSpaced) {
    return optSpaced[1].replace(/\s{2,}/g, " ").trim();
  }

  // 2. Compact Kite / Broker option ticker (e.g. NIFTY26DEC26000CE, SENSEX25D1881500PE)
  const optCompact = text.match(
    /\b([A-Z]{2,12}\d{1,4}(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC|[A-Z])\d{3,6}(?:CE|PE|FUT))\b/i,
  );
  if (optCompact) {
    return optCompact[1].trim();
  }

  // 3. Futures contract (any symbol + optional expiry + FUT/FUTURES)
  const futMatch = text.match(
    /\b([A-Z][A-Z0-9&-]{1,14}(?:\s+\d{1,2})?(?:\s+(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)(?:\s*'?\d{2,4})?)?\s+(?:FUT|FUTURES))\b/i,
  );
  if (futMatch) {
    return futMatch[1].replace(/\s{2,}/g, " ").trim();
  }

  return null;
}

function isSummaryOrTotalLabel(text: string): boolean {
  return /\b(overall\s*p&l|total\s*p&l|net\s*realis[ea]d|realis[ea]d\s*p&l|day'?s?\s*p&l|booked\s*p&l|total\s*charges|available\s*(?:cash|margin|balance|funds)|opening\s*balance|total\s*returns)\b/i.test(
    text,
  );
}

/**
 * Generates candidate correction values when Tesseract misreads ₹ as leading 2 or 7
 * immediately after +/- (e.g. "+2202.00" -> 202.00 or "-2840.00" -> -840.00).
 */
function stripSuspiciousRupeeDigit(rawToken: string): number | null {
  const m = rawToken
    .trim()
    .match(/^([+-]?)\s*([27])(\d{2,}(?:,\d{3})*(?:\.\d{1,2})?)$/);
  if (!m) return null;
  const candidate = parseSanitizedNumber(`${m[1]}${m[3]}`);
  return candidate;
}

function buildTradeMath(params: {
  sourceImageId: string;
  entryDate: string;
  symbol: string;
  qtyInput: number;
  buyAvg: number;
  sellAvg: number;
  ltpEstimate: number;
  grossPnlInput: number | null;
  explicitCharges: number | null;
  rawPnlToken?: string;
}): StagedScreenshotTrade {
  const { lotSize, segment } = detectIndexSpec(params.symbol);
  const isFno = segment !== "Equity Delivery" && segment !== "Equity Intraday";

  const qty =
    params.qtyInput > 0 ? Math.round(params.qtyInput) : isFno ? lotSize : 1;
  const buyAvg = round2(Math.max(0, params.buyAvg));
  const sellAvg = round2(Math.max(0, params.sellAvg));
  const ltpEstimate = round2(Math.max(0, params.ltpEstimate));

  let grossPnl = 0;
  if (buyAvg > 0 && sellAvg > 0 && qty > 0) {
    grossPnl =
      params.grossPnlInput !== null
        ? round2(params.grossPnlInput)
        : round2((sellAvg - buyAvg) * qty);
  } else {
    grossPnl = round2(params.grossPnlInput ?? 0);
  }

  let marginUsed = 0;
  let isMarginEstimated = false;
  if (buyAvg > 0 && qty > 0) {
    marginUsed = round2(buyAvg * qty);
  } else if (ltpEstimate > 0 && qty > 0) {
    marginUsed = round2(ltpEstimate * qty);
    isMarginEstimated = true;
  } else if (grossPnl !== 0) {
    marginUsed = round2(Math.max(1000, Math.abs(grossPnl) * 4));
    isMarginEstimated = true;
  }

  let totalCharges = 0;
  let chargesEstimated = false;
  let brokerage = segment === "Equity Delivery" ? 0 : 40;
  let govtTaxes = 0;

  if (params.explicitCharges !== null && params.explicitCharges > 0) {
    totalCharges = round2(params.explicitCharges);
    brokerage = segment === "Equity Delivery" ? 0 : Math.min(40, totalCharges);
    govtTaxes = round2(Math.max(0, totalCharges - brokerage));
  } else {
    const turnover =
      buyAvg > 0 && sellAvg > 0
        ? (buyAvg + sellAvg) * qty
        : marginUsed > 0
          ? marginUsed * 2
          : undefined;
    const est = estimateGrowwCharges({
      segment,
      grossPnl,
      marginUsed,
      turnoverOverride: turnover,
      orderCount: 2,
      isFutures: /\bFUT\b/i.test(params.symbol),
    });
    totalCharges = est.total;
    brokerage = est.brokerage;
    govtTaxes = est.govtTaxesTotal;
    chargesEstimated = true;
  }

  const netAfterTax = round2(grossPnl - totalCharges);

  return {
    localId: `ocr-${crypto.randomUUID()}`,
    sourceImageId: params.sourceImageId,
    entry_date: params.entryDate,
    symbol: params.symbol,
    segment,
    lotSize,
    qty,
    buyAvg,
    sellAvg,
    ltpEstimate,
    marginUsed,
    isMarginEstimated,
    grossPnl,
    totalCharges,
    chargesEstimated,
    brokerage,
    govtTaxes,
    netAfterTax,
    strategy: "",
    mistakeTag: "Followed Plan",
    isExpiryDay: inferExpiryDay({
      date: params.entryDate,
      segment,
      text: params.symbol,
    }),
    rawPnlToken: params.rawPnlToken,
  };
}

/**
 * Universal Broker-Agnostic Spatial OCR Parser
 * Extracts single or multiple trades across Groww, Zerodha (Kite/Console), Upstox, and Angel One
 * across dark/light themes, P&L statements, Positions tabs, and Order books.
 */
export function parseUniversalScreenshotOCR(
  page: Partial<Page>,
  options: { sourceImageId?: string; fallbackDate?: string } = {},
): UniversalOcrResult {
  const sourceImageId = options.sourceImageId ?? "img-1";
  const rawText = page.text ?? "";
  const words = extractWordTokensFromPage(page);
  const allRows = reconstructSpatialRows(words, rawText);
  const cleanRows = allRows.filter((r) => !isNoiseRow(r.text));
  const reconstructedLines = cleanRows.map((r) => r.text);

  const detectedBroker = detectBrokerFromText(rawText);

  // Extract screen trade date
  const buyDateMatch = rawText.match(
    /(?:Buy|Entry|Trade|Sell|Exit)\s*date[:\s]*([0-9]{1,2}\s+[A-Za-z]{3,9}(?:\s+'?\d{2,4})?|[0-9]{1,2}[-/][0-9]{1,2}[-/][0-9]{2,4})/i,
  );
  const anyDateMatch = rawText.match(
    /(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:\s+'?\d{2,4})?|\d{4}-\d{2}-\d{2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4})/i,
  );
  const tradeDate =
    parseOCRDateToISO(buyDateMatch?.[1]) ??
    parseOCRDateToISO(anyDateMatch?.[1]) ??
    options.fallbackDate ??
    getTodayIST();

  // Extract screen-level aggregate totals & funds
  const totalPnlMatch = rawText.match(
    /(?:Overall\s*P\s*[&\/]?\s*L|Total\s*P\s*[&\/]?\s*L|Day'?s?\s*P\s*[&\/]?\s*L|(?<!Net\s)Realis[ea]d\s*P\s*[&\/]?\s*L|Booked\s*P\s*[&\/]?\s*L|Total\s*Returns)[:\s]*([+-]?\s*(?:[₹RsFz¥%]\.?)?\s*\(?[\d,]+(?:\.\d{1,2})?\)?)/i,
  );
  const screenTotalPnl = parseSanitizedNumber(totalPnlMatch?.[1]);

  const chargesMatch = rawText.match(
    /(?:Total\s*Charges|Brokerage\s*[&+]\s*Taxes|Taxes\s*[&+]\s*Charges|Charges\s*[&+]\s*Taxes|Charges)[:\s]*([+-]?\s*(?:[₹RsFz¥%]\.?)?\s*[\d,]+(?:\.\d{1,2})?)/i,
  );
  const screenTotalChargesRaw = parseSanitizedNumber(chargesMatch?.[1]);
  const screenTotalCharges =
    screenTotalChargesRaw !== null ? Math.abs(screenTotalChargesRaw) : null;

  const balanceMatch = rawText.match(
    /(?:Available\s*(?:Margin|Cash|Balance|Funds)|Funds\s*Available|Margin\s*Available|Opening\s*Balance)[:\s]*([+-]?\s*(?:[₹RsFz¥%]\.?)?\s*[\d,]+(?:\.\d{1,2})?)/i,
  );
  const extractedBalanceRaw = parseSanitizedNumber(balanceMatch?.[1]);
  const extractedBalance =
    extractedBalanceRaw !== null && extractedBalanceRaw >= 0
      ? extractedBalanceRaw
      : null;

  // Spatial Table Extraction pass
  let activeHeaderCols: HeaderColumnSpec[] | null = null;
  const stagedTrades: StagedScreenshotTrade[] = [];

  for (let i = 0; i < cleanRows.length; i++) {
    const row = cleanRows[i];
    const headerSpec = detectHeaderColumns(row);
    if (headerSpec) {
      activeHeaderCols = headerSpec;
      continue;
    }

    if (isSummaryOrTotalLabel(row.text)) continue;

    // Look for Options/Futures symbol on this row (or Equity inside an active table header)
    let symbol = extractUniversalSymbol(row.text);

    // Handle 2-line wrapped symbols (e.g. Kite/Upstox mobile puts contract on row i and strike/qty/P&L on row i+1)
    let consumedNextRow = false;
    if (!symbol && activeHeaderCols && row.words.length > 0) {
      const symCol = activeHeaderCols.find((c) => c.role === "symbol");
      const symWords = symCol
        ? row.words.filter((w) => {
            const cx = (w.bbox.x0 + w.bbox.x1) / 2;
            return cx >= symCol.minX && cx <= symCol.maxX;
          })
        : row.words.filter((w) => /^[A-Z&-]{2,}$/.test(w.text));
      const candidateText = symWords.map((w) => w.text).join(" ").trim();
      const hasNumbersInOtherCols = row.words.some(
        (w) => !symWords.includes(w) && parseSanitizedNumber(w.text) !== null,
      );

      if (
        candidateText &&
        hasNumbersInOtherCols &&
        !/^(total|overall|buy|sell|open|closed|intraday|delivery|nfo|nse|bse|bfo|mis|nrml|cnc)$/i.test(
          candidateText,
        )
      ) {
        symbol = candidateText.replace(/\s{2,}/g, " ");
      }
    }

    if (!symbol) continue;

    // Check if numbers/avg sit on the next row (mobile card layout: symbol on row i, P&L/Qty on row i+1)
    let valueRow = row;
    const rowNumsCount = row.words.filter(
      (w) => parseSanitizedNumber(w.text) !== null && !symbol!.includes(w.text),
    ).length;
    if (
      rowNumsCount === 0 &&
      i + 1 < cleanRows.length &&
      !isSummaryOrTotalLabel(cleanRows[i + 1].text) &&
      !extractUniversalSymbol(cleanRows[i + 1].text)
    ) {
      valueRow = cleanRows[i + 1];
      consumedNextRow = true;
    }

    let qty = 0;
    let buyAvg = 0;
    let sellAvg = 0;
    let ltpEstimate = 0;
    let grossPnl: number | null = null;
    let rowCharges: number | null = null;
    let rawPnlToken: string | undefined;

    if (activeHeaderCols && valueRow.words.length > 0) {
      for (const col of activeHeaderCols) {
        if (col.role === "symbol") continue;
        const colTokens = valueRow.words.filter((w) => {
          const cx = (w.bbox.x0 + w.bbox.x1) / 2;
          return cx >= col.minX && cx <= col.maxX;
        });
        for (const tok of colTokens) {
          if (symbol.includes(tok.text)) continue;
          const n = parseSanitizedNumber(tok.text);
          if (n === null) continue;
          if (col.role === "qty" && qty === 0) qty = Math.abs(Math.round(n));
          else if (col.role === "buyAvg" && buyAvg === 0) buyAvg = Math.abs(n);
          else if (col.role === "sellAvg" && sellAvg === 0) {
            sellAvg = Math.abs(n);
            ltpEstimate = Math.abs(n);
          } else if (col.role === "pnl" && grossPnl === null) {
            grossPnl = n;
            rawPnlToken = tok.text;
          } else if (col.role === "charges" && rowCharges === null) {
            rowCharges = Math.abs(n);
          }
        }
      }
    }

    // Row-local fallback when header wasn't aligned or columns missed a token
    if (grossPnl === null || (buyAvg === 0 && sellAvg === 0 && qty === 0)) {
      const candidateTokens = valueRow.words.length > 0
        ? valueRow.words
            .filter((w) => !symbol!.includes(w.text))
            .map((w) => w.text)
        : valueRow.text.replace(symbol, "").split(/\s+/);

      const signedNums: { val: number; raw: string }[] = [];
      const plainNums: number[] = [];

      for (const tok of candidateTokens) {
        if (/%$/.test(tok)) continue; // Skip percentage change tokens like +12.4%
        const n = parseSanitizedNumber(tok);
        if (n === null) continue;
        if (/^[+-]|\(.*\)/.test(tok) || /[₹Rs]/i.test(tok)) {
          signedNums.push({ val: n, raw: tok });
        } else {
          plainNums.push(n);
        }
      }

      if (grossPnl === null) {
        if (signedNums.length > 0) {
          const lastSigned = signedNums[signedNums.length - 1];
          grossPnl = lastSigned.val;
          rawPnlToken = lastSigned.raw;
        } else if (plainNums.length > 0) {
          grossPnl = plainNums[plainNums.length - 1];
        }
      }

      if (qty === 0) {
        const { lotSize } = detectIndexSpec(symbol);
        const lotMultiple = plainNums.find(
          (n) =>
            Number.isInteger(n) &&
            n > 0 &&
            (lotSize > 1 ? n % lotSize === 0 : n < 10000),
        );
        if (lotMultiple) qty = lotMultiple;
      }

      if (buyAvg === 0 && sellAvg === 0 && plainNums.length >= 2) {
        const decs = plainNums.filter((n) => n !== qty && n !== grossPnl);
        if (decs.length >= 2) {
          buyAvg = decs[0];
          sellAvg = decs[1];
        } else if (decs.length === 1) {
          ltpEstimate = decs[0];
        }
      }
    }

    // Only accept row if it actually carries numeric trade data
    if (grossPnl === null && buyAvg === 0 && sellAvg === 0 && qty === 0) {
      continue;
    }

    stagedTrades.push(
      buildTradeMath({
        sourceImageId,
        entryDate: tradeDate,
        symbol,
        qtyInput: qty,
        buyAvg,
        sellAvg,
        ltpEstimate,
        grossPnlInput: grossPnl,
        explicitCharges: rowCharges,
        rawPnlToken,
      }),
    );

    if (consumedNextRow) i += 1;
  }

  // Fallback for vertical single-contract card screens (e.g., Groww F&O Trade Details screen)
  if (stagedTrades.length === 0) {
    const legacy = parseBrokerScreenshotOCR(rawText, detectedBroker ?? "Groww");
    if (
      legacy.buyAvg > 0 ||
      legacy.sellAvg > 0 ||
      legacy.extractedRealisedPnl !== null ||
      legacy.extractedNetRealisedPnl !== null
    ) {
      const fallbackGross =
        legacy.buyAvg > 0 && legacy.sellAvg > 0
          ? round2((legacy.sellAvg - legacy.buyAvg) * legacy.qty)
          : legacy.extractedRealisedPnl ??
            (legacy.extractedNetRealisedPnl !== null
              ? round2(legacy.extractedNetRealisedPnl + legacy.totalCharges)
              : 0);

      stagedTrades.push(
        buildTradeMath({
          sourceImageId,
          entryDate: legacy.tradeDate,
          symbol: legacy.symbol,
          qtyInput: legacy.qty,
          buyAvg: legacy.buyAvg,
          sellAvg: legacy.sellAvg,
          ltpEstimate: legacy.sellAvg,
          grossPnlInput: fallbackGross,
          explicitCharges:
            legacy.totalCharges > 0
              ? legacy.totalCharges
              : screenTotalCharges,
        }),
      );
    }
  } else if (
    screenTotalCharges !== null &&
    screenTotalCharges > 0 &&
    stagedTrades.every((t) => t.chargesEstimated)
  ) {
    // Allocate screen-level total charges across rows cleanly
    const count = stagedTrades.length;
    const perRowCharge = round2(screenTotalCharges / count);
    for (const t of stagedTrades) {
      t.totalCharges = perRowCharge;
      t.chargesEstimated = false;
      t.brokerage = t.segment === "Equity Delivery" ? 0 : Math.min(40, perRowCharge);
      t.govtTaxes = round2(Math.max(0, perRowCharge - t.brokerage));
      t.netAfterTax = round2(t.grossPnl - perRowCharge);
    }
  }

  // Sum Cross-Verification & ₹-digit collision sanitizer against Screen Total P&L
  let verifiedVsScreenTotal = false;
  let verificationMessage: string | null = null;

  if (screenTotalPnl !== null && stagedTrades.length > 0) {
    const currentSum = round2(
      stagedTrades.reduce((acc, t) => acc + t.grossPnl, 0),
    );
    if (Math.abs(currentSum - screenTotalPnl) <= 1.5) {
      verifiedVsScreenTotal = true;
      verificationMessage = `Verified vs Screen Total (${screenTotalPnl >= 0 ? "+" : ""}₹${screenTotalPnl.toFixed(2)})`;
    } else {
      // Test stripping leading 2 / 7 ₹-glyph collision on individual rows
      for (const t of stagedTrades) {
        if (!t.rawPnlToken) continue;
        const stripped = stripSuspiciousRupeeDigit(t.rawPnlToken);
        if (stripped === null) continue;
        const testSum = round2(currentSum - t.grossPnl + stripped);
        if (Math.abs(testSum - screenTotalPnl) <= 1.5) {
          const oldVal = t.grossPnl;
          t.grossPnl = round2(stripped);
          t.netAfterTax = round2(t.grossPnl - t.totalCharges);
          t.autoCorrectedNote = `Auto-corrected ₹ misread (${oldVal} → ${t.grossPnl})`;
          verifiedVsScreenTotal = true;
          verificationMessage = `Verified vs Screen Total (auto-fixed leading ₹ glyph on ${t.symbol})`;
          break;
        }
      }

      if (!verifiedVsScreenTotal) {
        verificationMessage = `Parsed rows sum (₹${currentSum.toFixed(2)}) differs from screen total (₹${screenTotalPnl.toFixed(2)}). Check Qty or add missing rows below.`;
      }
    }
  }

  return {
    detectedBroker,
    tradeDate,
    screenTotalPnl,
    screenTotalCharges,
    extractedBalance,
    verifiedVsScreenTotal,
    verificationMessage,
    trades: stagedTrades,
    rawText,
    reconstructedLines,
  };
}

/**
 * Legacy single-trade parser retained for compatibility & vertical card fallback.
 */
export function parseBrokerScreenshotOCR(
  rawText: string,
  brokerName: BrokerName = "Groww",
): ParsedGrowwScreenshot {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const contractLine =
    lines.find((l) =>
      /(NIFTY|BANKNIFTY|SENSEX|FINNIFTY|MIDCPNIFTY).*(Call|Put|CE|PE|FUT|\d{4,5})/i.test(
        l,
      ),
    ) ??
    lines.find((l) =>
      /\b(?:NIFTY|BANKNIFTY|SENSEX|FINNIFTY|MIDCPNIFTY)[A-Z0-9]{2,18}(?:CE|PE|FUT)\b/i.test(
        l,
      ),
    ) ??
    lines.find((l) => /\b\d{3,6}\s*(Call|Put|CE|PE)\b/i.test(l)) ??
    "NIFTY F&O Contract";

  const symbol = contractLine.replace(/\s{2,}/g, " ").trim();
  const { lotSize, segment } = detectIndexSpec(`${symbol}\n${rawText}`);

  const netRealisedMatch = rawText.match(
    /Net\s*(?:realis[ea]d\s*|booked\s*)?(?:P\s*[&\/]?\s*L|Profit)[:\s]*([+-]?\s*(?:[₹RsFz¥%]\.?)?\s*[\d,]+(?:\.\d{1,2})?)/i,
  );
  const extractedNetRealisedPnl = parseSanitizedNumber(netRealisedMatch?.[1]);

  const realisedMatches = Array.from(
    rawText.matchAll(
      /(?<!Net\s)(?:Realis[ea]d\s*|Booked\s*|Gross\s*|Total\s*|Overall\s*)?P\s*[&\/]?\s*L[:\s]*([+-]?\s*(?:[₹RsFz¥%]\.?)?\s*[\d,]+(?:\.\d{1,2})?)/gi,
    ),
  );
  const extractedRealisedPnl =
    realisedMatches.length > 0
      ? parseSanitizedNumber(realisedMatches[0][1])
      : null;

  const chargesMatch = rawText.match(
    /(?:Total\s*Charges|Brokerage\s*[&+]\s*Taxes|Taxes\s*[&+]\s*Charges|Charges\s*[&+]\s*Taxes|Charges)[:\s]*([+-]?\s*(?:[₹RsFz¥%]\.?)?\s*[\d,]+(?:\.\d{1,2})?)/i,
  );
  const totalCharges = Math.abs(parseSanitizedNumber(chargesMatch?.[1]) ?? 0);

  const buyDateMatch = rawText.match(
    /(?:Buy|Entry|Trade)\s*date[:\s]*([0-9]{1,2}\s+[A-Za-z]{3,9}(?:\s+'?\d{2,4})?|[0-9]{1,2}[-/][0-9]{1,2}[-/][0-9]{2,4})/i,
  );
  const sellDateMatch = rawText.match(
    /(?:Sell|Exit)\s*date[:\s]*([0-9]{1,2}\s+[A-Za-z]{3,9}(?:\s+'?\d{2,4})?|[0-9]{1,2}[-/][0-9]{1,2}[-/][0-9]{2,4})/i,
  );
  const anyDateMatch = rawText.match(
    /(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:\s+'?\d{2,4})?|\d{4}-\d{2}-\d{2})/i,
  );

  const tradeDate =
    parseOCRDateToISO(sellDateMatch?.[1]) ??
    parseOCRDateToISO(buyDateMatch?.[1]) ??
    parseOCRDateToISO(anyDateMatch?.[1]) ??
    getTodayIST();

  const buyAvgMatch = rawText.match(
    /(?:Buy\s*(?:avg\.?|price|rate)|Avg\.?\s*buy(?:\s*price)?|Entry\s*(?:price|avg)|Avg\.?)[:\s]*((?:[₹RsFz¥%]\.?)?\s*[\d,]+(?:\.\d{1,2})?)/i,
  );
  const sellAvgMatch = rawText.match(
    /(?:Sell\s*(?:avg\.?|price|rate)|Avg\.?\s*sell(?:\s*price)?|Exit\s*(?:price|avg)|LTP)[:\s]*((?:[₹RsFz¥%]\.?)?\s*[\d,]+(?:\.\d{1,2})?)/i,
  );
  const qtyMatch = rawText.match(
    /(?:Buy\s*Qty|Sell\s*Qty|Net\s*Qty|Traded\s*Qty|Quantity|Qty\.?)[:\s]*(-?\d[\d,]*)/i,
  );

  let buyAvg = parseSanitizedNumber(buyAvgMatch?.[1]) ?? 0;
  let sellAvg = parseSanitizedNumber(sellAvgMatch?.[1]) ?? 0;
  let qty = Math.abs(Math.round(parseSanitizedNumber(qtyMatch?.[1]) ?? 0));

  if ((buyAvg === 0 || sellAvg === 0 || qty === 0) && lines.length > 0) {
    const rowLine = lines.find(
      (l) =>
        /(?:\d{1,2}\s+[A-Za-z]{3})|(?:\d+\.\d{2}.*\d+\.\d{2})/.test(l) &&
        !/(Buy\s*avg|Sell\s*avg|Realis|Booked)/i.test(l),
    );
    if (rowLine) {
      const nums = Array.from(
        rowLine.matchAll(/(?:[₹RsFz¥%]\.?)?\s*([\d,]+\.\d{1,2}|\b\d{2,5}\b)/g),
      )
        .map((m) => parseSanitizedNumber(m[1]))
        .filter((n): n is number => n !== null);
      if (nums.length >= 3) {
        if (buyAvg === 0) buyAvg = nums[0];
        if (sellAvg === 0) sellAvg = nums[1];
        if (qty === 0) {
          const intCandidate = nums.find(
            (n) => Number.isInteger(n) && n >= 1 && n % 5 === 0,
          );
          if (intCandidate) qty = intCandidate;
        }
      }
    }
  }

  if (qty === 0) qty = lotSize > 1 ? lotSize : 1;

  const qtyOccurrences = Array.from(
    rawText.matchAll(/Qty\.?[:\s]*\d+/gi),
  ).length;
  const tradeCount = Math.max(1, qtyOccurrences);

  return {
    brokerName,
    symbol,
    segment,
    lotSize,
    tradeDate,
    buyAvg: round2(buyAvg),
    sellAvg: round2(sellAvg),
    qty,
    tradeCount,
    extractedRealisedPnl,
    extractedNetRealisedPnl,
    totalCharges: round2(totalCharges),
    rawText,
  };
}

export function parseGrowwScreenshotOCR(
  rawText: string,
): ParsedGrowwScreenshot {
  return parseBrokerScreenshotOCR(rawText, "Groww");
}

export function computeScreenshotMetrics(params: {
  symbol: string;
  buyAvg: number;
  sellAvg: number;
  qty: number;
  totalCharges: number;
  tradeCount?: number;
  extractedRealisedPnl?: number | null;
}): ComputedScreenshotMetrics {
  const {
    symbol,
    buyAvg,
    sellAvg,
    qty,
    totalCharges,
    tradeCount = 1,
    extractedRealisedPnl = null,
  } = params;

  const { lotSize } = detectIndexSpec(symbol);
  const safeQty = Math.max(0, Math.round(qty));
  const lotsTraded = Math.max(1, Math.round(safeQty / Math.max(1, lotSize)));
  const marginUsed = round2(buyAvg * safeQty);
  const sellValue = round2(sellAvg * safeQty);

  const computedGross =
    buyAvg > 0 || sellAvg > 0
      ? round2((sellAvg - buyAvg) * safeQty)
      : extractedRealisedPnl ?? 0;

  const brokerage = round2(40 * Math.max(1, tradeCount));
  const govtTaxes = round2(Math.max(0, totalCharges - brokerage));
  const netWonAfterTaxes = round2(computedGross - totalCharges);
  const tradeRoiPct =
    marginUsed > 0 ? round2((netWonAfterTaxes / marginUsed) * 100) : 0;

  let pnlMismatchWarning: string | null = null;
  if (
    extractedRealisedPnl !== null &&
    Math.abs(computedGross - extractedRealisedPnl) > 2
  ) {
    pnlMismatchWarning = `OCR Realised P&L (${extractedRealisedPnl.toFixed(2)}) differs from (Sell − Buy) × Qty (${computedGross.toFixed(2)}). Verify Buy/Sell Avg or Qty.`;
  }

  return {
    lotSize,
    lotsTraded,
    marginUsed,
    sellValue,
    grossPnl: computedGross,
    brokerage,
    govtTaxes,
    netWonAfterTaxes,
    tradeRoiPct,
    pnlMismatchWarning,
  };
}

export function buildScreenshotExternalRef(params: {
  brokerName?: BrokerName;
  symbol: string;
  tradeDate: string;
  buyAvg?: number;
  sellAvg?: number;
  qty?: number;
  grossPnl?: number;
}): string {
  const brokerSlug = (params.brokerName ?? "Groww")
    .toLowerCase()
    .replace(/\s+/g, "_");
  const slug = params.symbol
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 40);

  if (
    (params.buyAvg ?? 0) > 0 ||
    (params.sellAvg ?? 0) > 0
  ) {
    return `${brokerSlug}_ocr_${params.tradeDate}_${slug}_${(params.buyAvg ?? 0).toFixed(2)}_${(params.sellAvg ?? 0).toFixed(2)}_${Math.round(params.qty ?? 1)}`;
  }

  return `${brokerSlug}_ocr_${params.tradeDate}_${slug}_gross_${(params.grossPnl ?? 0).toFixed(2)}_${Math.round(params.qty ?? 1)}`;
}

export function buildTaxBreakdownFromStagedTrade(
  t: StagedScreenshotTrade,
): TaxBreakdown {
  return {
    brokerage: t.brokerage,
    govt_taxes: t.govtTaxes,
    buy_avg: t.buyAvg,
    sell_avg: t.sellAvg,
    qty: t.qty,
    lot_size: t.lotSize,
    stt: 0,
    exchangeTxn: 0,
    sebi: 0,
    stampDuty: 0,
    gst: 0,
    govtTaxesTotal: t.govtTaxes,
    total: t.totalCharges,
  };
}
