import * as XLSX from "xlsx";
import type {
  BrokerFeeProfile,
  BrokerName,
  EnrichedLedgerEntry,
  ImportColumnMapping,
  LedgerEntry,
  ParsedImportRow,
  SegmentType,
  TaxBreakdown,
} from "../types/trading";
import { estimateGrowwCharges } from "./growwCharges";
import { detectIndexSpec } from "./growwScreenshotParser";
import { inferExpiryDay } from "./ledgerAnalytics";

const round2 = (n: number) => Number((Number.isFinite(n) ? n : 0).toFixed(2));

/**
 * Deterministic trade deduplication fingerprint:
 * - If `orderOrTradeId` is present: `fp:<broker>:<orderId>`
 * - Else: `fp:<broker>:<symbol>:<side>:<timestampOrDate>:<qty>:<price>`
 */
export function computeTradeImportFingerprint(params: {
  brokerName: BrokerName | string;
  orderOrTradeId?: string | null;
  symbol: string;
  side?: string | null;
  timestampOrDate: string;
  quantity: number;
  price: number;
}): string {
  const brokerSlug = String(params.brokerName || "groww")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_");
  const rawOrderId = String(params.orderOrTradeId ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, "");
  if (rawOrderId && rawOrderId !== "0" && rawOrderId !== "NA" && rawOrderId !== "-") {
    return `fp_${brokerSlug}_id_${rawOrderId.slice(0, 64)}`;
  }

  const sym = normalizeSymbolForDedup(params.symbol || "TRADE");
  const side = String(params.side || "ROUNDTRIP")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_");
  const ts = String(params.timestampOrDate || "")
    .trim()
    .replace(/\s+/g, "T")
    .slice(0, 24);
  const qty = Math.round(Math.abs(Number(params.quantity) || 0));
  const price = Number.isFinite(params.price) ? Math.abs(params.price).toFixed(2) : "0.00";
  return `fp_${brokerSlug}_${sym}_${side}_${ts}_${qty}_${price}`;
}

export interface InspectedBrokerSheet {
  sheetName: string;
  headerRowIdx: number;
  rawHeaders: string[];
  sampleRows: string[][];
  mapping: ImportColumnMapping;
}

function normalizeHeader(h: unknown): string {
  return String(h ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function parseNumber(val: unknown): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  const cleaned = String(val ?? "")
    .replace(/[₹Rs,\s]/gi, "")
    .replace(/\(([^)]+)\)/, "-$1");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function parseDateToISO(val: unknown): string | null {
  if (val == null || val === "") return null;

  // Excel serial date number
  if (typeof val === "number" && val > 25000 && val < 80000) {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
    }
  }

  const raw = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmy = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  // Fallback Date.parse
  const dt = new Date(raw);
  if (!Number.isNaN(dt.getTime())) {
    const ist = new Date(dt.getTime() + 5.5 * 60 * 60 * 1000);
    return ist.toISOString().slice(0, 10);
  }
  return null;
}

function inferSegmentFromSymbol(symbol: string, rawSegment: string): SegmentType {
  const s = `${symbol} ${rawSegment}`.toUpperCase();
  if (s.includes("BANKNIFTY") || s.includes("BANK NIFTY")) return "BANKNIFTY F&O";
  if (s.includes("NIFTY")) return "NIFTY F&O";
  if (s.includes("SENSEX") || s.includes("BANKEX")) return "SENSEX F&O";
  if (
    /\b(CE|PE|FUT|CALL|PUT|OPT)\b/.test(s) ||
    /F&O|\bFO\b|\bNFO\b|\bBFO\b/.test(s)
  ) {
    return "Stock Options";
  }
  if (s.includes("INTRADAY") || s.includes("MIS")) {
    return "Equity Intraday";
  }
  return "Equity Delivery";
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  for (const cand of candidates) {
    const exactIdx = headers.findIndex((h) => h === cand);
    if (exactIdx !== -1) return exactIdx;
  }
  for (const cand of candidates) {
    const partialIdx = headers.findIndex((h) => h.includes(cand));
    if (partialIdx !== -1) return partialIdx;
  }
  return -1;
}

export function normalizeSymbolForDedup(symbol: string): string {
  return symbol
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 48);
}

/**
 * Canonical per-broker deduplication signature:
 * (symbol, trade_date, buy_avg, sell_avg, qty)
 */
