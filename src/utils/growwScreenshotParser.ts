import type { BrokerName, SegmentType } from "../types/trading";
import { getTodayIST } from "./formatters";

export interface ParsedGrowwScreenshot {
  brokerName: BrokerName;
  symbol: string;
  segment: SegmentType;
  lotSize: number;
  tradeDate: string; // YYYY-MM-DD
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

export function detectIndexSpec(symbolOrText: string): {
  lotSize: number;
  segment: SegmentType;
  indexLabel: string;
} {
  const upper = symbolOrText.toUpperCase();
  // Check BANKNIFTY before NIFTY since BANKNIFTY contains NIFTY
  if (upper.includes("BANKNIFTY") || upper.includes("BANK NIFTY")) {
    return { lotSize: 30, segment: "BANKNIFTY F&O", indexLabel: "BANKNIFTY" };
  }
  if (upper.includes("SENSEX") || upper.includes("BANKEX")) {
    return { lotSize: 20, segment: "SENSEX F&O", indexLabel: "SENSEX" };
  }
  if (upper.includes("NIFTY")) {
    return { lotSize: 65, segment: "NIFTY F&O", indexLabel: "NIFTY" };
  }
  if (
    upper.includes("CALL") ||
    upper.includes("PUT") ||
    /\b(CE|PE|FUT)\b/.test(upper)
  ) {
    return { lotSize: 65, segment: "Stock Options", indexLabel: "F&O" };
  }
  return { lotSize: 65, segment: "NIFTY F&O", indexLabel: "NIFTY" };
}

function parseOCRNumber(raw: string | undefined): number | null {
  if (!raw) return null;
  // Normalize common OCR currency artifacts (₹ misread as Rs, F, ?, etc.)
  const cleaned = raw
    .replace(/[₹Rs?]/gi, "")
    .replace(/\s+/g, "")
    .replace(/,/g, "");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function parseOCRDateToISO(raw: string | undefined): string | null {
  if (!raw) return null;
  const s = raw.trim();

  // YYYY-MM-DD
  const ymd = s.match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (ymd) {
    return `${ymd[1]}-${String(Number(ymd[2])).padStart(2, "0")}-${String(Number(ymd[3])).padStart(2, "0")}`;
  }

  // DD Mon YYYY or DD Mon 'YY or DD Mon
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

  // DD-MM-YYYY or DD/MM/YYYY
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

/**
 * Parses Tesseract OCR text extracted from a Groww, Zerodha (Kite/Console),
 * Upstox, or Angel One F&O / Equity P&L screenshot.
 */
export function parseBrokerScreenshotOCR(
  rawText: string,
  brokerName: BrokerName = "Groww",
): ParsedGrowwScreenshot {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  // 1. Detect Contract / Symbol line across Groww, Kite compact tickers (e.g. NIFTY26DEC26000CE), Upstox, and Angel One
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
    lines.find((l) => /\b\d{4,5}\s*(Call|Put|CE|PE)\b/i.test(l)) ??
    "NIFTY F&O Contract";

  // Clean trailing OCR noise from symbol if present
  const symbol = contractLine.replace(/\s{2,}/g, " ").trim();
  const { lotSize, segment } = detectIndexSpec(`${symbol}\n${rawText}`);

  // 2. Summary Block extraction (Groww / Zerodha / Upstox / Angel One labels)
  const netRealisedMatch = rawText.match(
    /Net\s*(?:realis[ea]d\s*|booked\s*)?(?:P\s*[&\/]?\s*L|Profit)[:\s]*([+-]?\s*(?:₹|Rs\.?)?\s*[\d,]+(?:\.\d{1,2})?)/i,
  );
  const extractedNetRealisedPnl = parseOCRNumber(netRealisedMatch?.[1]);

  // Match "Realised P&L" / "Booked P&L" / "Gross P&L" / "Total P&L" / "P&L" that is NOT preceded by "Net "
  const realisedMatches = Array.from(
    rawText.matchAll(
      /(?<!Net\s)(?:Realis[ea]d\s*|Booked\s*|Gross\s*|Total\s*)?P\s*[&\/]?\s*L[:\s]*([+-]?\s*(?:₹|Rs\.?)?\s*[\d,]+(?:\.\d{1,2})?)/gi,
    ),
  );
  const extractedRealisedPnl =
    realisedMatches.length > 0
      ? parseOCRNumber(realisedMatches[0][1])
      : null;

  const chargesMatch = rawText.match(
    /(?:Total\s*Charges|Brokerage\s*[&+]\s*Taxes|Taxes\s*[&+]\s*Charges|Charges\s*[&+]\s*Taxes|Charges)[:\s]*([+-]?\s*(?:₹|Rs\.?)?\s*[\d,]+(?:\.\d{1,2})?)/i,
  );
  const totalCharges = Math.abs(parseOCRNumber(chargesMatch?.[1]) ?? 0);

  // 3. Trade row fields across broker layouts
  const buyDateMatch = rawText.match(
    /(?:Buy|Entry|Trade)\s*date[:\s]*([0-9]{1,2}\s+[A-Za-z]{3,9}(?:\s+'?\d{2,4})?|[0-9]{1,2}[-/][0-9]{1,2}[-/][0-9]{2,4})/i,
  );
  const sellDateMatch = rawText.match(
    /(?:Sell|Exit)\s*date[:\s]*([0-9]{1,2}\s+[A-Za-z]{3,9}(?:\s+'?\d{2,4})?|[0-9]{1,2}[-/][0-9]{1,2}[-/][0-9]{2,4})/i,
  );

  // Fallback any date in the text if labels weren't on the same line
  const anyDateMatch = rawText.match(
    /(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:\s+'?\d{2,4})?|\d{4}-\d{2}-\d{2})/i,
  );

  const tradeDate =
    parseOCRDateToISO(sellDateMatch?.[1]) ??
    parseOCRDateToISO(buyDateMatch?.[1]) ??
    parseOCRDateToISO(anyDateMatch?.[1]) ??
    getTodayIST();

  const buyAvgMatch = rawText.match(
    /(?:Buy\s*(?:avg\.?|price|rate)|Avg\.?\s*buy(?:\s*price)?|Entry\s*(?:price|avg)|Avg\.?)[:\s]*((?:₹|Rs\.?)?\s*[\d,]+(?:\.\d{1,2})?)/i,
  );
  const sellAvgMatch = rawText.match(
    /(?:Sell\s*(?:avg\.?|price|rate)|Avg\.?\s*sell(?:\s*price)?|Exit\s*(?:price|avg)|LTP)[:\s]*((?:₹|Rs\.?)?\s*[\d,]+(?:\.\d{1,2})?)/i,
  );
  const qtyMatch = rawText.match(
    /(?:Buy\s*Qty|Sell\s*Qty|Net\s*Qty|Traded\s*Qty|Quantity|Qty\.?)[:\s]*(-?\d[\d,]*)/i,
  );

  let buyAvg = parseOCRNumber(buyAvgMatch?.[1]) ?? 0;
  let sellAvg = parseOCRNumber(sellAvgMatch?.[1]) ?? 0;
  let qty = Math.abs(Math.round(parseOCRNumber(qtyMatch?.[1]) ?? 0));

  // Fallback: tabular layout places all values on one row under headers
  // e.g. "15 Dec 2026  ₹81.10  15 Dec 2026  ₹85.70  65  ₹299.00"
  if ((buyAvg === 0 || sellAvg === 0 || qty === 0) && lines.length > 0) {
    const rowLine = lines.find((l) =>
      /(?:\d{1,2}\s+[A-Za-z]{3})|(?:\d+\.\d{2}.*\d+\.\d{2})/.test(l) &&
      !/(Buy\s*avg|Sell\s*avg|Realis|Booked)/i.test(l),
    );
    if (rowLine) {
      const nums = Array.from(
        rowLine.matchAll(/(?:₹|Rs\.?)?\s*([\d,]+\.\d{1,2}|\b\d{2,5}\b)/g),
      )
        .map((m) => parseOCRNumber(m[1]))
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

  if (qty === 0) qty = lotSize;

  // Count how many trade rows appear (usually 1, or multiple if multiple Qty rows)
  const qtyOccurrences = Array.from(rawText.matchAll(/Qty\.?[:\s]*\d+/gi)).length;
  const tradeCount = Math.max(1, qtyOccurrences);

  return {
    brokerName,
    symbol,
    segment,
    lotSize,
    tradeDate,
    buyAvg: Number(buyAvg.toFixed(2)),
    sellAvg: Number(sellAvg.toFixed(2)),
    qty,
    tradeCount,
    extractedRealisedPnl,
    extractedNetRealisedPnl,
    totalCharges: Number(totalCharges.toFixed(2)),
    rawText,
  };
}

export function parseGrowwScreenshotOCR(rawText: string): ParsedGrowwScreenshot {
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
  const lotsTraded = Math.max(1, Math.round(safeQty / lotSize));
  const marginUsed = Number((buyAvg * safeQty).toFixed(2));
  const sellValue = Number((sellAvg * safeQty).toFixed(2));

  const computedGross =
    buyAvg > 0 || sellAvg > 0
      ? Number(((sellAvg - buyAvg) * safeQty).toFixed(2))
      : extractedRealisedPnl ?? 0;

  const brokerage = Number((40 * Math.max(1, tradeCount)).toFixed(2));
  const govtTaxes = Number(Math.max(0, totalCharges - brokerage).toFixed(2));
  const netWonAfterTaxes = Number((computedGross - totalCharges).toFixed(2));
  const tradeRoiPct =
    marginUsed > 0
      ? Number(((netWonAfterTaxes / marginUsed) * 100).toFixed(2))
      : 0;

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
  buyAvg: number;
  sellAvg: number;
  qty: number;
}): string {
  const brokerSlug = (params.brokerName ?? "Groww")
    .toLowerCase()
    .replace(/\s+/g, "_");
  const slug = params.symbol
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 40);
  return `${brokerSlug}_ocr_${params.tradeDate}_${slug}_${params.buyAvg.toFixed(2)}_${params.sellAvg.toFixed(2)}_${Math.round(params.qty)}`;
}
