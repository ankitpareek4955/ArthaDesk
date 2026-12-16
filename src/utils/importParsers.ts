import * as XLSX from "xlsx";
import type {
  BrokerName,
  EnrichedLedgerEntry,
  LedgerEntry,
  ParsedImportRow,
  SegmentType,
} from "../types/trading";
import { estimateGrowwCharges } from "./growwCharges";

function normalizeHeader(h: unknown): string {
  return String(h ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ");
}

function parseNumber(val: unknown): number {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  const cleaned = String(val ?? "")
    .replace(/[₹,\s]/g, "")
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
  if (s.includes("BANKNIFTY")) return "BANKNIFTY F&O";
  if (s.includes("NIFTY")) return "NIFTY F&O";
  if (s.includes("SENSEX") || s.includes("BANKEX")) return "SENSEX F&O";
  if (
    s.includes("CE") ||
    s.includes("PE") ||
    s.includes("FUT") ||
    s.includes("F&O") ||
    s.includes("FO") ||
    s.includes("NFO") ||
    s.includes("OPT")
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
    const idx = headers.findIndex((h) => h === cand || h.includes(cand));
    if (idx !== -1) return idx;
  }
  return -1;
}

/**
 * Parses Groww (.xlsx / .csv), Zerodha Console, Upstox, or Angel One reports.
 * Handles Groww's multi-row metadata preambles by scanning for the header row.
 */
export async function parseBrokerReportFile(
  file: File,
  brokerName: BrokerName,
  existingEntries: LedgerEntry[],
): Promise<{
  rows: ParsedImportRow[];
  sheetSummary: string;
}> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array", cellDates: false });

  const existingSignatures = new Set(
    existingEntries.map((e) =>
      e.external_ref
        ? e.external_ref
        : `${e.entry_date}|${e.segment ?? ""}|${e.gross_amount.toFixed(2)}|${(e.notes ?? "").slice(0, 40)}`,
    ),
  );

  const parsedRows: ParsedImportRow[] = [];
  const sheetsProcessed: string[] = [];
  const fileRefCounts = new Map<string, number>();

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

  for (const sheetName of targetSheets) {
    const sheet = workbook.Sheets[sheetName];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: "",
    });
    if (matrix.length === 0) continue;

    // Scan first 30 rows to locate actual column header row
    let headerRowIdx = -1;
    let headers: string[] = [];
    for (let i = 0; i < Math.min(30, matrix.length); i++) {
      const candidate = matrix[i].map(normalizeHeader);
      const hasSymbol = candidate.some(
        (h) =>
          h.includes("symbol") ||
          h.includes("stock name") ||
          h.includes("scrip") ||
          h.includes("contract") ||
          h.includes("instrument"),
      );
      const hasPnlOrDate = candidate.some(
        (h) =>
          h.includes("p l") ||
          h.includes("pnl") ||
          h.includes("profit") ||
          h.includes("date"),
      );
      if (hasSymbol && hasPnlOrDate) {
        headerRowIdx = i;
        headers = candidate;
        break;
      }
    }

    if (headerRowIdx === -1) continue;
    sheetsProcessed.push(sheetName);

    const dateIdx = findColumnIndex(headers, [
      "sell date",
      "exit date",
      "execution date",
      "trade date",
      "order execution time",
      "date",
      "entry date",
    ]);
    const symbolIdx = findColumnIndex(headers, [
      "stock name",
      "contract",
      "trading symbol",
      "symbol",
      "scrip name",
      "scrip",
      "instrument",
    ]);
    const segIdx = findColumnIndex(headers, ["segment", "exchange", "product", "type"]);
    const grossIdx = findColumnIndex(headers, [
      "realised p l",
      "realized p l",
      "realised pnl",
      "realized pnl",
      "gross p l",
      "gross pnl",
      "p l",
      "pnl",
      "profit loss",
      "net p l",
    ]);
    const chargesIdx = findColumnIndex(headers, [
      "total charges",
      "charges",
      "brokerage taxes",
      "brokerage",
      "taxes",
    ]);
    const buyValIdx = findColumnIndex(headers, ["buy value", "buy amount", "turnover"]);
    const sellValIdx = findColumnIndex(headers, ["sell value", "sell amount"]);
    const qtyIdx = findColumnIndex(headers, ["quantity", "qty"]);

    // Optional separate brokerage / tax columns in Groww P&L reports
    const extraChargeIndices = headers
      .map((h, idx) =>
        [
          "stt",
          "sebi",
          "gst",
          "stamp duty",
          "exchange txn",
          "dp charges",
          "ipft",
        ].some((k) => h.includes(k))
          ? idx
          : -1,
      )
      .filter((idx) => idx !== -1);

    for (let r = headerRowIdx + 1; r < matrix.length; r++) {
      const row = matrix[r];
      if (!row || row.every((c) => String(c ?? "").trim() === "")) continue;

      const symbolRaw = symbolIdx >= 0 ? String(row[symbolIdx] ?? "").trim() : "";
      if (!symbolRaw || symbolRaw.toLowerCase().startsWith("total")) continue;

      const isoDate =
        (dateIdx >= 0 ? parseDateToISO(row[dateIdx]) : null) ??
        new Date().toISOString().slice(0, 10);

      const grossAmount = grossIdx >= 0 ? parseNumber(row[grossIdx]) : 0;
      if (grossAmount === 0 && grossIdx >= 0) {
        // Skip zero-P&L summary lines unless quantity > 0
        const qty = qtyIdx >= 0 ? parseNumber(row[qtyIdx]) : 0;
        if (qty === 0) continue;
      }

      const rawSeg = segIdx >= 0 ? String(row[segIdx] ?? "") : sheetName;
      const segment = inferSegmentFromSymbol(symbolRaw, rawSeg);

      let charges = chargesIdx >= 0 ? Math.abs(parseNumber(row[chargesIdx])) : 0;
      if (charges === 0 && extraChargeIndices.length > 0) {
        charges = extraChargeIndices.reduce(
          (sum, idx) => sum + Math.abs(parseNumber(row[idx])),
          0,
        );
      }

      const buyValue =
        buyValIdx >= 0 ? Math.abs(parseNumber(row[buyValIdx])) : 0;
      const sellValue =
        sellValIdx >= 0 ? Math.abs(parseNumber(row[sellValIdx])) : 0;
      const quantityVal = qtyIdx >= 0 ? Math.abs(parseNumber(row[qtyIdx])) : 0;

      // If report only had gross P&L and no charge columns, estimate charges cleanly
      if (charges === 0 && grossAmount !== 0) {
        const turnover = buyValue + sellValue;
        charges = estimateGrowwCharges({
          segment,
          grossPnl: grossAmount,
          turnoverOverride: turnover > 0 ? turnover : undefined,
        }).total;
      }

      const grossRounded = Number(grossAmount.toFixed(2));
      const chargesRounded = Number(charges.toFixed(2));
      const netRounded = Number((grossRounded - chargesRounded).toFixed(2));

      const qtyText = qtyIdx >= 0 && row[qtyIdx] ? ` (Qty: ${row[qtyIdx]})` : "";
      const notes = `${symbolRaw}${qtyText} — Imported ${brokerName} report`;
      const baseRef = `import_${brokerName.toLowerCase().replace(/\s+/g, "_")}_${isoDate}_${symbolRaw.replace(/[^a-zA-Z0-9]/g, "")}_${grossRounded}`;
      const occ = (fileRefCounts.get(baseRef) ?? 0) + 1;
      fileRefCounts.set(baseRef, occ);
      const externalRef = `${baseRef}_${occ}`;
      const fallbackSig = `${isoDate}|${segment}|${grossRounded.toFixed(2)}|${notes.slice(0, 40)}`;

      const isDuplicate =
        existingSignatures.has(externalRef) ||
        existingSignatures.has(baseRef) ||
        existingSignatures.has(fallbackSig);

      parsedRows.push({
        entry_date: isoDate,
        broker_name: brokerName,
        entry_type: "TRADE",
        segment,
        symbol: symbolRaw,
        buy_value: buyValue > 0 ? Number(buyValue.toFixed(2)) : undefined,
        sell_value: sellValue > 0 ? Number(sellValue.toFixed(2)) : undefined,
        quantity: quantityVal > 0 ? quantityVal : undefined,
        gross_amount: grossRounded,
        charges: chargesRounded,
        net_amount: netRounded,
        margin_used: buyValue > 0 ? Number(buyValue.toFixed(2)) : 0,
        strategy: "",
        notes,
        tags: [`${brokerName.toLowerCase().replace(/\s+/g, "-")}-import`],
        external_ref: externalRef,
        isDuplicate,
      });
    }
  }

  return {
    rows: parsedRows,
    sheetSummary:
      sheetsProcessed.length > 0
        ? `Parsed ${parsedRows.length} row(s) from ${sheetsProcessed.join(", ")}`
        : "No recognized P&L / trade table headers found. Verify the file format.",
  };
}