export function buildCanonicalTradeTupleKey(params: {
  symbol: string;
  tradeDate: string;
  buyAvg: number;
  sellAvg: number;
  qty: number;
  grossPnl?: number;
}): string {
  if (params.buyAvg > 0 || params.sellAvg > 0) {
    return `${normalizeSymbolForDedup(params.symbol)}|${params.tradeDate}|${params.buyAvg.toFixed(2)}|${params.sellAvg.toFixed(2)}|${Math.round(Math.abs(params.qty))}`;
  }
  return `${normalizeSymbolForDedup(params.symbol)}|${params.tradeDate}|G:${Number(params.grossPnl ?? 0).toFixed(2)}`;
}

export function extractTupleKeyFromEntry(entry: LedgerEntry): string | null {
  const notesSym = (entry.notes ?? "").split(/\s*(?:\(|—|- Imported)/)[0].trim();
  const sym = notesSym || entry.segment || "TRADE";
  const tb = entry.tax_breakdown;
  if (
    tb &&
    ((typeof tb.buy_avg === "number" && tb.buy_avg > 0) ||
      (typeof tb.sell_avg === "number" && tb.sell_avg > 0))
  ) {
    return buildCanonicalTradeTupleKey({
      symbol: sym,
      tradeDate: entry.entry_date,
      buyAvg: Number(tb.buy_avg ?? 0),
      sellAvg: Number(tb.sell_avg ?? 0),
      qty: Number(tb.qty ?? 0),
    });
  }
  if (entry.entry_type === "TRADE") {
    return buildCanonicalTradeTupleKey({
      symbol: sym,
      tradeDate: entry.entry_date,
      buyAvg: 0,
      sellAvg: 0,
      qty: Number(tb?.qty ?? 0),
      grossPnl: entry.gross_amount,
    });
  }
  return null;
}

interface RawTradebookFill {
  isoDate: string;
  symbol: string;
  rawSeg: string;
  side: "BUY" | "SELL";
  qty: number;
  price: number;
  charges: number;
}

function pairTradebookFills(
  fills: RawTradebookFill[],
): Array<{
  isoDate: string;
  symbol: string;
  rawSeg: string;
  qty: number;
  buyAvg: number;
  sellAvg: number;
  buyValue: number;
  sellValue: number;
  grossAmount: number;
  charges: number;
  tradeCount: number;
}> {
  // Group by symbol + date first; if unequal, pair FIFO per symbol across dates
  const bySymbol = new Map<string, RawTradebookFill[]>();
  for (const f of fills) {
    const key = f.symbol.toUpperCase();
    const arr = bySymbol.get(key) ?? [];
    arr.push(f);
    bySymbol.set(key, arr);
  }

  const paired: Array<{
    isoDate: string;
    symbol: string;
    rawSeg: string;
    qty: number;
    buyAvg: number;
    sellAvg: number;
    buyValue: number;
    sellValue: number;
    grossAmount: number;
    charges: number;
    tradeCount: number;
  }> = [];

  for (const group of bySymbol.values()) {
    const byDate = new Map<string, RawTradebookFill[]>();
    for (const f of group) {
      const arr = byDate.get(f.isoDate) ?? [];
      arr.push(f);
      byDate.set(f.isoDate, arr);
    }

    for (const [isoDate, dayFills] of byDate.entries()) {
      let buyQty = 0;
      let buyAmt = 0;
      let sellQty = 0;
      let sellAmt = 0;
      let chargesSum = 0;

      for (const f of dayFills) {
        chargesSum += f.charges;
        if (f.side === "BUY") {
          buyQty += f.qty;
          buyAmt += f.qty * f.price;
        } else {
          sellQty += f.qty;
          sellAmt += f.qty * f.price;
        }
      }

      const matchedQty =
        buyQty > 0 && sellQty > 0
          ? Math.min(buyQty, sellQty)
          : Math.max(buyQty, sellQty);
      if (matchedQty <= 0) continue;

      const buyAvg = buyQty > 0 ? buyAmt / buyQty : 0;
      const sellAvg = sellQty > 0 ? sellAmt / sellQty : 0;
      const buyValue = buyAvg * matchedQty;
      const sellValue = sellAvg * matchedQty;
      const grossAmount =
        buyQty > 0 && sellQty > 0 ? sellValue - buyValue : 0;

      paired.push({
        isoDate,
        symbol: dayFills[0].symbol,
        rawSeg: dayFills[0].rawSeg,
        qty: matchedQty,
        buyAvg: round2(buyAvg),
        sellAvg: round2(sellAvg),
        buyValue: round2(buyValue),
        sellValue: round2(sellValue),
        grossAmount: round2(grossAmount),
        charges: round2(chargesSum),
        tradeCount: Math.max(1, Math.floor(dayFills.length / 2)),
      });
    }
  }

  return paired;
}

/**
 * Parses Groww, Zerodha Console, Upstox, or Angel One Excel/CSV P&L & Tradebook reports.
 * Handles multi-row metadata preambles, deterministic import fingerprints, optional column overrides,
 * and editable statutory fee profiles.
 */
function detectSheetMapping(headers: string[]): ImportColumnMapping {
  return {
    dateCol: findColumnIndex(headers, [
      "sell date",
      "exit date",
      "execution date",
      "trade date",
      "order execution time",
      "buy sell date",
      "date",
      "entry date",
    ]),
    symbolCol: findColumnIndex(headers, [
      "stock name",
      "scrip contract",
      "contract",
      "scrip name",
      "trading symbol",
      "tradingsymbol",
      "symbol",
      "scrip",
      "instrument",
      "company name",
    ]),
    segmentCol: findColumnIndex(headers, [
      "segment",
      "exchange",
      "product",
      "instrument type",
    ]),
    grossPnlCol: findColumnIndex(headers, [
      "realised p l",
      "realized p l",
      "realised pnl",
      "realized pnl",
      "gross p l",
      "gross pnl",
      "booked p l",
      "booked pnl",
      "profit loss",
      "p l",
      "pnl",
    ]),
    chargesCol: findColumnIndex(headers, [
      "total charges",
      "brokerage taxes",
      "brokerage and taxes",
      "charges taxes",
      "taxes charges",
      "charges",
      "taxes",
      "total tax",
    ]),
    qtyCol: findColumnIndex(headers, [
      "quantity",
      "qty",
      "traded qty",
      "net qty",
    ]),
    buyAvgCol: findColumnIndex(headers, [
      "buy avg",
      "buy rate",
      "buy price",
      "avg buy price",
      "avg buy",
    ]),
    sellAvgCol: findColumnIndex(headers, [
      "sell avg",
      "sell rate",
      "sell price",
      "avg sell price",
      "avg sell",
    ]),
    buyValCol: findColumnIndex(headers, [
      "buy value",
      "buy amount",
      "buy amt",
      "turnover",
    ]),
    sellValCol: findColumnIndex(headers, [
      "sell value",
      "sell amount",
      "sell amt",
    ]),
    sideCol: findColumnIndex(headers, [
      "trade type",
      "transaction type",
      "buy sell",
      "side",
    ]),
    orderIdCol: findColumnIndex(headers, [
      "order id",
      "trade id",
      "order no",
      "trade no",
      "exchange order id",
      "fill id",
    ]),
  };
}

function locateHeaderRow(matrix: unknown[][]): {
  headerRowIdx: number;
  headers: string[];
  rawHeaders: string[];
} {
  for (let i = 0; i < Math.min(35, matrix.length); i++) {
    const rawCandidate = matrix[i].map((c) => String(c ?? "").trim());
    const candidate = matrix[i].map(normalizeHeader);
    const hasSymbol = candidate.some(
      (h) =>
        h.includes("symbol") ||
        h.includes("stock name") ||
        h.includes("scrip") ||
        h.includes("contract") ||
        h.includes("instrument") ||
        h.includes("company"),
    );
    const hasMetric = candidate.some(
      (h) =>
        h.includes("p l") ||
        h.includes("pnl") ||
        h.includes("profit") ||
        h.includes("date") ||
        h.includes("buy value") ||
        h.includes("buy avg") ||
        h.includes("sell avg") ||
        h.includes("trade type"),
    );
    if (hasSymbol && hasMetric) {
      return { headerRowIdx: i, headers: candidate, rawHeaders: rawCandidate };
    }
  }
  if (matrix.length > 0) {
    const rawFirst = matrix[0].map((c) => String(c ?? "").trim());
    return {
      headerRowIdx: 0,
      headers: matrix[0].map(normalizeHeader),
      rawHeaders: rawFirst,
    };
  }
  return { headerRowIdx: -1, headers: [], rawHeaders: [] };
}

export async function inspectBrokerReportFile(
  file: File,
): Promise<InspectedBrokerSheet | null> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array", cellDates: false });
  const hasTradeLevelSheet = workbook.SheetNames.some((n) =>
    /trade\s*level/i.test(n),
  );
  const targetSheets = hasTradeLevelSheet
    ? workbook.SheetNames.filter(
        (n) => !/contract\s*level|summary|overview/i.test(n),
      )
    : workbook.SheetNames;

  for (const sheetName of targetSheets) {
    const sheet = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: "",
    });
    if (matrix.length === 0) continue;
    const { headerRowIdx, headers, rawHeaders } = locateHeaderRow(matrix);
    if (headerRowIdx === -1 || rawHeaders.length === 0) continue;
    const sampleRows = matrix
      .slice(headerRowIdx + 1, headerRowIdx + 6)
      .map((r) => rawHeaders.map((_, idx) => String(r[idx] ?? "").trim()));
    return {
      sheetName,
      headerRowIdx,
      rawHeaders,
      sampleRows,
      mapping: detectSheetMapping(headers),
    };
  }
  return null;
}

