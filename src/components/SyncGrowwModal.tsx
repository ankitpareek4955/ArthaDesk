import { useCallback, useEffect, useMemo, useState } from "react";
import { createWorker } from "tesseract.js";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  FileSpreadsheet,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Upload,
  X,
  Zap,
} from "lucide-react";
import type {
  GrowwSnapshotInput,
  NewEntryInput,
  WorkspaceMode,
} from "../hooks/useTradeLedger";
import { formatSupabaseError } from "../lib/supabaseClient";
import {
  SEGMENTS,
  STRATEGY_PRESETS,
  type BrokerStats,
  type LedgerEntry,
  type ParsedImportRow,
  type SegmentType,
} from "../types/trading";
import {
  formatDateIN,
  formatINR,
  formatPct,
  getTodayIST,
} from "../utils/formatters";
import {
  buildScreenshotExternalRef,
  computeScreenshotMetrics,
  detectIndexSpec,
  parseGrowwScreenshotOCR,
} from "../utils/growwScreenshotParser";
import {
  parseBrokerReportFile,
  parseGrowwSnapshotText,
} from "../utils/importParsers";

interface SyncGrowwModalProps {
  isOpen: boolean;
  onClose: () => void;
  entries: LedgerEntry[];
  growwBrokerId: string;
  growwStats?: BrokerStats;
  workspaceMode: WorkspaceMode;
  onBulkImport: (rows: ParsedImportRow[]) => Promise<number>;
  onSaveSnapshot: (input: GrowwSnapshotInput) => Promise<void>;
  onSaveScreenshotTrade: (input: NewEntryInput) => Promise<unknown>;
}

type SyncTab = "REPORT" | "SNAPSHOT" | "SCREENSHOT";

const SCREENSHOT_STRATEGY_OPTIONS = [
  "ORB Breakout",
  "VWAP Rejection",
  "EMA Crossover",
  "Support / Resistance",
  "Expiry Gamma",
  "Momentum Scalp",
  "Trend Continuation",
] as const;

const CUSTOM_STRATEGY_VALUE = "__CUSTOM__";