export function exportLedgerToCSV(entries: EnrichedLedgerEntry[]): string {
  const header = [
    "Date",
    "Broker",
    "Type",
    "Segment",
    "Strategy",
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

export interface ParsedGrowwSnapshotText {
  availableCash?: number;
  marginUsed?: number;
  todayPnl?: number;
  charges?: number;
}

/**
 * Extracts Groww web dashboard numbers from copied clipboard text
 * (e.g. "Available Cash ₹1,42,500 Margin Used ₹64,000 Today's P&L +₹5,420 Charges ₹185").
 */
export function parseGrowwSnapshotText(raw: string): ParsedGrowwSnapshotText {
  const result: ParsedGrowwSnapshotText = {};
  if (!raw.trim()) return result;

  const extractLabeled = (pattern: RegExp): number | undefined => {
    const m = raw.match(pattern);
    if (!m || !m[1]) return undefined;
    const cleaned = m[1].replace(/[₹,\s]/g, "");
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : undefined;
  };

  result.availableCash = extractLabeled(
    /(?:available\s*(?:cash|balance|margin|for\s*f&o)|cash\s*balance|clear\s*cash)[^\d+-]*([+-]?\s*₹?\s*[\d,]+(?:\.\d+)?)/i,
  );
  result.marginUsed = extractLabeled(
    /(?:margin\s*(?:used|utili[sz]ed)|used\s*margin)[^\d+-]*([+-]?\s*₹?\s*[\d,]+(?:\.\d+)?)/i,
  );
  result.todayPnl = extractLabeled(
    /(?:today(?:'s|s)?\s*(?:realis?ed\s*)?p&l|realis?ed\s*p&l|total\s*p&l|net\s*p&l|p&l)[^\d+-]*([+-]?\s*₹?\s*[\d,]+(?:\.\d+)?)/i,
  );
  result.charges = extractLabeled(
    /(?:charges|brokerage(?:\s*&\s*taxes)?|taxes)[^\d+-]*([+-]?\s*₹?\s*[\d,]+(?:\.\d+)?)/i,
  );

  return result;
}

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