export async function parseBrokerReportFile(
  file: File,
  brokerName: BrokerName,
  existingEntries: LedgerEntry[],
  brokerId?: string,
  options?: {
    mappingOverride?: Partial<ImportColumnMapping>;
    feeProfile?: Partial<BrokerFeeProfile> | null;
  },
): Promise<{
  rows: ParsedImportRow[];
  sheetSummary: string;
  totalParsed: number;
  newCount: number;
  duplicateCount: number;
  inspected: InspectedBrokerSheet | null;
}> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array", cellDates: false });

  // Scope duplicate detection strictly to entries belonging to this broker (when brokerId is supplied)
  const scopedExisting = brokerId
    ? existingEntries.filter((e) => e.broker_id === brokerId)
    : existingEntries;

  const existingSignatures = new Set<string>();
  const existingTupleKeys = new Set<string>();
  for (const e of scopedExisting) {
    if (e.external_ref) existingSignatures.add(e.external_ref);
    existingSignatures.add(
      `${e.entry_date}|${e.segment ?? ""}|${e.gross_amount.toFixed(2)}|${(e.notes ?? "").slice(0, 40)}`,
    );
    const tupleKey = extractTupleKeyFromEntry(e);
    if (tupleKey) existingTupleKeys.add(tupleKey);
  }

  const parsedRows: ParsedImportRow[] = [];
  const sheetsProcessed: string[] = [];
  const fileRefCounts = new Map<string, number>();
  let firstInspected: InspectedBrokerSheet | null = null;

  // Groww F&O P&L workbooks include both "Trade Level" and "Contract Level" summary sheets.
  // If a Trade Level sheet exists, skip summary sheets so trades aren't double-counted.
  const hasTradeLevelSheet = workbook.SheetNames.some((n) =>
    /trade\s*level/i.test(n),
  );
  const targetSheets = hasTradeLevelSheet
    ? workbook.SheetNames.filter(
        (n) => !/contract\s*level|summary|overview/i.test(n),
      )
    : workbook.SheetNames;

  const brokerTag = `${brokerName.toLowerCase().replace(/\s+/g, "-")}-import`;

  const pushNormalizedRow = (params: {
    isoDate: string;
    rawTimestamp?: string;
    orderOrTradeId?: string;
    sideLabel?: string;
    symbolRaw: string;
    rawSeg: string;
    qty: number;
    buyAvg: number;
    sellAvg: number;
    buyValue: number;
    sellValue: number;
    grossAmount: number;
    charges: number;
    tradeCount: number;
  }) => {
    const {
      isoDate,
      symbolRaw,
      rawSeg,
      qty,
      buyAvg: rawBuyAvg,
      sellAvg: rawSellAvg,
      buyValue: rawBuyVal,
      sellValue: rawSellVal,
      grossAmount: rawGross,
      charges: rawCharges,
      tradeCount,
    } = params;

    const segment = inferSegmentFromSymbol(symbolRaw, rawSeg);
    const { lotSize } = detectIndexSpec(`${symbolRaw} ${rawSeg}`);

    let buyAvg = rawBuyAvg;
    let sellAvg = rawSellAvg;
    let buyValue = rawBuyVal;
    let sellValue = rawSellVal;

    if (buyAvg === 0 && buyValue > 0 && qty > 0) buyAvg = buyValue / qty;
    if (sellAvg === 0 && sellValue > 0 && qty > 0) sellAvg = sellValue / qty;
    if (buyValue === 0 && buyAvg > 0 && qty > 0) buyValue = buyAvg * qty;
    if (sellValue === 0 && sellAvg > 0 && qty > 0) sellValue = sellAvg * qty;

    const grossAmount =
      rawGross !== 0
        ? rawGross
        : sellValue > 0 && buyValue > 0
          ? sellValue - buyValue
          : 0;

    let charges = rawCharges;
    if (charges === 0 && grossAmount !== 0) {
      const turnover = buyValue + sellValue;
      charges = estimateGrowwCharges({
        segment,
        grossPnl: grossAmount,
        turnoverOverride: turnover > 0 ? turnover : undefined,
        feeProfile: options?.feeProfile,
      }).total;
    }

    const grossRounded = round2(grossAmount);
    const chargesRounded = round2(charges);
    const netRounded = round2(grossRounded - chargesRounded);

    const buyAvgRounded = round2(buyAvg);
    const sellAvgRounded = round2(sellAvg);
    const qtyRounded = Math.round(Math.abs(qty));

    // Unified Indian F&O engine: Margin Used = Buy Avg × Qty (or Buy Value fallback)
    const marginUsed =
      qtyRounded > 0 && buyAvgRounded > 0
        ? round2(buyAvgRounded * qtyRounded)
        : buyValue > 0
          ? round2(buyValue)
          : 0;

    // Brokerage per order from editable profile (default ₹20/order -> ₹40 round-trip)
    const perOrderFee = options?.feeProfile?.brokerage_per_order ?? 20;
    const brokerage = round2(perOrderFee * 2 * Math.max(1, tradeCount));
    const govtTaxes = round2(Math.max(0, chargesRounded - brokerage));

    const taxBreakdown: TaxBreakdown = {
      brokerage,
      govt_taxes: govtTaxes,
      govtTaxesTotal: govtTaxes,
      buy_avg: buyAvgRounded,
      sell_avg: sellAvgRounded,
      qty: qtyRounded,
      lot_size: lotSize,
      stt: 0,
      exchangeTxn: 0,
      sebi: 0,
      stampDuty: 0,
      gst: 0,
      total: chargesRounded,
    };

    const qtyText = qtyRounded > 0 ? ` (Qty: ${qtyRounded})` : "";
    const notes = `${symbolRaw}${qtyText} — Imported ${brokerName} report`;

    const primaryPrice =
      buyAvgRounded > 0
        ? buyAvgRounded
        : sellAvgRounded > 0
          ? sellAvgRounded
          : grossRounded;
    const baseFp = computeTradeImportFingerprint({
      brokerName,
      orderOrTradeId: params.orderOrTradeId,
      symbol: symbolRaw,
      side:
        params.sideLabel ||
        (buyAvgRounded > 0 && sellAvgRounded > 0 ? "ROUNDTRIP" : "PNL"),
      timestampOrDate: params.rawTimestamp || isoDate,
      quantity: qtyRounded,
      price: primaryPrice,
    });
    const occ = (fileRefCounts.get(baseFp) ?? 0) + 1;
    fileRefCounts.set(baseFp, occ);
    const externalRef = occ > 1 ? `${baseFp}_${occ}` : baseFp;

    const tupleKey =
      qtyRounded > 0
        ? buildCanonicalTradeTupleKey({
            symbol: symbolRaw,
            tradeDate: isoDate,
            buyAvg: buyAvgRounded,
            sellAvg: sellAvgRounded,
            qty: qtyRounded,
          })
        : null;

    const fallbackSig = `${isoDate}|${segment}|${grossRounded.toFixed(2)}|${notes.slice(0, 40)}`;

    const isDuplicate =
      existingSignatures.has(externalRef) ||
      existingSignatures.has(baseFp) ||
      existingSignatures.has(fallbackSig) ||
      (tupleKey !== null && existingTupleKeys.has(tupleKey));

    parsedRows.push({
      entry_date: isoDate,
      broker_name: brokerName,
      entry_type: "TRADE",
      segment,
      symbol: symbolRaw,
      buy_avg: buyAvgRounded,
      sell_avg: sellAvgRounded,
      buy_value: buyValue > 0 ? round2(buyValue) : undefined,
      sell_value: sellValue > 0 ? round2(sellValue) : undefined,
      quantity: qtyRounded > 0 ? qtyRounded : undefined,
      gross_amount: grossRounded,
      charges: chargesRounded,
      net_amount: netRounded,
      margin_used: marginUsed,
      strategy: "",
      mistake_tag: "",
      is_expiry_day: inferExpiryDay({
        date: isoDate,
        segment,
        text: symbolRaw,
      }),
      tax_breakdown: taxBreakdown,
      notes,
      tags: [brokerTag],
      external_ref: externalRef,
      isDuplicate,
    });
  };

  for (const sheetName of targetSheets) {
    const sheet = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: "",
    });
    if (matrix.length === 0) continue;

    const { headerRowIdx, headers, rawHeaders } = locateHeaderRow(matrix);
    if (headerRowIdx === -1) continue;
    sheetsProcessed.push(sheetName);

    const detected = detectSheetMapping(headers);
    const mapping: ImportColumnMapping = {
      ...detected,
      ...(options?.mappingOverride ?? {}),
    };

    if (!firstInspected) {
      firstInspected = {
        sheetName,
        headerRowIdx,
        rawHeaders,
        sampleRows: matrix
          .slice(headerRowIdx + 1, headerRowIdx + 6)
          .map((r) => rawHeaders.map((_, idx) => String(r[idx] ?? "").trim())),
        mapping,
      };
    }

    const dateIdx = mapping.dateCol;
    const symbolIdx = mapping.symbolCol;
    const segIdx = mapping.segmentCol;
    const grossIdx = mapping.grossPnlCol;
    const netPnlFallbackIdx = findColumnIndex(headers, [
      "net realised p l",
      "net realized p l",
      "net p l",
      "net pnl",
    ]);

    const chargesIdx = mapping.chargesCol;
    const orderIdIdx = mapping.orderIdCol;

    // Itemized statutory & brokerage columns (Zerodha Tax P&L / Console, Upstox, Angel One, Groww)
    const itemizedChargeIndices = headers
      .map((h, idx) => {
        if (idx === chargesIdx) return -1;
        const isChargeCol = [
          "brokerage",
          "stt",
          "exchange transaction",
          "exchange txn",
          "sebi",
          "stamp",
          "gst",
          "cgst",
          "sgst",
          "igst",
          "ipft",
          "dp charges",
          "clearing",
          "other charges",
        ].some((k) => h.includes(k));
        return isChargeCol ? idx : -1;
      })
      .filter((idx) => idx !== -1);

    const qtyIdx = mapping.qtyCol;
    const buyQtyIdx = findColumnIndex(headers, ["buy qty", "buy quantity"]);
    const sellQtyIdx = findColumnIndex(headers, ["sell qty", "sell quantity"]);

    const buyAvgIdx = mapping.buyAvgCol;
    const sellAvgIdx = mapping.sellAvgCol;
    const buyValIdx = mapping.buyValCol;
    const sellValIdx = mapping.sellValCol;

    // Raw Tradebook format detection (Zerodha/Upstox/Angel Tradebook CSV: trade_type + price without P&L)
    const tradeTypeIdx = mapping.sideCol;
    const tradePriceIdx = findColumnIndex(headers, [
      "price",
      "trade price",
      "avg price",
      "rate",
    ]);

    const isRawTradebook =
      grossIdx === -1 &&
      netPnlFallbackIdx === -1 &&
      buyAvgIdx === -1 &&
      sellAvgIdx === -1 &&
      tradeTypeIdx !== -1 &&
      tradePriceIdx !== -1;

    if (isRawTradebook) {
      const fills: RawTradebookFill[] = [];
      for (let r = headerRowIdx + 1; r < matrix.length; r++) {
        const row = matrix[r];
        if (!row || row.every((c) => String(c ?? "").trim() === "")) continue;
        const symbolRaw =
          symbolIdx >= 0 ? String(row[symbolIdx] ?? "").trim() : "";
        if (!symbolRaw || symbolRaw.toLowerCase().startsWith("total")) continue;
        const sideRaw = String(row[tradeTypeIdx] ?? "")
          .trim()
          .toUpperCase();
        const side: "BUY" | "SELL" | null = sideRaw.startsWith("B")
          ? "BUY"
          : sideRaw.startsWith("S")
            ? "SELL"
            : null;
        if (!side) continue;
        const qty =
          qtyIdx >= 0 ? Math.abs(parseNumber(row[qtyIdx])) : 0;
        const price = Math.abs(parseNumber(row[tradePriceIdx]));
        if (qty <= 0 || price <= 0) continue;

        const isoDate =
          (dateIdx >= 0 ? parseDateToISO(row[dateIdx]) : null) ??
          new Date().toISOString().slice(0, 10);
        const rawSeg = segIdx >= 0 ? String(row[segIdx] ?? "") : sheetName;
        const aggCharges =
          chargesIdx >= 0 ? Math.abs(parseNumber(row[chargesIdx])) : 0;
        const itemizedCharges = itemizedChargeIndices.reduce(
          (sum, idx) => sum + Math.abs(parseNumber(row[idx])),
          0,
        );
        const charges = aggCharges > 0 ? aggCharges : itemizedCharges;

        fills.push({
          isoDate,
          symbol: symbolRaw,
          rawSeg,
          side,
          qty,
          price,
          charges,
        });
      }

      for (const p of pairTradebookFills(fills)) {
        pushNormalizedRow({ ...p, symbolRaw: p.symbol });
      }
      continue;
    }

    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row || row.every((c) => String(c ?? "").trim() === "")) continue;

      const symbolRaw =
        symbolIdx >= 0 ? String(row[symbolIdx] ?? "").trim() : "";
      if (!symbolRaw || symbolRaw.toLowerCase().startsWith("total")) continue;

      const isoDate =
        (dateIdx >= 0 ? parseDateToISO(row[dateIdx]) : null) ??
        new Date().toISOString().slice(0, 10);

      const effectiveGrossIdx =
        grossIdx >= 0 ? grossIdx : netPnlFallbackIdx;
      const grossAmount =
        effectiveGrossIdx >= 0 ? parseNumber(row[effectiveGrossIdx]) : 0;

      const buyQty = buyQtyIdx >= 0 ? Math.abs(parseNumber(row[buyQtyIdx])) : 0;
      const sellQty =
        sellQtyIdx >= 0 ? Math.abs(parseNumber(row[sellQtyIdx])) : 0;
      const singleQty = qtyIdx >= 0 ? Math.abs(parseNumber(row[qtyIdx])) : 0;
      const qty =
        singleQty > 0
          ? singleQty
          : buyQty > 0 && sellQty > 0
            ? Math.min(buyQty, sellQty)
            : Math.max(buyQty, sellQty);

      if (grossAmount === 0 && effectiveGrossIdx >= 0 && qty === 0) {
        continue;
      }

      const rawSeg = segIdx >= 0 ? String(row[segIdx] ?? "") : sheetName;

      const aggCharges =
        chargesIdx >= 0 ? Math.abs(parseNumber(row[chargesIdx])) : 0;
      const itemizedCharges = itemizedChargeIndices.reduce(
        (sum, idx) => sum + Math.abs(parseNumber(row[idx])),
        0,
      );
      const charges = aggCharges > 0 ? aggCharges : itemizedCharges;

      const buyAvg = buyAvgIdx >= 0 ? Math.abs(parseNumber(row[buyAvgIdx])) : 0;
      const sellAvg =
        sellAvgIdx >= 0 ? Math.abs(parseNumber(row[sellAvgIdx])) : 0;
      const buyValue =
        buyValIdx >= 0 ? Math.abs(parseNumber(row[buyValIdx])) : 0;
      const sellValue =
        sellValIdx >= 0 ? Math.abs(parseNumber(row[sellValIdx])) : 0;
      const orderOrTradeId =
        orderIdIdx >= 0 ? String(row[orderIdIdx] ?? "").trim() : "";
      const sideLabel =
        tradeTypeIdx >= 0 ? String(row[tradeTypeIdx] ?? "").trim() : "";
      const rawTimestamp =
        dateIdx >= 0 ? String(row[dateIdx] ?? "").trim() : isoDate;

      pushNormalizedRow({
        isoDate,
        rawTimestamp,
        orderOrTradeId,
        sideLabel,
        symbolRaw,
        rawSeg,
        qty,
        buyAvg,
        sellAvg,
        buyValue,
        sellValue,
        grossAmount,
        charges,
        tradeCount: 1,
      });
    }
  }

  const newCount = parsedRows.filter((r) => !r.isDuplicate).length;
  const duplicateCount = parsedRows.length - newCount;

  return {
    rows: parsedRows,
    totalParsed: parsedRows.length,
    newCount,
    duplicateCount,
    inspected: firstInspected,
    sheetSummary:
      sheetsProcessed.length > 0
        ? `Parsed ${parsedRows.length} ${brokerName} row(s) (${newCount} new, ${duplicateCount} duplicate(s) skipped) from ${sheetsProcessed.join(", ")}`
        : `No recognized ${brokerName} P&L / Tradebook headers found. Use Column Mapper below or verify the file format.`,
  };
}

