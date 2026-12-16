import { useCallback, useEffect, useMemo, useState } from "react";
import { createWorker } from "tesseract.js";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Upload,
  X,
  Zap,
} from "lucide-react";
import type {
  BrokerSnapshotInput,
  NewEntryInput,
  WorkspaceMode,
} from "../hooks/useTradeLedger";
import { formatSupabaseError } from "../lib/supabaseClient";
import {
  BROKER_ORDER,
  MISTAKE_TAGS,
  SEGMENTS,
  STRATEGY_PRESETS,
  type BrokerAccount,
  type BrokerName,
  type BrokerStats,
  type LedgerEntry,
  type ParsedImportRow,
  type SegmentType,
} from "../types/trading";
import { inferExpiryDay } from "../utils/ledgerAnalytics";
import {
  BROKER_THEMES,
  formatDateIN,
  formatINR,
  formatPct,
  getTodayIST,
} from "../utils/formatters";
import {
  buildScreenshotExternalRef,
  computeScreenshotMetrics,
  detectIndexSpec,
  parseBrokerScreenshotOCR,
} from "../utils/growwScreenshotParser";
import {
  buildCanonicalTradeTupleKey,
  extractTupleKeyFromEntry,
  parseBrokerReportFile,
  parseBrokerSnapshotText,
} from "../utils/importParsers";

interface SyncBrokersModalProps {
  isOpen: boolean;
  onClose: () => void;
  brokers: BrokerAccount[];
  brokerStats: BrokerStats[];
  initialBroker?: BrokerName;
  entries: LedgerEntry[];
  workspaceMode: WorkspaceMode;
  onBulkImport: (rows: ParsedImportRow[]) => Promise<number>;
  onSaveSnapshot: (input: BrokerSnapshotInput) => Promise<void>;
  onSaveScreenshotTrade: (input: NewEntryInput) => Promise<unknown>;
}

type SyncTab = "REPORT" | "SCREENSHOT" | "SNAPSHOT";

const BROKER_REPORT_HINTS: Record<BrokerName, string> = {
  Groww: "Profile → Reports → F&O / Stocks P&L (.xlsx / .csv)",
  Zerodha: "Console → Reports → P&L / Tax P&L / Tradebook (.xlsx / .csv)",
  Upstox: "Account → Reports → Profit & Loss / Trade History (.xlsx / .csv)",
  "Angel One": "Reports → Realized P&L / Tradebook Statement (.xlsx / .csv)",
};

const BROKER_SNAPSHOT_PLACEHOLDERS: Record<BrokerName, string> = {
  Groww:
    'Paste Groww summary e.g. "Available Cash ₹1,42,500 Margin Used ₹64,000 Today\'s P&L +₹5,420 Charges ₹185"',
  Zerodha:
    'Paste Kite/Console text e.g. "Available margin ₹1,10,000 Used margin ₹45,000 Realized P&L +₹3,850 Charges ₹142"',
  Upstox:
    'Paste Upstox summary e.g. "Available balance ₹85,000 Used margin ₹32,000 Gross P&L +₹2,640 Total Charges ₹118"',
  "Angel One":
    'Paste Angel One summary e.g. "Available cash ₹72,000 Margin utilized ₹28,500 Booked P&L +₹1,950 Charges ₹96"',
};

const SCREENSHOT_STRATEGY_OPTIONS = [
  "ORB Breakout",
  "VWAP Rejection",
  "EMA Crossover",
  "Support / Resistance",
  "Expiry Gamma / Straddle",
  "Momentum Scalp",
  "Trend Continuation",
] as const;

const CUSTOM_STRATEGY_VALUE = "__CUSTOM__";