export function SyncGrowwModal({
  isOpen,
  onClose,
  entries,
  growwBrokerId,
  growwStats,
  workspaceMode,
  onBulkImport,
  onSaveSnapshot,
  onSaveScreenshotTrade,
}: SyncGrowwModalProps) {
  const [tab, setTab] = useState<SyncTab>("REPORT");
  const [dragActive, setDragActive] = useState(false);
  const [parsedRows, setParsedRows] = useState<ParsedImportRow[]>([]);
  const [summaryMsg, setSummaryMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [busy, setBusy] = useState(false);

  // Batch "Apply to all rows" helper state
  const [batchMargin, setBatchMargin] = useState<string>("");
  const [batchStrategy, setBatchStrategy] = useState<string>(
    STRATEGY_PRESETS[0],
  );

  // Tab 2: Quick Daily Snapshot state
  const [pasteRaw, setPasteRaw] = useState("");
  const [snapDate, setSnapDate] = useState(getTodayIST());
  const [snapSegment, setSnapSegment] = useState<SegmentType>(SEGMENTS[0]);
  const [snapStrategy, setSnapStrategy] = useState<string>(STRATEGY_PRESETS[0]);
  const [availableCash, setAvailableCash] = useState<string>(
    growwStats ? String(growwStats.availableCash) : "",
  );
  const [marginUsed, setMarginUsed] = useState<string>(
    growwStats ? String(growwStats.marginUtilized) : "",
  );
  const [todayPnl, setTodayPnl] = useState<string>("");
  const [charges, setCharges] = useState<string>("0");
  const [snapNotes, setSnapNotes] = useState<string>("");
  const [syncCapitalToCashPlusMargin, setSyncCapitalToCashPlusMargin] =
    useState<boolean>(true);

  // Tab 3: Upload Groww Screenshot (OCR) state
  const [shotPreviewUrl, setShotPreviewUrl] = useState<string | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatus, setOcrStatus] = useState("");
  const [ocrRawText, setOcrRawText] = useState("");
  const [showRawOcr, setShowRawOcr] = useState(false);
  const [shotParsedReady, setShotParsedReady] = useState(false);

  const [shotSymbol, setShotSymbol] = useState("");
  const [shotDate, setShotDate] = useState(getTodayIST());
  const [shotBuyAvg, setShotBuyAvg] = useState("");
  const [shotSellAvg, setShotSellAvg] = useState("");
  const [shotQty, setShotQty] = useState("65");
  const [shotTradeCount, setShotTradeCount] = useState(1);
  const [shotTotalCharges, setShotTotalCharges] = useState("40");
  const [shotExtractedRealised, setShotExtractedRealised] = useState<
    number | null
  >(null);
  const [shotStrategySelect, setShotStrategySelect] = useState<string>(
    SCREENSHOT_STRATEGY_OPTIONS[0],
  );
  const [shotCustomStrategy, setShotCustomStrategy] = useState("");

  // Clean up object URLs on unmount/replace
  useEffect(() => {
    return () => {
      if (shotPreviewUrl) URL.revokeObjectURL(shotPreviewUrl);
    };
  }, [shotPreviewUrl]);

  const processScreenshotImage = useCallback(async (file: File) => {
    setErrorMsg("");
    setShowRawOcr(false);
    setOcrBusy(true);
    setOcrProgress(5);
    setOcrStatus("Initializing local OCR engine...");

    const objectUrl = URL.createObjectURL(file);
    setShotPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return objectUrl;
    });

    let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
    try {
      worker = await createWorker("eng", 1, {
        logger: (m) => {
          if (typeof m.progress === "number") {
            setOcrProgress(Math.max(5, Math.round(m.progress * 100)));
          }
          if (m.status) {
            setOcrStatus(m.status);
          }
        },
      });

      const {
        data: { text },
      } = await worker.recognize(objectUrl);

      setOcrRawText(text);
      const parsed = parseGrowwScreenshotOCR(text);

      setShotSymbol(parsed.symbol);
      setShotDate(parsed.tradeDate);
      setShotBuyAvg(parsed.buyAvg > 0 ? String(parsed.buyAvg) : "");
      setShotSellAvg(parsed.sellAvg > 0 ? String(parsed.sellAvg) : "");
      setShotQty(String(parsed.qty));
      setShotTradeCount(parsed.tradeCount);
      setShotTotalCharges(
        parsed.totalCharges > 0
          ? String(parsed.totalCharges)
          : String(40 * parsed.tradeCount),
      );
      setShotExtractedRealised(parsed.extractedRealisedPnl);
      setShotParsedReady(true);
      setOcrProgress(100);
      setOcrStatus("Extraction complete");
    } catch (err) {
      console.error("Tesseract OCR error:", err);
      setErrorMsg(
        formatSupabaseError(
          err,
          "Could not extract text from screenshot. Try a clearer crop or enter values manually below.",
        ),
      );
      setShotParsedReady(true);
    } finally {
      if (worker) {
        await worker.terminate();
      }
      setOcrBusy(false);
    }
  }, []);

  // Support Ctrl+V image paste while Screenshot tab is active
  useEffect(() => {
    if (!isOpen || tab !== "SCREENSHOT") return;
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            processScreenshotImage(file);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [isOpen, tab, processScreenshotImage]);

  const shotIndexSpec = useMemo(
    () => detectIndexSpec(shotSymbol || "NIFTY"),
    [shotSymbol],
  );

  const shotMetrics = useMemo(
    () =>
      computeScreenshotMetrics({
        symbol: shotSymbol || "NIFTY",
        buyAvg: Number(shotBuyAvg) || 0,
        sellAvg: Number(shotSellAvg) || 0,
        qty: Number(shotQty) || 0,
        totalCharges: Math.abs(Number(shotTotalCharges) || 0),
        tradeCount: shotTradeCount,
        extractedRealisedPnl: shotExtractedRealised,
      }),
    [
      shotSymbol,
      shotBuyAvg,
      shotSellAvg,
      shotQty,
      shotTotalCharges,
      shotTradeCount,
      shotExtractedRealised,
    ],
  );

  const shotExternalRef = useMemo(
    () =>
      buildScreenshotExternalRef({
        symbol: shotSymbol || "NIFTY",
        tradeDate: shotDate,
        buyAvg: Number(shotBuyAvg) || 0,
        sellAvg: Number(shotSellAvg) || 0,
        qty: Number(shotQty) || 0,
      }),
    [shotSymbol, shotDate, shotBuyAvg, shotSellAvg, shotQty],
  );

  const isScreenshotDuplicate = useMemo(
    () => entries.some((e) => e.external_ref === shotExternalRef),
    [entries, shotExternalRef],
  );

  if (!isOpen) return null;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await parseBrokerReportFile(file, "Groww", entries);
      setParsedRows(res.rows);
      setSummaryMsg(res.sheetSummary);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Failed to parse Groww Excel/CSV report.",
      );
      setParsedRows([]);
    } finally {
      setBusy(false);
    }
  };

  const updateRowField = (
    idx: number,
    patch: Partial<Pick<ParsedImportRow, "margin_used" | "strategy">>,
  ) => {
    setParsedRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)),
    );
  };

  const handleApplyToAll = () => {
    const marginVal =
      batchMargin.trim() !== ""
        ? Math.max(0, Number(batchMargin) || 0)
        : undefined;
    setParsedRows((prev) =>
      prev.map((row) => ({
        ...row,
        margin_used: marginVal !== undefined ? marginVal : row.margin_used,
        strategy: batchStrategy.trim() || row.strategy,
      })),
    );
  };

  const handleImportSubmit = async () => {
    setBusy(true);
    setErrorMsg("");
    try {
      await onBulkImport(parsedRows);
      setParsedRows([]);
      setSummaryMsg("");
      onClose();
    } catch (err) {
      console.error("Groww P&L import save error:", err);
      setErrorMsg(formatSupabaseError(err, "Failed to save imported trades."));
    } finally {
      setBusy(false);
    }
  };

  const handleAutoParsePaste = (text: string) => {
    setPasteRaw(text);
    const parsed = parseGrowwSnapshotText(text);
    if (parsed.availableCash !== undefined) {
      setAvailableCash(String(parsed.availableCash));
    }
    if (parsed.marginUsed !== undefined) {
      setMarginUsed(String(parsed.marginUsed));
    }
    if (parsed.todayPnl !== undefined) {
      setTodayPnl(String(parsed.todayPnl));
    }
    if (parsed.charges !== undefined) {
      setCharges(String(parsed.charges));
    }
  };

  const handleSnapshotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg("");
    try {
      const cashNum =
        availableCash.trim() !== "" ? Number(availableCash) : null;
      const marginNum = marginUsed.trim() !== "" ? Number(marginUsed) : null;
      const pnlNum = todayPnl.trim() !== "" ? Number(todayPnl) : null;
      const chargesNum = Math.abs(Number(charges) || 0);

      if (
        (cashNum !== null && !Number.isFinite(cashNum)) ||
        (marginNum !== null && !Number.isFinite(marginNum)) ||
        (pnlNum !== null && !Number.isFinite(pnlNum))
      ) {
        setErrorMsg("Enter valid numeric INR amounts.");
        setBusy(false);
        return;
      }

      await onSaveSnapshot({
        date: snapDate,
        availableCash: cashNum,
        marginUsed: marginNum,
        todayRealizedPnl: pnlNum,
        charges: chargesNum,
        segment: snapSegment,
        strategy: snapStrategy,
        notes: snapNotes,
        syncBalanceToCashPlusMargin: syncCapitalToCashPlusMargin,
      });
      onClose();
    } catch (err) {
      console.error("Groww snapshot save error:", err);
      setErrorMsg(formatSupabaseError(err, "Failed to save Groww snapshot."));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveScreenshotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shotSymbol.trim()) {
      setErrorMsg("Please enter the Contract / Symbol.");
      return;
    }
    const qtyNum = Math.round(Number(shotQty) || 0);
    if (qtyNum <= 0) {
      setErrorMsg("Quantity must be greater than 0.");
      return;
    }
    if (isScreenshotDuplicate) {
      setErrorMsg(
        "Duplicate trade detected: this exact (symbol, date, buy avg, sell avg, qty) trade is already saved.",
      );
      return;
    }

    const buyNum = Number(shotBuyAvg) || 0;
    const sellNum = Number(shotSellAvg) || 0;
    const totalChargesNum = Math.abs(Number(shotTotalCharges) || 0);
    const resolvedStrategy =
      shotStrategySelect === CUSTOM_STRATEGY_VALUE
        ? shotCustomStrategy.trim()
        : shotStrategySelect.trim();

    setBusy(true);
    setErrorMsg("");
    try {
      await onSaveScreenshotTrade({
        broker_id: growwBrokerId,
        entry_date: shotDate,
        entry_type: "TRADE",
        segment: shotIndexSpec.segment,
        gross_amount: shotMetrics.grossPnl,
        charges: totalChargesNum,
        margin_used: shotMetrics.marginUsed,
        strategy: resolvedStrategy || null,
        tax_breakdown: {
          brokerage: shotMetrics.brokerage,
          govt_taxes: shotMetrics.govtTaxes,
          buy_avg: buyNum,
          sell_avg: sellNum,
          qty: qtyNum,
          lot_size: shotMetrics.lotSize,
          stt: 0,
          exchangeTxn: 0,
          sebi: 0,
          stampDuty: 0,
          gst: 0,
          govtTaxesTotal: shotMetrics.govtTaxes,
          total: totalChargesNum,
        },
        notes: `${shotSymbol.trim()} (Qty: ${qtyNum} · Buy ₹${buyNum.toFixed(2)} → Sell ₹${sellNum.toFixed(2)})`,
        tags: ["groww-screenshot-ocr"],
        external_ref: shotExternalRef,
      });
      onClose();
    } catch (err) {
      console.error("Save screenshot trade error:", err);
      setErrorMsg(
        formatSupabaseError(err, "Failed to save screenshot trade to desk."),
      );
    } finally {
      setBusy(false);
    }
  };

  const newRowCount = parsedRows.filter((r) => !r.isDuplicate).length;
  const dupRowCount = parsedRows.length - newRowCount;

  const previewCash =
    availableCash.trim() !== ""
      ? Number(availableCash) || 0
      : growwStats?.availableCash ?? 0;
  const previewMargin =
    marginUsed.trim() !== ""
      ? Number(marginUsed) || 0
      : growwStats?.marginUtilized ?? 0;
  const previewGrowwBalance = syncCapitalToCashPlusMargin
    ? previewCash + previewMargin
    : (growwStats?.currentBalance ?? 0) +
      ((Number(todayPnl) || 0) - Math.abs(Number(charges) || 0));
  const previewNetToday =
    (Number(todayPnl) || 0) - Math.abs(Number(charges) || 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm dark:bg-black/75">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#1C212C] dark:bg-[#0B0E14]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#1A1F29]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#00D09C]">
              <Zap className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Sync Groww (Free)
                </h2>
                <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-num text-[10px] font-semibold text-emerald-700 dark:bg-[#00D09C]/15 dark:text-[#00D09C]">
                  ₹0 · Client-Side OCR &amp; SheetJS
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Upload Groww P&amp;L Excel/CSV, paste a daily snapshot, or drop a Groww F&amp;O screenshot
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-500 hover:text-slate-900 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-400 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 3 Tabs */}
        <div className="grid grid-cols-1 gap-1 border-b border-slate-200 bg-slate-50 px-5 py-2 dark:border-[#1A1F29] dark:bg-[#10131A] sm:grid-cols-3">
          <button
            type="button"
            onClick={() => {
              setTab("REPORT");
              setErrorMsg("");
            }}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              tab === "REPORT"
                ? "bg-emerald-600 text-white dark:bg-[#00D09C] dark:text-[#06120E]"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            Excel / CSV Report
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("SNAPSHOT");
              setErrorMsg("");
            }}
            className={`rounded-lg py-2 text-xs font-semibold transition ${
              tab === "SNAPSHOT"
                ? "bg-emerald-600 text-white dark:bg-[#00D09C] dark:text-[#06120E]"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            Quick Daily Snapshot
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("SCREENSHOT");
              setErrorMsg("");
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              tab === "SCREENSHOT"
                ? "bg-emerald-600 text-white dark:bg-[#00D09C] dark:text-[#06120E]"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <Camera className="h-3.5 w-3.5" />
            <span>Upload Groww Screenshot</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {errorMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-500/35 dark:bg-red-500/10 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* TAB 1: UPLOAD GROWW REPORT */}
          {tab === "REPORT" && (
            <>
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  handleFile(e.dataTransfer.files?.[0]);
                }}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition ${
                  dragActive
                    ? "border-emerald-500 bg-emerald-50/70 dark:border-[#00D09C] dark:bg-[#00D09C]/10"
                    : "border-slate-300 bg-slate-50 hover:border-emerald-500 dark:border-[#242B3A] dark:bg-[#10131A] dark:hover:border-[#00D09C]/50"
                }`}
              >
                <FileSpreadsheet className="h-8 w-8 text-emerald-600 dark:text-[#00D09C]" />
                <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                  Drop Groww F&amp;O or Equity P&amp;L Statement (.xlsx / .csv)
                </p>
                <p className="mt-1 max-w-lg text-xs text-slate-500">
                  Exported from{" "}
                  <strong className="text-slate-700 dark:text-slate-300">
                    Groww Profile → Reports → F&amp;O P&amp;L / Stocks P&amp;L
                  </strong>
                  . Charges are treated as Brokerage + Govt Taxes to show exact Net Won After Taxes.
                </p>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => handleFile(e.target.files?.[0])}
                />
                <span className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm dark:border-[#252C3B] dark:bg-[#161B24] dark:text-slate-200 dark:shadow-none">
                  <Upload className="h-3.5 w-3.5" />
                  {busy ? "Parsing Report..." : "Choose .xlsx or .csv File"}
                </span>
              </label>

              {summaryMsg && (
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs dark:border-[#1C212C] dark:bg-[#10131A]">
                  <span className="text-slate-700 dark:text-slate-300">
                    {summaryMsg}
                  </span>
                  <span className="font-num text-slate-500 dark:text-slate-400">
                    <strong className="text-emerald-600 dark:text-[#00D09C]">
                      {newRowCount} new
                    </strong>{" "}
                    · {dupRowCount} duplicate(s) skipped
                  </span>
                </div>
              )}

              {parsedRows.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1C212C] dark:bg-[#10131A]">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Apply to all rows:
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        value={batchMargin}
                        onChange={(e) => setBatchMargin(e.target.value)}
                        placeholder="Margin Used (₹)"
                        className="font-num w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                      />
                      <select
                        value={batchStrategy}
                        onChange={(e) => setBatchStrategy(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                      >
                        <option value="">No Strategy</option>
                        {STRATEGY_PRESETS.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={handleApplyToAll}
                        className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/15 dark:text-[#00D09C] dark:hover:bg-[#00D09C]/25"
                      >
                        Apply All
                      </button>
                    </div>
                  </div>

                  <div className="max-h-64 overflow-auto rounded-xl border border-slate-200 dark:border-[#1C212C]">
                    <table className="w-full min-w-[760px] text-left text-xs">
                      <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-[#10131A]">
                        <tr>
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Symbol / Segment</th>
                          <th className="px-3 py-2">Margin Used (₹)</th>
                          <th className="px-3 py-2">Strategy</th>
                          <th className="px-3 py-2 text-right">Gross P&amp;L</th>
                          <th className="px-3 py-2 text-right">Taxes/Fees</th>
                          <th className="px-3 py-2 text-right">Net Won</th>
                          <th className="px-3 py-2 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#171B24]">
                        {parsedRows.map((r, i) => (
                          <tr
                            key={`${r.external_ref}-${i}`}
                            className={r.isDuplicate ? "opacity-45" : ""}
                          >
                            <td className="font-num whitespace-nowrap px-3 py-2 text-slate-700 dark:text-slate-300">
                              {formatDateIN(r.entry_date)}
                            </td>
                            <td className="px-3 py-2">
                              <div className="max-w-[170px] truncate font-medium text-slate-800 dark:text-slate-200">
                                {r.symbol || r.notes}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {r.segment}
                                {r.quantity ? ` · Qty ${r.quantity}` : ""}
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="number"
                                min="0"
                                disabled={r.isDuplicate}
                                value={r.margin_used || ""}
                                onChange={(e) =>
                                  updateRowField(i, {
                                    margin_used: Math.max(
                                      0,
                                      Number(e.target.value) || 0,
                                    ),
                                  })
                                }
                                placeholder="₹ Margin"
                                className="font-num w-24 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-emerald-500 focus:outline-none disabled:opacity-50 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <input
                                type="text"
                                list="groww-strategy-presets"
                                disabled={r.isDuplicate}
                                value={r.strategy}
                                onChange={(e) =>
                                  updateRowField(i, {
                                    strategy: e.target.value,
                                  })
                                }
                                placeholder="Strategy..."
                                className="w-32 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-emerald-500 focus:outline-none disabled:opacity-50 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                              />
                            </td>
                            <td className="font-num whitespace-nowrap px-3 py-2 text-right text-slate-700 dark:text-slate-300">
                              {formatINR(r.gross_amount, { showSign: true })}
                            </td>
                            <td className="font-num whitespace-nowrap px-3 py-2 text-right text-amber-700 dark:text-amber-300">
                              -{formatINR(r.charges)}
                            </td>
                            <td
                              className={`font-num whitespace-nowrap px-3 py-2 text-right font-semibold ${
                                r.net_amount >= 0
                                  ? "text-emerald-600 dark:text-[#00D09C]"
                                  : "text-red-600 dark:text-red-400"
                              }`}
                            >
                              {formatINR(r.net_amount, { showSign: true })}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 text-right">
                              {r.isDuplicate ? (
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-[#171B24] dark:text-slate-400">
                                  Duplicate
                                </span>
                              ) : (
                                <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:bg-[#00D09C]/15 dark:text-[#00D09C]">
                                  Ready
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <datalist id="groww-strategy-presets">
                      {STRATEGY_PRESETS.map((st) => (
                        <option key={st} value={st} />
                      ))}
                    </datalist>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busy || newRowCount === 0}
                      onClick={handleImportSubmit}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50 dark:bg-[#00D09C] dark:text-[#06120E] dark:hover:bg-[#19DFAD]"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Save {newRowCount} Groww Trade(s) to Desk
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* TAB 2: QUICK DAILY SNAPSHOT */}
          {tab === "SNAPSHOT" && (
            <form onSubmit={handleSnapshotSubmit} className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-[#1C212C] dark:bg-[#10131A]">
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <ClipboardPaste className="h-3.5 w-3.5 text-emerald-600 dark:text-[#00D09C]" />
                    <span>Smart Paste from Groww Web Dashboard (Optional)</span>
                  </label>
                  <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 dark:text-[#00D09C]">
                    <Sparkles className="h-3 w-3" /> Auto-extracts ₹ values
                  </span>
                </div>
                <textarea
                  rows={2}
                  value={pasteRaw}
                  onChange={(e) => handleAutoParsePaste(e.target.value)}
                  placeholder='Paste text e.g. "Available Cash ₹1,42,500 Margin Used ₹64,000 Today&apos;s P&L +₹5,420 Charges ₹185"'
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600 dark:focus:border-[#00D09C]/60"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Available Cash (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={availableCash}
                    onChange={(e) => setAvailableCash(e.target.value)}
                    placeholder="e.g. 142500"
                    className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600 dark:focus:border-[#00D09C]/60"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Margin Used (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={marginUsed}
                    onChange={(e) => setMarginUsed(e.target.value)}
                    placeholder="e.g. 64000"
                    className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600 dark:focus:border-[#00D09C]/60"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Today&apos;s Realized P&amp;L (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={todayPnl}
                    onChange={(e) => setTodayPnl(e.target.value)}
                    placeholder="e.g. 5420 or -2100"
                    className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600 dark:focus:border-[#00D09C]/60"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Charges &amp; Govt Taxes (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={charges}
                    onChange={(e) => setCharges(e.target.value)}
                    placeholder="e.g. 185"
                    className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600 dark:focus:border-[#00D09C]/60"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Date
                  </label>
                  <input
                    type="date"
                    value={snapDate}
                    onChange={(e) => setSnapDate(e.target.value)}
                    className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:focus:border-[#00D09C]/60"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Primary Segment
                  </label>
                  <select
                    value={snapSegment}
                    onChange={(e) =>
                      setSnapSegment(e.target.value as SegmentType)
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:focus:border-[#00D09C]/60"
                  >
                    {SEGMENTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Strategy
                  </label>
                  <select
                    value={snapStrategy}
                    onChange={(e) => setSnapStrategy(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:focus:border-[#00D09C]/60"
                  >
                    <option value="">No Strategy</option>
                    {STRATEGY_PRESETS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Snapshot Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={snapNotes}
                    onChange={(e) => setSnapNotes(e.target.value)}
                    placeholder="End-of-day Groww F&O summary"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600 dark:focus:border-[#00D09C]/60"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={syncCapitalToCashPlusMargin}
                  onChange={(e) =>
                    setSyncCapitalToCashPlusMargin(e.target.checked)
                  }
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 dark:border-slate-600 dark:bg-[#090B0F] dark:text-[#00D09C]"
                />
                <span>
                  Align Groww Balance with Available Cash + Margin Used
                </span>
              </label>

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 dark:border-[#00D09C]/30 dark:bg-[#0E1517] sm:grid-cols-4">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">
                    Groww Balance
                  </p>
                  <p className="font-num mt-0.5 text-xs font-semibold text-slate-900 dark:text-white">
                    {formatINR(previewGrowwBalance)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">
                    Margin Used
                  </p>
                  <p className="font-num mt-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                    {formatINR(previewMargin)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">
                    Available Cash
                  </p>
                  <p className="font-num mt-0.5 text-xs font-semibold text-emerald-700 dark:text-[#00D09C]">
                    {formatINR(previewCash)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">
                    Net Won (After Tax)
                  </p>
                  <p
                    className={`font-num mt-0.5 text-xs font-semibold ${
                      previewNetToday >= 0
                        ? "text-emerald-600 dark:text-[#00D09C]"
                        : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {formatINR(previewNetToday, { showSign: true })}
                  </p>
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50 dark:bg-[#00D09C] dark:text-[#06120E] dark:hover:bg-[#19DFAD]"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {busy ? "Saving..." : "Save to Desk"}
                </button>
              </div>
            </form>
          )}

          {/* TAB 3: UPLOAD GROWW SCREENSHOT (FREE CLIENT-SIDE OCR) */}
          {tab === "SCREENSHOT" && (
            <div className="space-y-4">
              {/* Dropzone + Thumbnail + Paste Zone */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file && file.type.startsWith("image/")) {
                      processScreenshotImage(file);
                    }
                  }}
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-5 text-center transition md:col-span-7 ${
                    dragActive
                      ? "border-emerald-500 bg-emerald-50/70 dark:border-[#00D09C] dark:bg-[#00D09C]/10"
                      : "border-slate-300 bg-slate-50 hover:border-emerald-500 dark:border-[#242B3A] dark:bg-[#10131A] dark:hover:border-[#00D09C]/50"
                  }`}
                >
                  <ImageIcon className="h-8 w-8 text-emerald-600 dark:text-[#00D09C]" />
                  <p className="mt-2 text-xs font-semibold text-slate-900 dark:text-white">
                    Drop Groww F&amp;O P&amp;L Screenshot, Click to Browse, or Press{" "}
                    <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-num text-[10px] dark:border-slate-700 dark:bg-slate-900">
                      Ctrl + V
                    </kbd>
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Supports .png, .jpg, .jpeg, .webp · 100% Free Client-Side OCR (Tesseract.js)
                  </p>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) processScreenshotImage(file);
                    }}
                  />
                  <span className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm dark:border-[#252C3B] dark:bg-[#161B24] dark:text-slate-200 dark:shadow-none">
                    <Upload className="h-3.5 w-3.5" />
                    {ocrBusy ? "Extracting..." : "Select Screenshot Image"}
                  </span>
                </label>

                {/* Thumbnail Preview & Progress */}
                <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1C212C] dark:bg-[#10131A] md:col-span-5">
                  {shotPreviewUrl ? (
                    <div className="space-y-2">
                      <img
                        src={shotPreviewUrl}
                        alt="Uploaded Groww P&L screenshot preview"
                        className="max-h-36 w-full rounded-lg border border-slate-200 object-contain bg-black/5 dark:border-[#222835] dark:bg-black/40"
                      />
                      {ocrRawText && (
                        <button
                          type="button"
                          onClick={() => setShowRawOcr((v) => !v)}
                          className="text-[10px] font-medium text-slate-500 underline-offset-2 hover:underline dark:text-slate-400"
                        >
                          {showRawOcr ? "Hide Raw OCR Text" : "View Raw OCR Text"}
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-1 flex-col items-center justify-center py-6 text-center text-xs text-slate-400">
                      <Camera className="mb-1.5 h-6 w-6 opacity-50" />
                      <span>Screenshot thumbnail appears here</span>
                    </div>
                  )}

                  {(ocrBusy || ocrProgress > 0) && (
                    <div className="mt-2 space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1 capitalize">
                          {ocrBusy && (
                            <Loader2 className="h-3 w-3 animate-spin text-emerald-600 dark:text-[#00D09C]" />
                          )}
                          {ocrStatus || "Processing"}
                        </span>
                        <span className="font-num">{ocrProgress}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#1B202C]">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all dark:bg-[#00D09C]"
                          style={{ width: `${ocrProgress}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {showRawOcr && ocrRawText && (
                <pre className="max-h-28 overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3 font-num text-[10px] text-slate-600 dark:border-[#1C212C] dark:bg-[#10131A] dark:text-slate-400">
                  {ocrRawText}
                </pre>
              )}

              {/* Editable Verification Card */}
              {(shotParsedReady || shotSymbol) && (
                <form
                  onSubmit={handleSaveScreenshotSubmit}
                  className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-[#1C212C] dark:bg-[#10131A]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-[#1A1F29]">
                    <div>
                      <h3 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-800 dark:text-slate-200">
                        Verify Extracted Trade Details
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Review or adjust any OCR field before saving to{" "}
                        {workspaceMode === "REAL" ? "My Real Desk" : "Demo Preview"}
                      </p>
                    </div>
                    <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-num text-[10px] font-semibold text-emerald-700 dark:border-[#00D09C]/30 dark:bg-[#00D09C]/10 dark:text-[#00D09C]">
                      1 Lot = {shotIndexSpec.lotSize} ({shotIndexSpec.indexLabel}) ·{" "}
                      {shotMetrics.lotsTraded} Lot{shotMetrics.lotsTraded === 1 ? "" : "s"}
                    </span>
                  </div>

                  {shotMetrics.pnlMismatchWarning && (
                    <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>{shotMetrics.pnlMismatchWarning}</span>
                    </div>
                  )}

                  {isScreenshotDuplicate && (
                    <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Duplicate detected: this exact (symbol, date, buy avg, sell avg, qty) trade already exists in your desk.
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Contract / Symbol
                      </label>
                      <input
                        type="text"
                        required
                        value={shotSymbol}
                        onChange={(e) => setShotSymbol(e.target.value)}
                        placeholder="NIFTY 15 DEC 26 26000 Call"
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:focus:border-[#00D09C]/60"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Trade Date
                      </label>
                      <input
                        type="date"
                        required
                        value={shotDate}
                        onChange={(e) => setShotDate(e.target.value)}
                        className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:focus:border-[#00D09C]/60"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Buy Avg (₹)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={shotBuyAvg}
                        onChange={(e) => setShotBuyAvg(e.target.value)}
                        placeholder="81.10"
                        className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:focus:border-[#00D09C]/60"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Sell Avg (₹)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        value={shotSellAvg}
                        onChange={(e) => setShotSellAvg(e.target.value)}
                        placeholder="85.70"
                        className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:focus:border-[#00D09C]/60"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Qty (Lot = {shotIndexSpec.lotSize})
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        required
                        value={shotQty}
                        onChange={(e) => setShotQty(e.target.value)}
                        className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:focus:border-[#00D09C]/60"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Total Charges (₹)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={shotTotalCharges}
                        onChange={(e) => setShotTotalCharges(e.target.value)}
                        placeholder="59.76"
                        className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:focus:border-[#00D09C]/60"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Strategy
                      </label>
                      <select
                        value={shotStrategySelect}
                        onChange={(e) => setShotStrategySelect(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:focus:border-[#00D09C]/60"
                      >
                        {SCREENSHOT_STRATEGY_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                        <option value={CUSTOM_STRATEGY_VALUE}>
                          + Custom Strategy...
                        </option>
                      </select>
                    </div>

                    {shotStrategySelect === CUSTOM_STRATEGY_VALUE && (
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                          Custom Strategy Name
                        </label>
                        <input
                          type="text"
                          value={shotCustomStrategy}
                          onChange={(e) => setShotCustomStrategy(e.target.value)}
                          placeholder="Enter strategy..."
                          className="w-full rounded-lg border border-emerald-400 bg-white px-3 py-2 text-xs text-slate-900 focus:outline-none dark:border-[#00D09C]/50 dark:bg-[#090B0F] dark:text-white"
                        />
                      </div>
                    )}
                  </div>

                  {/* Live Auto-Recalculating Breakdown Box */}
                  <div className="grid grid-cols-2 gap-3 rounded-xl border border-emerald-200 bg-white p-3.5 dark:border-[#00D09C]/30 dark:bg-[#0B0E14] sm:grid-cols-5">
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-slate-500">
                        Margin Used
                      </p>
                      <p className="font-num mt-0.5 text-xs font-semibold text-slate-900 dark:text-white">
                        {formatINR(shotMetrics.marginUsed)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-slate-500">
                        Gross P&amp;L
                      </p>
                      <p
                        className={`font-num mt-0.5 text-xs font-semibold ${
                          shotMetrics.grossPnl >= 0
                            ? "text-emerald-600 dark:text-[#00D09C]"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {formatINR(shotMetrics.grossPnl, { showSign: true })}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-slate-500">
                        Brokerage (₹20+₹20)
                      </p>
                      <p className="font-num mt-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                        -{formatINR(shotMetrics.brokerage)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-slate-500">
                        Govt Taxes &amp; Fees
                      </p>
                      <p className="font-num mt-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                        -{formatINR(shotMetrics.govtTaxes)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-slate-500">
                        Net Won After Taxes
                      </p>
                      <p
                        className={`font-num mt-0.5 text-xs font-bold ${
                          shotMetrics.netWonAfterTaxes >= 0
                            ? "text-emerald-600 dark:text-[#00D09C]"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {formatINR(shotMetrics.netWonAfterTaxes, {
                          showSign: true,
                        })}{" "}
                        <span className="text-[10px] font-medium">
                          ({formatPct(shotMetrics.tradeRoiPct)} ROI)
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={busy || isScreenshotDuplicate}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50 dark:bg-[#00D09C] dark:text-[#06120E] dark:hover:bg-[#19DFAD]"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {busy
                        ? "Saving..."
                        : workspaceMode === "REAL"
                        ? "Save Trade to My Real Desk"
                        : "Save Trade to Demo Preview"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