export function exportLedgerToCSV(entries: EnrichedLedgerEntry[]): string {
  const header = [
    "Date",
    "Broker",
    "Type",
    "Segment",
    "Strategy",
    "Mistake Tag",
    "Expiry Day",
    "Margin Used (INR)",
    "Gross Amount (INR)",
    "Charges (INR)",
    "Net Impact (INR)",
    "ROI %",
    "Broker Running Balance (INR)",
    "Combined Total Balance (INR)",
    "Notes",
    "Tags",
  ];

  const escape = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const lines = [
    header.join(","),
    ...entries.map((e) =>
      [
        e.entry_date,
        e.broker_name,
        e.entry_type,
        e.segment ?? "",
        e.strategy ?? "",
        e.mistake_tag ?? "",
        e.is_expiry_day ? "Yes" : "No",
        e.margin_used ? e.margin_used.toFixed(2) : "0.00",
        e.gross_amount.toFixed(2),
        e.charges.toFixed(2),
        e.net_amount.toFixed(2),
        e.trade_roi_pct !== null ? `${e.trade_roi_pct.toFixed(2)}%` : "",
        e.broker_running_balance.toFixed(2),
        e.combined_total_balance.toFixed(2),
        e.notes ?? "",
        (e.tags ?? []).join("; "),
      ]
        .map(escape)
        .join(","),
    ),
  ];

  return lines.join("\n");
}