export function SyncGrowwModal({
  isOpen,
  onClose,
  brokers,
  brokerStats,
  initialBroker = "Groww",
  entries,
  workspaceMode,
  onBulkImport,
  onSaveSnapshot,
  onSaveScreenshotTrade,
}: SyncBrokersModalProps) {
  const [selectedBroker, setSelectedBroker] =
    useState<BrokerName>(initialBroker);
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
  const [batchMistake, setBatchMistake] = useState<string>("Followed Plan");

  const selectedBrokerAccount = useMemo(
    () =>
      brokers.find((b) => b.broker_name === selectedBroker) ??
      brokers.find((b) => b.is_primary) ??
      brokers[0],
    [brokers, selectedBroker],
  );

  const selectedBrokerStats = useMemo(
    () => brokerStats.find((s) => s.broker.broker_name === selectedBroker),
    [brokerStats, selectedBroker],
  );

  const selectedBrokerId = selectedBrokerAccount?.id ?? "";
  const selectedBrokerEntries = useMemo(
    () =>
      selectedBrokerId
        ? entries.filter((e) => e.broker_id === selectedBrokerId)
        : entries,
    [entries, selectedBrokerId],
  );

  // Tab 3: Quick Daily Snapshot state
  const [pasteRaw, setPasteRaw] = useState("");
  const [snapDate, setSnapDate] = useState(getTodayIST());
  const [snapSegment, setSnapSegment] = useState<SegmentType>(SEGMENTS[0]);
  const [snapStrategy, setSnapStrategy] = useState<string>(STRATEGY_PRESETS[0]);
  const [snapMistakeTag, setSnapMistakeTag] = useState<string>("Followed Plan");
  const [snapExpiryDay, setSnapExpiryDay] = useState<boolean>(() =>
    inferExpiryDay({ date: getTodayIST(), segment: SEGMENTS[0] }),
  );
  const [availableCash, setAvailableCash] = useState<string>("");
  const [marginUsed, setMarginUsed] = useState<string>("");
  const [todayPnl, setTodayPnl] = useState<string>("");
  const [charges, setCharges] = useState<string>("0");
  const [snapNotes, setSnapNotes] = useState<string>("");
  const [syncCapitalToCashPlusMargin, setSyncCapitalToCashPlusMargin] =
    useState<boolean>(true);

  // Tab 2: Upload Screenshot (OCR) state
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
  const [shotMistakeTag, setShotMistakeTag] = useState<string>("Followed Plan");
  const [shotExpiryDay, setShotExpiryDay] = useState<boolean>(false);

  // Sync initialBroker whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setSelectedBroker(initialBroker);
      setErrorMsg("");
    }
  }, [isOpen, initialBroker]);

  // Keep Snapshot availableCash / marginUsed synced with selected broker when switching pills
  useEffect(() => {
    if (!isOpen) return;
    setAvailableCash(
      selectedBrokerStats ? String(selectedBrokerStats.availableCash) : "",
    );
    setMarginUsed(
      selectedBrokerStats ? String(selectedBrokerStats.marginUtilized) : "",
    );
  }, [isOpen, selectedBroker, selectedBrokerStats]);

  // Clean up object URLs on unmount/replace
  useEffect(() => {
    return () => {
      if (shotPreviewUrl) URL.revokeObjectURL(shotPreviewUrl);
    };
  }, [shotPreviewUrl]);

  const handleSelectBroker = (broker: BrokerName) => {
    if (broker === selectedBroker) return;
    setSelectedBroker(broker);
    setErrorMsg("");
    setParsedRows([]);
    setSummaryMsg("");
  };

  const processScreenshotImage = useCallback(
    async (file: File) => {
      setErrorMsg("");
      setShowRawOcr(false);
      setOcrBusy(true);
      setOcrProgress(5);
      setOcrStatus(`Initializing local OCR engine for ${selectedBroker}...`);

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
        const parsed = parseBrokerScreenshotOCR(text, selectedBroker);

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
        setShotExpiryDay(
          inferExpiryDay({
            date: parsed.tradeDate,
            segment: parsed.segment,
            text: parsed.symbol,
          }),
        );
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
    },
    [selectedBroker],
  );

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
        brokerName: selectedBroker,
        symbol: shotSymbol || "NIFTY",
        tradeDate: shotDate,
        buyAvg: Number(shotBuyAvg) || 0,
        sellAvg: Number(shotSellAvg) || 0,
        qty: Number(shotQty) || 0,
      }),
    [selectedBroker, shotSymbol, shotDate, shotBuyAvg, shotSellAvg, shotQty],
  );

  const isScreenshotDuplicate = useMemo(() => {
    const qtyNum = Math.round(Number(shotQty) || 0);
    const buyNum = Number(shotBuyAvg) || 0;
    const sellNum = Number(shotSellAvg) || 0;
    const tupleKey =
      qtyNum > 0 && shotSymbol.trim()
        ? buildCanonicalTradeTupleKey({
            symbol: shotSymbol,
            tradeDate: shotDate,
            buyAvg: buyNum,
            sellAvg: sellNum,
            qty: qtyNum,
          })
        : null;

    return selectedBrokerEntries.some(
      (e) =>
        e.external_ref === shotExternalRef ||
        (tupleKey !== null && extractTupleKeyFromEntry(e) === tupleKey),
    );
  }, [
    selectedBrokerEntries,
    shotExternalRef,
    shotSymbol,
    shotDate,
    shotBuyAvg,
    shotSellAvg,
    shotQty,
  ]);

  if (!isOpen) return null;

  const activeTheme = BROKER_THEMES[selectedBroker];

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await parseBrokerReportFile(
        file,
        selectedBroker,
        selectedBrokerEntries,
        selectedBrokerId || undefined,
      );
      setParsedRows(res.rows);
      setSummaryMsg(res.sheetSummary);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : `Failed to parse ${selectedBroker} Excel/CSV report.`,
      );
      setParsedRows([]);
    } finally {
      setBusy(false);
    }
  };

  const updateRowField = (
    idx: number,
    patch: Partial<
      Pick<
        ParsedImportRow,
        "margin_used" | "strategy" | "mistake_tag" | "is_expiry_day"
      >
    >,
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
        mistake_tag: batchMistake.trim() || row.mistake_tag,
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
      console.error(`${selectedBroker} P&L import save error:`, err);
      setErrorMsg(formatSupabaseError(err, "Failed to save imported trades."));
    } finally {
      setBusy(false);
    }
  };

  const handleAutoParsePaste = (text: string) => {
    setPasteRaw(text);
    const parsed = parseBrokerSnapshotText(text);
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
        brokerName: selectedBroker,
        date: snapDate,
        availableCash: cashNum,
        marginUsed: marginNum,
        todayRealizedPnl: pnlNum,
        charges: chargesNum,
        segment: snapSegment,
        strategy: snapStrategy,
        mistake_tag: snapMistakeTag || null,
        is_expiry_day: snapExpiryDay,
        notes: snapNotes,
        syncBalanceToCashPlusMargin: syncCapitalToCashPlusMargin,
      });
      onClose();
    } catch (err) {
      console.error(`${selectedBroker} snapshot save error:`, err);
      setErrorMsg(
        formatSupabaseError(err, `Failed to save ${selectedBroker} snapshot.`),
      );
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
        `Duplicate trade detected: this exact (symbol, date, buy avg, sell avg, qty) trade is already saved under ${selectedBroker}.`,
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
    const brokerTag = `${selectedBroker.toLowerCase().replace(/\s+/g, "-")}-screenshot-ocr`;

    setBusy(true);
    setErrorMsg("");
    try {
      await onSaveScreenshotTrade({
        broker_id: selectedBrokerId,
        entry_date: shotDate,
        entry_type: "TRADE",
        segment: shotIndexSpec.segment,
        gross_amount: shotMetrics.grossPnl,
        charges: totalChargesNum,
        margin_used: shotMetrics.marginUsed,
        strategy: resolvedStrategy || null,
        mistake_tag: shotMistakeTag.trim() || null,
        is_expiry_day: shotExpiryDay,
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
        tags: [brokerTag],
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
      : selectedBrokerStats?.availableCash ?? 0;
  const previewMargin =
    marginUsed.trim() !== ""
      ? Number(marginUsed) || 0
      : selectedBrokerStats?.marginUtilized ?? 0;
  const previewBrokerBalance = syncCapitalToCashPlusMargin
    ? previewCash + previewMargin
    : (selectedBrokerStats?.currentBalance ?? 0) +
      ((Number(todayPnl) || 0) - Math.abs(Number(charges) || 0));
  const previewNetToday =
    (Number(todayPnl) || 0) - Math.abs(Number(charges) || 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm dark:bg-black/75">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#1C212C] dark:bg-[#0B0E14]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-[#1A1F29]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#00D09C]">
              <Zap className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                  Sync Brokers (Free)
                </h2>
                <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-num text-[10px] font-semibold text-emerald-700 dark:bg-[#00D09C]/15 dark:text-[#00D09C]">
                  ₹0 · SheetJS &amp; Client-Side OCR
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Free P&amp;L reports, screenshots, and 10-second snapshots for Groww, Upstox, Angel One &amp; Zerodha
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

        {/* Prominent Broker Selector Pill Bar + Download Hint */}
        <div className="border-b border-slate-200 bg-slate-50/80 px-5 py-3 dark:border-[#1A1F29] dark:bg-[#0E1118]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {BROKER_ORDER.map((broker) => {
                const theme = BROKER_THEMES[broker];
                const isSelected = selectedBroker === broker;
                return (
                  <button
                    key={broker}
                    type="button"
                    onClick={() => handleSelectBroker(broker)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      isSelected
                        ? `${theme.badgeBg} ${theme.badgeText} ${theme.badgeBorder} shadow-sm`
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-400 dark:hover:border-[#323A4C] dark:hover:text-slate-200"
                    }`}
                  >
                    <span className={`h-2 w-2 rounded-full ${theme.dotBg}`} />
                    <span>{broker}</span>
                    {broker === "Groww" && (
                      <span className="rounded bg-emerald-600/15 px-1 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-700 dark:bg-[#00D09C]/20 dark:text-[#00D09C]">
                        Primary
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <span
              className={`rounded-md border px-2 py-0.5 font-num text-[10px] font-medium ${activeTheme.badgeBg} ${activeTheme.badgeText} ${activeTheme.badgeBorder}`}
            >
              Target: {selectedBroker}
            </span>
          </div>

          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
            <Download className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
            <span>
              <strong className="text-slate-800 dark:text-slate-200">
                {selectedBroker}:
              </strong>{" "}
              {BROKER_REPORT_HINTS[selectedBroker]}
            </span>
          </div>
        </div>

        {/* 3 Sync Method Tabs */}
        <div className="grid grid-cols-1 gap-1 border-b border-slate-200 bg-slate-50 px-5 py-2 dark:border-[#1A1F29] dark:bg-[#10131A] sm:grid-cols-3">
          <button
            type="button"
            onClick={() => {
              setTab("REPORT");
              setErrorMsg("");
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              tab === "REPORT"
                ? "bg-emerald-600 text-white dark:bg-[#00D09C] dark:text-[#06120E]"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>1. Upload P&amp;L Report</span>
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
            <span>2. Upload Screenshot</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("SNAPSHOT");
              setErrorMsg("");
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              tab === "SNAPSHOT"
                ? "bg-emerald-600 text-white dark:bg-[#00D09C] dark:text-[#06120E]"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            <span>3. 10-Second Sync</span>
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

          {/* TAB 1: UPLOAD P&L REPORT */}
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
                  Drop {selectedBroker} F&amp;O or Equity Statement (.xlsx / .csv)
                </p>
                <p className="mt-1 max-w-xl text-xs text-slate-500">
                  Exported from{" "}
                  <strong className="text-slate-700 dark:text-slate-300">
                    {selectedBroker} ({BROKER_REPORT_HINTS[selectedBroker]})
                  </strong>
                  . Auto-detects lot sizes (NIFTY 65, SENSEX 20, BANKNIFTY 30), brokerage + taxes, and exact Net Won After Taxes.
                </p>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => handleFile(e.target.files?.[0])}
                />
                <span className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 shadow-sm dark:border-[#252C3B] dark:bg-[#161B24] dark:text-slate-200 dark:shadow-none">
                  <Upload className="h-3.5 w-3.5" />
                  {busy ? "Parsing Report..." : `Choose ${selectedBroker} .xlsx / .csv`}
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
                      Apply Strategy / Margin to All Rows:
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
                      <select
                        value={batchMistake}
                        onChange={(e) => setBatchMistake(e.target.value)}
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                      >
                        <option value="">No Mistake Tag</option>
                        {MISTAKE_TAGS.map((mt) => (
                          <option key={mt} value={mt}>
                            {mt}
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
                    <table className="w-full min-w-[920px] text-left text-xs">
                      <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-[#10131A]">
                        <tr>
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Symbol / Segment</th>
                          <th className="px-3 py-2">Margin Used (₹)</th>
                          <th className="px-3 py-2">Strategy</th>
                          <th className="px-3 py-2">Mistake Tag</th>
                          <th className="px-2 py-2 text-center">Expiry</th>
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
                              <div className="max-w-[180px] truncate font-medium text-slate-800 dark:text-slate-200">
                                {r.symbol || r.notes}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {r.segment}
                                {r.quantity ? ` · Qty ${r.quantity}` : ""}
                                {r.buy_avg && r.sell_avg
                                  ? ` · ₹${r.buy_avg.toFixed(1)}→₹${r.sell_avg.toFixed(1)}`
                                  : ""}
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
                                list="broker-strategy-presets"
                                disabled={r.isDuplicate}
                                value={r.strategy}
                                onChange={(e) =>
                                  updateRowField(i, {
                                    strategy: e.target.value,
                                  })
                                }
                                placeholder="Strategy..."
                                className="w-28 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-emerald-500 focus:outline-none disabled:opacity-50 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                              />
                            </td>
                            <td className="px-3 py-2">
                              <select
                                disabled={r.isDuplicate}
                                value={r.mistake_tag}
                                onChange={(e) =>
                                  updateRowField(i, {
                                    mistake_tag: e.target.value,
                                  })
                                }
                                className="w-28 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-emerald-500 focus:outline-none disabled:opacity-50 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                              >
                                <option value="">Untagged</option>
                                {MISTAKE_TAGS.map((mt) => (
                                  <option key={mt} value={mt}>
                                    {mt}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-2 py-2 text-center">
                              <input
                                type="checkbox"
                                disabled={r.isDuplicate}
                                checked={Boolean(r.is_expiry_day)}
                                onChange={(e) =>
                                  updateRowField(i, {
                                    is_expiry_day: e.target.checked,
                                  })
                                }
                                className="h-3.5 w-3.5 rounded border-slate-300 text-amber-500 focus:ring-amber-500 dark:border-slate-600 dark:bg-[#090B0F]"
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
                    <datalist id="broker-strategy-presets">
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
                      Save {newRowCount} {selectedBroker} Trade(s) to Desk
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* TAB 2: UPLOAD SCREENSHOT (FREE CLIENT-SIDE OCR) */}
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
                    Drop {selectedBroker} P&amp;L Screenshot, Browse, or Press{" "}
                    <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-num text-[10px] dark:border-slate-700 dark:bg-slate-900">
                      Ctrl + V
                    </kbd>
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Recognizes Groww, Zerodha (Kite/Console), Upstox &amp; Angel One · 100% Free Client-Side OCR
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
                    {ocrBusy ? "Extracting..." : `Select ${selectedBroker} Screenshot`}
                  </span>
                </label>

                {/* Thumbnail Preview & Progress */}
                <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1C212C] dark:bg-[#10131A] md:col-span-5">
                  {shotPreviewUrl ? (
                    <div className="space-y-2">
                      <img
                        src={shotPreviewUrl}
                        alt={`Uploaded ${selectedBroker} P&L screenshot preview`}
                        className="max-h-36 w-full rounded-lg border border-slate-200 bg-black/5 object-contain dark:border-[#222835] dark:bg-black/40"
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
                      <span>{selectedBroker} screenshot preview appears here</span>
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
                        Verify Extracted {selectedBroker} Trade Details
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Review or adjust any OCR field before saving under{" "}
                        <strong className="text-slate-700 dark:text-slate-300">
                          {selectedBroker}
                        </strong>{" "}
                        ({workspaceMode === "REAL" ? "My Real Desk" : "Demo Preview"})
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
                        Duplicate detected: this exact (symbol, date, buy avg, sell avg, qty) trade already exists under {selectedBroker}.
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

                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                        Mistake / Execution Tag
                      </label>
                      <select
                        value={shotMistakeTag}
                        onChange={(e) => setShotMistakeTag(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:focus:border-[#00D09C]/60"
                      >
                        <option value="">Untagged</option>
                        {MISTAKE_TAGS.map((mt) => (
                          <option key={mt} value={mt}>
                            {mt}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-end">
                      <label className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-[#222835] dark:bg-[#090B0F]">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          Expiry Day Trade
                        </span>
                        <input
                          type="checkbox"
                          checked={shotExpiryDay}
                          onChange={(e) => setShotExpiryDay(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-500 dark:border-slate-600 dark:bg-[#0B0E14]"
                        />
                      </label>
                    </div>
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
                        : `Save ${selectedBroker} Trade to ${
                            workspaceMode === "REAL"
                              ? "My Real Desk"
                              : "Demo Preview"
                          }`}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* TAB 3: QUICK DAILY SNAPSHOT (10-SECOND SYNC) */}
          {tab === "SNAPSHOT" && (
            <form onSubmit={handleSnapshotSubmit} className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-[#1C212C] dark:bg-[#10131A]">
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <ClipboardPaste className="h-3.5 w-3.5 text-emerald-600 dark:text-[#00D09C]" />
                    <span>
                      Smart Paste from {selectedBroker} Web / App (Optional)
                    </span>
                  </label>
                  <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 dark:text-[#00D09C]">
                    <Sparkles className="h-3 w-3" /> Auto-extracts ₹ values
                  </span>
                </div>
                <textarea
                  rows={2}
                  value={pasteRaw}
                  onChange={(e) => handleAutoParsePaste(e.target.value)}
                  placeholder={BROKER_SNAPSHOT_PLACEHOLDERS[selectedBroker]}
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
                    Today&apos;s Gross P&amp;L (₹)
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
                    Charges &amp; Taxes (₹)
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
                    placeholder={`End-of-day ${selectedBroker} summary`}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600 dark:focus:border-[#00D09C]/60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Mistake / Execution Tag
                  </label>
                  <select
                    value={snapMistakeTag}
                    onChange={(e) => setSnapMistakeTag(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:focus:border-[#00D09C]/60"
                  >
                    <option value="">Untagged</option>
                    {MISTAKE_TAGS.map((mt) => (
                      <option key={mt} value={mt}>
                        {mt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-end">
                  <label className="flex w-full cursor-pointer items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-[#222835] dark:bg-[#090B0F]">
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      Expiry Day Trade
                    </span>
                    <input
                      type="checkbox"
                      checked={snapExpiryDay}
                      onChange={(e) => setSnapExpiryDay(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-500 dark:border-slate-600 dark:bg-[#0B0E14]"
                    />
                  </label>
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
                  Align {selectedBroker} Balance with Available Cash + Margin Used
                </span>
              </label>

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 dark:border-[#00D09C]/30 dark:bg-[#0E1517] sm:grid-cols-4">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-slate-500">
                    {selectedBroker} Balance
                  </p>
                  <p className="font-num mt-0.5 text-xs font-semibold text-slate-900 dark:text-white">
                    {formatINR(previewBrokerBalance)}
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
                  {busy ? "Saving..." : `Save ${selectedBroker} Snapshot`}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export const SyncBrokersModal = SyncGrowwModal;