export interface ParsedBrokerSnapshotText {
  availableCash?: number;
  marginUsed?: number;
  todayPnl?: number;
  charges?: number;
}

export type ParsedGrowwSnapshotText = ParsedBrokerSnapshotText;

/**
 * Extracts cash, margin, P&L, and charges from copied Groww, Zerodha Kite, Upstox, or Angel One dashboard text.
 */
export function parseBrokerSnapshotText(raw: string): ParsedBrokerSnapshotText {
  const result: ParsedBrokerSnapshotText = {};
  if (!raw.trim()) return result;

  const extractLabeled = (pattern: RegExp): number | undefined => {
    const m = raw.match(pattern);
    if (!m || !m[1]) return undefined;
    const cleaned = m[1].replace(/[₹Rs,\s]/gi, "");
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : undefined;
  };

  result.availableCash = extractLabeled(
    /(?:available\s*(?:cash|balance|margin|for\s*f&o)|opening\s*balance|cash\s*balance|clear\s*cash)[^\d+-]*([+-]?\s*₹?\s*[\d,]+(?:\.\d+)?)/i,
  );
  result.marginUsed = extractLabeled(
    /(?:margin\s*(?:used|utili[sz]ed)|used\s*margin|collateral\s*used)[^\d+-]*([+-]?\s*₹?\s*[\d,]+(?:\.\d+)?)/i,
  );
  result.todayPnl = extractLabeled(
    /(?:today(?:'s|s)?\s*(?:realis[ea]d\s*|gross\s*)?p&l|realis[ea]d\s*p&l|booked\s*p&l|gross\s*p&l|total\s*p&l|net\s*p&l|p&l)[^\d+-]*([+-]?\s*₹?\s*[\d,]+(?:\.\d+)?)/i,
  );
  result.charges = extractLabeled(
    /(?:total\s*charges|charges(?:\s*&\s*taxes)?|brokerage(?:\s*&\s*taxes)?|taxes)[^\d+-]*([+-]?\s*₹?\s*[\d,]+(?:\.\d+)?)/i,
  );

  return result;
}

export const parseGrowwSnapshotText = parseBrokerSnapshotText;

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string,
) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
