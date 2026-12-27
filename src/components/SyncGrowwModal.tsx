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
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
  Zap,
  ZoomIn,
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
  type BrokerFeeProfile,
  type BrokerName,
  type BrokerStats,
  type ImportColumnMapping,
  type LedgerEntry,
  type ParsedImportRow,
  type SegmentType,
} from "../types/trading";
import { inferExpiryDay } from "../utils/ledgerAnalytics";
import {
  BROKER_THEMES,
  formatDateIN,
  formatINR,
  getTodayIST,
} from "../utils/formatters";
import {
  buildScreenshotExternalRef,
  buildTaxBreakdownFromStagedTrade,
  detectIndexSpec,
  parseUniversalScreenshotOCR,
  type StagedScreenshotTrade,
} from "../utils/growwScreenshotParser";
import {
  buildCanonicalTradeTupleKey,
  extractTupleKeyFromEntry,
  parseBrokerReportFile,
  parseBrokerSnapshotText,
  type InspectedBrokerSheet,
} from "../utils/importParsers";
import { ProGateBanner, ProLockBadge } from "./ProLockBadge";
import { preprocessImageForOcr } from "../utils/ocrImagePreprocessor";

interface SyncBrokersModalProps {
  isOpen: boolean;
  onClose: () => void;
  brokers: BrokerAccount[];
  brokerStats: BrokerStats[];
  initialBroker?: BrokerName;
  initialTab?: SyncTab;
  entries: LedgerEntry[];
  workspaceMode: WorkspaceMode;
  vaultStrategies?: string[];
  feeProfiles?: Record<BrokerName, BrokerFeeProfile>;
  onBulkImport: (rows: ParsedImportRow[]) => Promise<number>;
  onSaveSnapshot: (input: BrokerSnapshotInput) => Promise<void>;
  onSaveScreenshotTrade: (input: NewEntryInput) => Promise<unknown>;
  onSyncBrokerBalance?: (
    brokerName: BrokerName,
    targetBalance: number,
  ) => Promise<void>;
  isProActive?: boolean;
  onRequirePro?: (
    triggerFeature?: string,
    triggerDescription?: string,
  ) => void;
}

interface UploadedScreenshotSummary {
  id: string;
  fileName: string;
  previewUrl: string;
  isDarkThemeDetected: boolean;
  detectedBroker: BrokerName | null;
  screenTotalPnl: number | null;
  extractedBalance: number | null;
  verifiedVsScreenTotal: boolean;
  verificationMessage: string | null;
  rawText: string;
  reconstructedLines: string[];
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

export function SyncGrowwModal({
  isOpen,
  onClose,
  brokers,
  brokerStats,
  initialBroker = "Groww",
  initialTab = "REPORT",
  entries,
  workspaceMode,
  vaultStrategies = [],
  feeProfiles,
  onBulkImport,
  onSaveSnapshot,
  onSaveScreenshotTrade: _onSaveScreenshotTrade,
  onSyncBrokerBalance,
  isProActive = true,
  onRequirePro,
}: SyncBrokersModalProps) {
  const primaryBrokerName: BrokerName = useMemo(
    () => brokers.find((b) => b.is_primary)?.broker_name ?? "Groww",
    [brokers],
  );
  const [selectedBroker, setSelectedBroker] =
    useState<BrokerName>(initialBroker);
  const [tab, setTab] = useState<SyncTab>("REPORT");
  const [dragActive, setDragActive] = useState(false);
  const [parsedRows, setParsedRows] = useState<ParsedImportRow[]>([]);
  const [lastReportFile, setLastReportFile] = useState<File | null>(null);
  const [inspectedSheet, setInspectedSheet] =
    useState<InspectedBrokerSheet | null>(null);
  const [mappingOverride, setMappingOverride] = useState<
    Partial<ImportColumnMapping>
  >({});
  const [showColumnMapper, setShowColumnMapper] = useState(false);
  const [summaryMsg, setSummaryMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [busy, setBusy] = useState(false);

  // Batch "Apply to all rows" helper state
  const [batchMargin, setBatchMargin] = useState<string>("");
  const [batchStrategy, setBatchStrategy] = useState<string>(
    STRATEGY_PRESETS[0],
  );
  const [batchMistake, setBatchMistake] = useState<string>("Followed Plan");

  const availableStrategies = useMemo(
    () =>
      Array.from(
        new Set([
          ...STRATEGY_PRESETS,
          ...vaultStrategies.filter((s) => s.trim().length > 0),
        ]),
      ),
    [vaultStrategies],
  );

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

  // Tab 2: Universal Multi-Image Screenshot OCR Staging state
  const [uploadedShots, setUploadedShots] = useState<
    UploadedScreenshotSummary[]
  >([]);
  const [activeShotId, setActiveShotId] = useState<string | null>(null);
  const [zoomShotUrl, setZoomShotUrl] = useState<string | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatus, setOcrStatus] = useState("");
  const [showRawOcr, setShowRawOcr] = useState(false);
  const [stagedTrades, setStagedTrades] = useState<StagedScreenshotTrade[]>([]);
  const [shotBatchDate, setShotBatchDate] = useState<string>("");
  const [shotBatchStrategy, setShotBatchStrategy] = useState<string>(
    STRATEGY_PRESETS[0],
  );
  const [shotBatchMistake, setShotBatchMistake] =
    useState<string>("Followed Plan");
  const [applyExtractedBalance, setApplyExtractedBalance] =
    useState<boolean>(false);

  // Sync initialBroker & initialTab whenever modal opens
  useEffect(() => {
    if (isOpen) {
      setSelectedBroker(!isProActive ? primaryBrokerName : initialBroker);
      setTab(initialTab);
      setErrorMsg("");
    }
  }, [isOpen, initialBroker, initialTab, isProActive, primaryBrokerName]);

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

  // Clean up preview object URLs when shots reset/unmount
  useEffect(() => {
    return () => {
      for (const s of uploadedShots) {
        URL.revokeObjectURL(s.previewUrl);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectBroker = (broker: BrokerName) => {
    if (broker === selectedBroker) return;
    setSelectedBroker(broker);
    setErrorMsg("");
    setParsedRows([]);
    setSummaryMsg("");
  };

  const processScreenshotFiles = useCallback(async (files: File[]) => {
    const imageFiles = files.filter((f) => f.type.startsWith("image/"));
    if (imageFiles.length === 0) return;

    setErrorMsg("");
    setShowRawOcr(false);
    setOcrBusy(true);
    setOcrProgress(5);

    let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
    try {
      setOcrStatus("Loading client-side OCR engine...");
      worker = await createWorker("eng", 1, {
        logger: (m) => {
          if (typeof m.progress === "number" && m.status === "recognizing text") {
            setOcrProgress((prev) =>
              Math.max(prev, Math.min(96, Math.round(m.progress * 100))),
            );
          }
        },
      });

      const newShots: UploadedScreenshotSummary[] = [];
      const newTrades: StagedScreenshotTrade[] = [];

      for (let i = 0; i < imageFiles.length; i++) {
        const file = imageFiles[i];
        const shotId = `shot-${Date.now()}-${i}`;
        setOcrStatus(
          `Preprocessing image ${i + 1} of ${imageFiles.length} (dark/light & 2× upscale)...`,
        );

        const preprocessed = await preprocessImageForOcr(file);
        setOcrStatus(
          `Scanning image ${i + 1} of ${imageFiles.length}${
            preprocessed.isDarkThemeDetected ? " (Dark Mode inverted)" : ""
          }...`,
        );

        const result = await worker.recognize(
          preprocessed.processedDataUrl,
          undefined,
          { blocks: true, text: true },
        );

        const parsed = parseUniversalScreenshotOCR(result.data, {
          sourceImageId: shotId,
          fallbackDate: getTodayIST(),
        });

        newShots.push({
          id: shotId,
          fileName: file.name || `Screenshot ${i + 1}`,
          previewUrl: preprocessed.originalPreviewUrl,
          isDarkThemeDetected: preprocessed.isDarkThemeDetected,
          detectedBroker: parsed.detectedBroker,
          screenTotalPnl: parsed.screenTotalPnl,
          extractedBalance: parsed.extractedBalance,
          verifiedVsScreenTotal: parsed.verifiedVsScreenTotal,
          verificationMessage: parsed.verificationMessage,
          rawText: parsed.rawText,
          reconstructedLines: parsed.reconstructedLines,
        });

        newTrades.push(...parsed.trades);
        setOcrProgress(
          Math.min(99, Math.round(((i + 1) / imageFiles.length) * 100)),
        );
      }

      setUploadedShots((prev) => [...prev, ...newShots]);
      setActiveShotId((prev) => prev ?? newShots[0]?.id ?? null);
      setStagedTrades((prev) => [...prev, ...newTrades]);
      setOcrProgress(100);
      setOcrStatus(
        `Extracted ${newTrades.length} trade row(s) from ${newShots.length} screenshot(s)`,
      );

      if (newTrades.length === 0) {
        setErrorMsg(
          "No structured trade rows were detected automatically. Use '+ Add Missing Row' below or inspect Raw OCR Text.",
        );
      }
    } catch (err) {
      console.error("Universal OCR error:", err);
      setErrorMsg(
        formatSupabaseError(
          err,
          "Could not extract text from screenshot. Try a clearer crop or add rows manually below.",
        ),
      );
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
      const pastedFiles: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) pastedFiles.push(file);
        }
      }
      if (pastedFiles.length > 0) {
        e.preventDefault();
        processScreenshotFiles(pastedFiles);
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [isOpen, tab, processScreenshotFiles]);

  const activeShot = useMemo(
    () =>
      uploadedShots.find((s) => s.id === activeShotId) ??
      uploadedShots[0] ??
      null,
    [uploadedShots, activeShotId],
  );

  const detectedBalanceCandidate = useMemo(() => {
    for (let i = uploadedShots.length - 1; i >= 0; i--) {
      if (uploadedShots[i].extractedBalance !== null) {
        return uploadedShots[i].extractedBalance;
      }
    }
    return null;
  }, [uploadedShots]);

  const detectedBrokerHint = useMemo(() => {
    for (const s of uploadedShots) {
      if (s.detectedBroker && s.detectedBroker !== selectedBroker) {
        return s.detectedBroker;
      }
    }
    return null;
  }, [uploadedShots, selectedBroker]);

  // Duplicate check across staged rows scoped to selected broker
  const stagedDuplicateSet = useMemo(() => {
    const existingRefs = new Set<string>();
    const existingTuples = new Set<string>();
    for (const e of selectedBrokerEntries) {
      if (e.external_ref) existingRefs.add(e.external_ref);
      const tk = extractTupleKeyFromEntry(e);
      if (tk) existingTuples.add(tk);
    }

    const dupIds = new Set<string>();
    const batchKeys = new Set<string>();

    for (const t of stagedTrades) {
      const ref = buildScreenshotExternalRef({
        brokerName: selectedBroker,
        symbol: t.symbol || "TRADE",
        tradeDate: t.entry_date,
        buyAvg: t.buyAvg,
        sellAvg: t.sellAvg,
        qty: t.qty,
        grossPnl: t.grossPnl,
      });
      const tuple = buildCanonicalTradeTupleKey({
        symbol: t.symbol || "TRADE",
        tradeDate: t.entry_date,
        buyAvg: t.buyAvg,
        sellAvg: t.sellAvg,
        qty: t.qty,
        grossPnl: t.grossPnl,
      });

      if (
        existingRefs.has(ref) ||
        existingTuples.has(tuple) ||
        batchKeys.has(tuple)
      ) {
        dupIds.add(t.localId);
      } else {
        batchKeys.add(tuple);
      }
    }
    return dupIds;
  }, [stagedTrades, selectedBrokerEntries, selectedBroker]);

  if (!isOpen) return null;

  const activeTheme = BROKER_THEMES[selectedBroker];

  const runFileParse = async (
    file: File,
    override?: Partial<ImportColumnMapping>,
  ) => {
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await parseBrokerReportFile(
        file,
        selectedBroker,
        selectedBrokerEntries,
        selectedBrokerId || undefined,
        {
          mappingOverride: override,
          feeProfile: feeProfiles?.[selectedBroker],
        },
      );
      setParsedRows(res.rows);
      setSummaryMsg(res.sheetSummary);
      setInspectedSheet(res.inspected);
      if (res.inspected && Object.keys(override ?? {}).length === 0) {
        setMappingOverride(res.inspected.mapping);
      }
      if (res.rows.length === 0 && res.inspected) {
        setShowColumnMapper(true);
      }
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

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setLastReportFile(file);
    setMappingOverride({});
    setShowColumnMapper(false);
    await runFileParse(file);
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

  const updateStagedTrade = (
    localId: string,
    patch: Partial<StagedScreenshotTrade>,
  ) => {
    setStagedTrades((prev) =>
      prev.map((row) => {
        if (row.localId !== localId) return row;
        const next = { ...row, ...patch };

        if (patch.symbol !== undefined) {
          const spec = detectIndexSpec(patch.symbol);
          next.segment = spec.segment;
          next.lotSize = spec.lotSize;
          next.isExpiryDay = inferExpiryDay({
            date: next.entry_date,
            segment: next.segment,
            text: next.symbol,
          });
        }

        if (
          (patch.buyAvg !== undefined ||
            patch.sellAvg !== undefined ||
            patch.qty !== undefined) &&
          next.buyAvg > 0 &&
          next.sellAvg > 0 &&
          next.qty > 0
        ) {
          next.marginUsed = Number((next.buyAvg * next.qty).toFixed(2));
          next.isMarginEstimated = false;
          next.grossPnl = Number(
            ((next.sellAvg - next.buyAvg) * next.qty).toFixed(2),
          );
        }

        next.brokerage =
          next.segment === "Equity Delivery"
            ? 0
            : Math.min(40, Math.abs(next.totalCharges));
        next.govtTaxes = Number(
          Math.max(0, Math.abs(next.totalCharges) - next.brokerage).toFixed(2),
        );
        next.netAfterTax = Number(
          (next.grossPnl - Math.abs(next.totalCharges)).toFixed(2),
        );
        return next;
      }),
    );
  };

  const handleAddMissingStagedRow = () => {
    const dateVal = shotBatchDate || activeShot?.rawText.match(/\d{4}-\d{2}-\d{2}/)?.[0] || getTodayIST();
    const blankRow: StagedScreenshotTrade = {
      localId: `manual-${crypto.randomUUID()}`,
      sourceImageId: activeShot?.id ?? "manual",
      entry_date: dateVal,
      symbol: "NIFTY 26000 CE",
      segment: "NIFTY F&O",
      lotSize: 65,
      qty: 65,
      buyAvg: 0,
      sellAvg: 0,
      ltpEstimate: 0,
      marginUsed: 0,
      isMarginEstimated: false,
      grossPnl: 0,
      totalCharges: 40,
      chargesEstimated: true,
      brokerage: 40,
      govtTaxes: 0,
      netAfterTax: -40,
      strategy: shotBatchStrategy || "",
      mistakeTag: shotBatchMistake || "Followed Plan",
      isExpiryDay: inferExpiryDay({
        date: dateVal,
        segment: "NIFTY F&O",
        text: "NIFTY",
      }),
    };
    setStagedTrades((prev) => [...prev, blankRow]);
  };

  const handleDeleteStagedRow = (localId: string) => {
    setStagedTrades((prev) => prev.filter((r) => r.localId !== localId));
  };

  const handleApplyStagedBatch = () => {
    setStagedTrades((prev) =>
      prev.map((row) => ({
        ...row,
        entry_date: shotBatchDate || row.entry_date,
        strategy: shotBatchStrategy || row.strategy,
        mistakeTag: shotBatchMistake || row.mistakeTag,
      })),
    );
  };

  const handleClearScreenshots = () => {
    for (const s of uploadedShots) URL.revokeObjectURL(s.previewUrl);
    setUploadedShots([]);
    setActiveShotId(null);
    setStagedTrades([]);
    setOcrProgress(0);
    setOcrStatus("");
    setErrorMsg("");
  };

  const handleSaveAllStagedTrades = async () => {
    const readyTrades = stagedTrades.filter(
      (t) => !stagedDuplicateSet.has(t.localId) && t.symbol.trim(),
    );
    if (readyTrades.length === 0) {
      setErrorMsg("No non-duplicate trade rows to save.");
      return;
    }

    const brokerTag = `${selectedBroker.toLowerCase().replace(/\s+/g, "-")}-screenshot-ocr`;
    const rowsToSave: ParsedImportRow[] = readyTrades.map((t) => {
      const ref = buildScreenshotExternalRef({
        brokerName: selectedBroker,
        symbol: t.symbol.trim(),
        tradeDate: t.entry_date,
        buyAvg: t.buyAvg,
        sellAvg: t.sellAvg,
        qty: t.qty,
        grossPnl: t.grossPnl,
      });

      const priceSuffix =
        t.buyAvg > 0 && t.sellAvg > 0
          ? ` · Buy ₹${t.buyAvg.toFixed(2)} → Sell ₹${t.sellAvg.toFixed(2)}`
          : "";

      return {
        entry_date: t.entry_date,
        broker_name: selectedBroker,
        entry_type: "TRADE",
        segment: t.segment,
        symbol: t.symbol.trim(),
        buy_avg: t.buyAvg,
        sell_avg: t.sellAvg,
        quantity: t.qty,
        gross_amount: Number(t.grossPnl.toFixed(2)),
        charges: Number(Math.abs(t.totalCharges).toFixed(2)),
        net_amount: Number(t.netAfterTax.toFixed(2)),
        margin_used: Number(Math.max(0, t.marginUsed).toFixed(2)),
        strategy: t.strategy.trim(),
        mistake_tag: t.mistakeTag.trim(),
        is_expiry_day: t.isExpiryDay,
        tax_breakdown: buildTaxBreakdownFromStagedTrade(t),
        notes: `${t.symbol.trim()} (Qty: ${t.qty}${priceSuffix})`,
        tags: [brokerTag],
        external_ref: ref,
        isDuplicate: false,
      };
    });

    setBusy(true);
    setErrorMsg("");
    try {
      await onBulkImport(rowsToSave);
      if (
        applyExtractedBalance &&
        detectedBalanceCandidate !== null &&
        onSyncBrokerBalance
      ) {
        await onSyncBrokerBalance(selectedBroker, detectedBalanceCandidate);
      }
      handleClearScreenshots();
      onClose();
    } catch (err) {
      console.error("Save screenshot trades error:", err);
      setErrorMsg(
        formatSupabaseError(err, "Failed to save screenshot trades to desk."),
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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm dark:bg-black/75 md:items-center md:p-4">
      <div
        className={`sheet-safe-pb flex max-h-[90dvh] w-full flex-col overflow-hidden overscroll-contain rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#1C212C] dark:bg-[#0B0E14] md:max-h-[94vh] md:rounded-2xl md:pb-0 ${
          tab === "SCREENSHOT" ? "md:max-w-6xl" : "md:max-w-4xl"
        }`}
      >
        <div className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-slate-300 dark:bg-slate-600 md:hidden" />
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-[#1A1F29] sm:px-5">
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
                Free P&amp;L reports, screenshots, and 10-second snapshots for{" "}
                {(brokers.length > 0
                  ? brokers.map((b) => b.broker_name)
                  : BROKER_ORDER
                ).join(", ")}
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
        <div className="border-b border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-[#1A1F29] dark:bg-[#0E1118] sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(brokers.length > 0
                ? brokers.map((b) => b.broker_name)
                : BROKER_ORDER
              ).map((broker) => {
                const theme = BROKER_THEMES[broker];
                const isSelected = selectedBroker === broker;
                const isLocked = !isProActive && broker !== primaryBrokerName;
                return (
                  <button
                    key={broker}
                    type="button"
                    onClick={() => {
                      if (isLocked && onRequirePro) {
                        onClose();
                        onRequirePro("Unlock Multi-Broker Desk");
                        return;
                      }
                      handleSelectBroker(broker);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      isSelected
                        ? `${theme.badgeBg} ${theme.badgeText} ${theme.badgeBorder} shadow-sm`
                        : isLocked
                        ? "border-slate-200 bg-slate-50 text-slate-400 hover:border-amber-400/50 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-500"
                        : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-400 dark:hover:border-[#323A4C] dark:hover:text-slate-200"
                    }`}
                  >
                    <span className={`h-2 w-2 rounded-full ${theme.dotBg}`} />
                    <span>{broker}</span>
                    {broker === primaryBrokerName && (
                      <span className="rounded bg-emerald-600/15 px-1 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-700 dark:bg-[#00D09C]/20 dark:text-[#00D09C]">
                        Primary
                      </span>
                    )}
                    {isLocked && <ProLockBadge compact />}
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
            {!isProActive && <ProLockBadge compact />}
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
            {!isProActive && <ProLockBadge compact />}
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
            {!isProActive && <ProLockBadge compact />}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {!isProActive && onRequirePro && tab !== "SCREENSHOT" && (
            <ProGateBanner
              title="Broker Sync & Auto-Import (Pro)"
              description="Automated statement import (.xlsx/.csv), Screenshot OCR, and 10-Second Snapshot Sync for Groww, Zerodha, Upstox & Angel One require ArthaDesk Pro Pass. Manual + Log Trade remains free."
              ctaLabel="Unlock Broker Sync (PRO)"
              onUnlock={() => {
                onClose();
                onRequirePro("Unlock Broker Sync & Auto-Import");
              }}
            />
          )}

          {errorMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-500/35 dark:bg-red-500/10 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* TAB 1: UPLOAD P&L REPORT */}
          {isProActive && tab === "REPORT" && (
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
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs dark:border-[#1C212C] dark:bg-[#10131A]">
                  <span className="text-slate-700 dark:text-slate-300">
                    {summaryMsg}
                  </span>
                  <div className="flex items-center gap-3">
                    {inspectedSheet && (
                      <button
                        type="button"
                        onClick={() => setShowColumnMapper((v) => !v)}
                        className="font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        {showColumnMapper ? "Hide Column Mapper" : "Column Mapping"}
                      </button>
                    )}
                    <span className="font-num text-slate-500 dark:text-slate-400">
                      <strong className="text-emerald-600 dark:text-[#00D09C]">
                        {newRowCount} new
                      </strong>{" "}
                      · {dupRowCount} duplicate(s) skipped
                    </span>
                  </div>
                </div>
              )}

              {/* Compact CSV/XLSX Column Mapper Preview */}
              {showColumnMapper && inspectedSheet && lastReportFile && (
                <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5 text-xs dark:border-indigo-500/30 dark:bg-indigo-500/[0.06]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">
                        Column Mapping Preview ({inspectedSheet.sheetName})
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Reassign any column if {selectedBroker} changed export headers, then re-parse.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => runFileParse(lastReportFile, mappingOverride)}
                      className="rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                    >
                      Re-Parse with Mapping
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(
                      [
                        { key: "symbolCol", label: "Symbol / Contract" },
                        { key: "dateCol", label: "Trade / Sell Date" },
                        { key: "grossPnlCol", label: "Gross P&L" },
                        { key: "chargesCol", label: "Charges / Taxes" },
                        { key: "qtyCol", label: "Quantity" },
                        { key: "buyAvgCol", label: "Buy Avg" },
                        { key: "sellAvgCol", label: "Sell Avg" },
                        { key: "orderIdCol", label: "Order / Trade ID" },
                      ] as const
                    ).map(({ key, label }) => {
                      const activeIdx =
                        mappingOverride[key] ?? inspectedSheet.mapping[key];
                      return (
                        <div key={key}>
                          <label className="mb-0.5 block text-[10px] font-medium text-slate-600 dark:text-slate-400">
                            {label}
                          </label>
                          <select
                            value={activeIdx}
                            onChange={(e) =>
                              setMappingOverride((prev) => ({
                                ...prev,
                                [key]: Number(e.target.value),
                              }))
                            }
                            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                          >
                            <option value={-1}>(Unmapped)</option>
                            {inspectedSheet.rawHeaders.map((hdr, idx) => (
                              <option key={`${hdr}-${idx}`} value={idx}>
                                {hdr || `Column ${idx + 1}`}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>

                  {inspectedSheet.sampleRows.length > 0 && (
                    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-[#1E2430] dark:bg-[#090B0F]">
                      <table className="w-full text-left text-[10px]">
                        <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-[#1E2430] dark:bg-[#10131A]">
                          <tr>
                            {inspectedSheet.rawHeaders.slice(0, 8).map((h, idx) => (
                              <th key={idx} className="whitespace-nowrap px-2 py-1">
                                {h || `Col ${idx + 1}`}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-[#191E28]">
                          {inspectedSheet.sampleRows.slice(0, 3).map((sr, rIdx) => (
                            <tr key={rIdx}>
                              {sr.slice(0, 8).map((cell, cIdx) => (
                                <td
                                  key={cIdx}
                                  className="max-w-[140px] truncate whitespace-nowrap px-2 py-1 text-slate-700 dark:text-slate-300"
                                >
                                  {cell || "—"}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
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
                        {availableStrategies.map((st) => (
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
                      {availableStrategies.map((st) => (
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

          {/* TAB 2: UNIVERSAL MULTI-IMAGE SCREENSHOT OCR + EDITABLE STAGING TABLE */}
          {tab === "SCREENSHOT" && (
            !isProActive && onRequirePro ? (
              <ProGateBanner
                title="Screenshot OCR Auto-Extract (Pro)"
                description="Free accounts include full CSV/Excel statement import and manual trade logging. Upgrade to Pro Pass to extract trades automatically from dark/light screenshots across Groww, Zerodha, Upstox & Angel One."
                ctaLabel="Unlock OCR Sync (PRO)"
                onUnlock={() => {
                  onClose();
                  onRequirePro("Unlock OCR Screenshot Sync");
                }}
              />
            ) : (
            <div className="space-y-4">
              {/* Top Dropzone + Multi-Thumbnail Strip */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    const dropped = Array.from(e.dataTransfer.files ?? []);
                    if (dropped.length > 0) processScreenshotFiles(dropped);
                  }}
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-4 text-center transition lg:col-span-6 ${
                    dragActive
                      ? "border-emerald-500 bg-emerald-50/70 dark:border-[#00D09C] dark:bg-[#00D09C]/10"
                      : "border-slate-300 bg-slate-50 hover:border-emerald-500 dark:border-[#242B3A] dark:bg-[#10131A] dark:hover:border-[#00D09C]/50"
                  }`}
                >
                  <ImageIcon className="h-7 w-7 text-emerald-600 dark:text-[#00D09C]" />
                  <p className="mt-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                    Drop 1 or Multiple Screenshots (Dark/Light), Browse, or{" "}
                    <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-num text-[10px] dark:border-slate-700 dark:bg-slate-900">
                      Ctrl + V
                    </kbd>
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Universal Spatial OCR for Groww, Zerodha, Upstox &amp; Angel One (P&amp;L, Positions &amp; Orders)
                  </p>
                  <input
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const list = Array.from(e.target.files ?? []);
                      if (list.length > 0) processScreenshotFiles(list);
                      e.target.value = "";
                    }}
                  />
                  <span className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm dark:border-[#252C3B] dark:bg-[#161B24] dark:text-slate-200 dark:shadow-none">
                    <Upload className="h-3.5 w-3.5" />
                    {ocrBusy ? "Scanning..." : "Select Screenshot(s)"}
                  </span>
                </label>

                {/* Preview Strip & Progress */}
                <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1C212C] dark:bg-[#10131A] lg:col-span-6">
                  {uploadedShots.length > 0 && activeShot ? (
                    <div className="space-y-2">
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => setZoomShotUrl(activeShot.previewUrl)}
                          className="group relative shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-black/5 dark:border-[#222835] dark:bg-black/40"
                          title="Click to zoom screenshot"
                        >
                          <img
                            src={activeShot.previewUrl}
                            alt={activeShot.fileName}
                            className="h-24 w-36 object-cover"
                          />
                          <span className="absolute bottom-1 right-1 rounded bg-black/70 p-1 text-white opacity-85 group-hover:opacity-100">
                            <ZoomIn className="h-3 w-3" />
                          </span>
                        </button>

                        <div className="min-w-0 flex-1 space-y-1 text-[11px]">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="truncate font-semibold text-slate-800 dark:text-slate-200">
                              {activeShot.fileName}
                            </span>
                            <button
                              type="button"
                              onClick={handleClearScreenshots}
                              className="text-[10px] font-medium text-red-600 hover:underline dark:text-red-400"
                            >
                              Clear All
                            </button>
                          </div>

                          <div className="flex flex-wrap gap-1">
                            {activeShot.isDarkThemeDetected && (
                              <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-[#1B202C] dark:text-slate-300">
                                Dark Mode Auto-Inverted
                              </span>
                            )}
                            {activeShot.verifiedVsScreenTotal && (
                              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-[#00D09C]/15 dark:text-[#00D09C]">
                                Verified vs Screen Total
                              </span>
                            )}
                          </div>

                          {activeShot.verificationMessage && (
                            <p
                              className={`text-[10px] ${
                                activeShot.verifiedVsScreenTotal
                                  ? "text-emerald-700 dark:text-[#00D09C]"
                                  : "text-amber-700 dark:text-amber-300"
                              }`}
                            >
                              {activeShot.verificationMessage}
                            </p>
                          )}

                          <button
                            type="button"
                            onClick={() => setShowRawOcr((v) => !v)}
                            className="text-[10px] font-medium text-indigo-600 underline-offset-2 hover:underline dark:text-indigo-400"
                          >
                            {showRawOcr
                              ? "Hide Raw OCR Text"
                              : "Inspect Raw OCR Text"}
                          </button>
                        </div>
                      </div>

                      {uploadedShots.length > 1 && (
                        <div className="flex items-center gap-1.5 overflow-x-auto pt-1">
                          {uploadedShots.map((shot, idx) => (
                            <button
                              key={shot.id}
                              type="button"
                              onClick={() => setActiveShotId(shot.id)}
                              className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-medium transition ${
                                shot.id === activeShot.id
                                  ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-[#00D09C] dark:bg-[#00D09C]/15 dark:text-[#00D09C]"
                                  : "border-slate-200 bg-white text-slate-600 dark:border-[#222835] dark:bg-[#0B0E14] dark:text-slate-400"
                              }`}
                            >
                              Image #{idx + 1}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-1 flex-col items-center justify-center py-5 text-center text-xs text-slate-400">
                      <Camera className="mb-1.5 h-6 w-6 opacity-50" />
                      <span>Click-to-zoom screenshot strip appears here</span>
                    </div>
                  )}

                  {(ocrBusy || ocrProgress > 0) && (
                    <div className="mt-2 space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1">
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

              {/* Optional Auto-Detected Broker Switch Hint & Balance Update */}
              {(detectedBrokerHint || detectedBalanceCandidate !== null) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/60 px-3.5 py-2 text-xs dark:border-indigo-500/30 dark:bg-indigo-500/10">
                  {detectedBrokerHint && (
                    <div className="flex items-center gap-2 text-indigo-800 dark:text-indigo-200">
                      <span>
                        Detected <strong>{detectedBrokerHint}</strong> in screenshot.
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSelectBroker(detectedBrokerHint)}
                        className="rounded bg-indigo-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-indigo-500"
                      >
                        Switch to {detectedBrokerHint}
                      </button>
                    </div>
                  )}
                  {detectedBalanceCandidate !== null && (
                    <label className="flex cursor-pointer items-center gap-2 text-indigo-900 dark:text-indigo-200">
                      <input
                        type="checkbox"
                        checked={applyExtractedBalance}
                        onChange={(e) =>
                          setApplyExtractedBalance(e.target.checked)
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600"
                      />
                      <span className="font-num text-[11px]">
                        Update {selectedBroker} balance to{" "}
                        <strong>{formatINR(detectedBalanceCandidate)}</strong>
                      </span>
                    </label>
                  )}
                </div>
              )}

              {/* Collapsible Raw OCR & Reconstructed Rows Inspector */}
              {showRawOcr && activeShot && (
                <div className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1C212C] dark:bg-[#10131A] md:grid-cols-2">
                  <div>
                    <p className="mb-1 text-[10px] font-semibold uppercase text-slate-500">
                      Spatial Reconstructed Rows
                    </p>
                    <pre className="max-h-32 overflow-auto rounded-lg bg-white p-2 font-num text-[10px] text-slate-700 dark:bg-[#090B0F] dark:text-slate-300">
                      {activeShot.reconstructedLines.join("\n") || "(empty)"}
                    </pre>
                  </div>
                  <div>
                    <p className="mb-1 text-[10px] font-semibold uppercase text-slate-500">
                      Raw OCR Text
                    </p>
                    <pre className="max-h-32 overflow-auto rounded-lg bg-white p-2 font-num text-[10px] text-slate-600 dark:bg-[#090B0F] dark:text-slate-400">
                      {activeShot.rawText || "(empty)"}
                    </pre>
                  </div>
                </div>
              )}

              {/* Apply Batch & Add Missing Row Quick Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1C212C] dark:bg-[#10131A]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Apply to All Rows:
                  </span>
                  <input
                    type="date"
                    value={shotBatchDate}
                    onChange={(e) => setShotBatchDate(e.target.value)}
                    title="Override date for all staged rows"
                    className="font-num rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                  />
                  <select
                    value={shotBatchStrategy}
                    onChange={(e) => setShotBatchStrategy(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                  >
                    <option value="">Strategy...</option>
                    {availableStrategies.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <select
                    value={shotBatchMistake}
                    onChange={(e) => setShotBatchMistake(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                  >
                    <option value="">Mistake Tag...</option>
                    {MISTAKE_TAGS.map((mt) => (
                      <option key={mt} value={mt}>
                        {mt}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleApplyStagedBatch}
                    disabled={stagedTrades.length === 0}
                    className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/15 dark:text-[#00D09C]"
                  >
                    Apply All
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleAddMissingStagedRow}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Missing Row
                </button>
              </div>

              {/* Editable Staging Table */}
              {stagedTrades.length > 0 && (
                <div className="space-y-3">
                  <div className="max-h-72 overflow-auto rounded-xl border border-slate-200 dark:border-[#1C212C]">
                    <table className="w-full min-w-[1180px] text-left text-xs">
                      <thead className="sticky top-0 z-10 bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-[#10131A]">
                        <tr>
                          <th className="px-2.5 py-2">Date</th>
                          <th className="px-2.5 py-2">Symbol</th>
                          <th className="px-2.5 py-2">Segment</th>
                          <th className="px-2.5 py-2">Qty</th>
                          <th className="px-2.5 py-2">Buy Avg</th>
                          <th className="px-2.5 py-2">Sell Avg</th>
                          <th className="px-2.5 py-2">Margin (₹)</th>
                          <th className="px-2.5 py-2">Gross P&amp;L</th>
                          <th className="px-2.5 py-2">Charges</th>
                          <th className="px-2.5 py-2 text-right">Net After Tax</th>
                          <th className="px-2.5 py-2">Strategy</th>
                          <th className="px-2.5 py-2">Mistake Tag</th>
                          <th className="px-2 py-2 text-center">Exp</th>
                          <th className="px-2 py-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#171B24]">
                        {stagedTrades.map((row) => {
                          const isDup = stagedDuplicateSet.has(row.localId);
                          return (
                            <tr
                              key={row.localId}
                              className={isDup ? "opacity-50" : ""}
                            >
                              <td className="px-2 py-1.5">
                                <input
                                  type="date"
                                  value={row.entry_date}
                                  onChange={(e) =>
                                    updateStagedTrade(row.localId, {
                                      entry_date: e.target.value,
                                    })
                                  }
                                  className="font-num w-28 rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-900 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                                />
                              </td>
                              <td className="px-2 py-1.5">
                                <input
                                  type="text"
                                  value={row.symbol}
                                  onChange={(e) =>
                                    updateStagedTrade(row.localId, {
                                      symbol: e.target.value,
                                    })
                                  }
                                  className="w-40 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-900 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                                />
                                {row.autoCorrectedNote && (
                                  <div className="text-[9px] text-emerald-600 dark:text-[#00D09C]">
                                    {row.autoCorrectedNote}
                                  </div>
                                )}
                              </td>
                              <td className="px-2 py-1.5">
                                <select
                                  value={row.segment}
                                  onChange={(e) =>
                                    updateStagedTrade(row.localId, {
                                      segment: e.target.value as SegmentType,
                                    })
                                  }
                                  className="w-28 rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-900 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                                >
                                  {SEGMENTS.map((seg) => (
                                    <option key={seg} value={seg}>
                                      {seg}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-2 py-1.5">
                                <input
                                  type="number"
                                  min="1"
                                  value={row.qty}
                                  onChange={(e) =>
                                    updateStagedTrade(row.localId, {
                                      qty: Math.max(1, Number(e.target.value) || 1),
                                    })
                                  }
                                  className="font-num w-16 rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-900 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                                />
                              </td>
                              <td className="px-2 py-1.5">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={row.buyAvg || ""}
                                  placeholder="—"
                                  onChange={(e) =>
                                    updateStagedTrade(row.localId, {
                                      buyAvg: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                  className="font-num w-20 rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-900 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                                />
                              </td>
                              <td className="px-2 py-1.5">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={row.sellAvg || ""}
                                  placeholder="—"
                                  onChange={(e) =>
                                    updateStagedTrade(row.localId, {
                                      sellAvg: Math.max(0, Number(e.target.value) || 0),
                                    })
                                  }
                                  className="font-num w-20 rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-900 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                                />
                              </td>
                              <td className="px-2 py-1.5">
                                <input
                                  type="number"
                                  step="1"
                                  min="0"
                                  value={row.marginUsed || ""}
                                  onChange={(e) =>
                                    updateStagedTrade(row.localId, {
                                      marginUsed: Math.max(
                                        0,
                                        Number(e.target.value) || 0,
                                      ),
                                      isMarginEstimated: false,
                                    })
                                  }
                                  title={
                                    row.isMarginEstimated
                                      ? "Estimated from LTP/P&L — editable"
                                      : "Buy Avg × Qty"
                                  }
                                  className="font-num w-24 rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-900 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                                />
                              </td>
                              <td className="px-2 py-1.5">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={row.grossPnl}
                                  onChange={(e) =>
                                    updateStagedTrade(row.localId, {
                                      grossPnl: Number(e.target.value) || 0,
                                    })
                                  }
                                  className={`font-num w-24 rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] font-semibold dark:border-[#222835] dark:bg-[#090B0F] ${
                                    row.grossPnl >= 0
                                      ? "text-emerald-600 dark:text-[#00D09C]"
                                      : "text-red-600 dark:text-red-400"
                                  }`}
                                />
                              </td>
                              <td className="px-2 py-1.5">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={row.totalCharges}
                                  onChange={(e) =>
                                    updateStagedTrade(row.localId, {
                                      totalCharges: Math.max(
                                        0,
                                        Number(e.target.value) || 0,
                                      ),
                                      chargesEstimated: false,
                                    })
                                  }
                                  title={
                                    row.chargesEstimated
                                      ? "Auto-estimated Brokerage + Govt Taxes"
                                      : "Extracted Charges"
                                  }
                                  className="font-num w-20 rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-amber-700 dark:border-[#222835] dark:bg-[#090B0F] dark:text-amber-300"
                                />
                              </td>
                              <td
                                className={`font-num whitespace-nowrap px-2.5 py-1.5 text-right font-bold ${
                                  row.netAfterTax >= 0
                                    ? "text-emerald-600 dark:text-[#00D09C]"
                                    : "text-red-600 dark:text-red-400"
                                }`}
                              >
                                {formatINR(row.netAfterTax, { showSign: true })}
                              </td>
                              <td className="px-2 py-1.5">
                                <input
                                  type="text"
                                  list="ocr-strategy-presets"
                                  value={row.strategy}
                                  placeholder="Strategy..."
                                  onChange={(e) =>
                                    updateStagedTrade(row.localId, {
                                      strategy: e.target.value,
                                    })
                                  }
                                  className="w-28 rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-900 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                                />
                              </td>
                              <td className="px-2 py-1.5">
                                <select
                                  value={row.mistakeTag}
                                  onChange={(e) =>
                                    updateStagedTrade(row.localId, {
                                      mistakeTag: e.target.value,
                                    })
                                  }
                                  className="w-28 rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-900 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
                                >
                                  <option value="">Untagged</option>
                                  {MISTAKE_TAGS.map((mt) => (
                                    <option key={mt} value={mt}>
                                      {mt}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td className="px-2 py-1.5 text-center">
                                <input
                                  type="checkbox"
                                  checked={row.isExpiryDay}
                                  onChange={(e) =>
                                    updateStagedTrade(row.localId, {
                                      isExpiryDay: e.target.checked,
                                    })
                                  }
                                  className="h-3.5 w-3.5 rounded border-slate-300 text-amber-500"
                                />
                              </td>
                              <td className="whitespace-nowrap px-2 py-1.5 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  {isDup && (
                                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                                      Dup
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDeleteStagedRow(row.localId)
                                    }
                                    title="Remove row"
                                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/15 dark:hover:text-red-400"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    <datalist id="ocr-strategy-presets">
                      {availableStrategies.map((st) => (
                        <option key={st} value={st} />
                      ))}
                    </datalist>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-num text-xs text-slate-500">
                      {stagedTrades.length - stagedDuplicateSet.size} ready ·{" "}
                      {stagedDuplicateSet.size} duplicate(s) skipped · Total Net:{" "}
                      <strong className="text-slate-900 dark:text-white">
                        {formatINR(
                          stagedTrades
                            .filter((t) => !stagedDuplicateSet.has(t.localId))
                            .reduce((s, t) => s + t.netAfterTax, 0),
                          { showSign: true },
                        )}
                      </strong>
                    </span>

                    <button
                      type="button"
                      disabled={
                        busy ||
                        stagedTrades.length - stagedDuplicateSet.size === 0
                      }
                      onClick={handleSaveAllStagedTrades}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50 dark:bg-[#00D09C] dark:text-[#06120E] dark:hover:bg-[#19DFAD]"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {busy
                        ? "Saving..."
                        : `Save All ${
                            stagedTrades.length - stagedDuplicateSet.size
                          } Trade(s) to ${
                            workspaceMode === "REAL"
                              ? "My Real Desk"
                              : "Demo Preview"
                          }`}
                    </button>
                  </div>
                </div>
              )}

              {/* Click-to-Zoom Lightbox for Uploaded Screenshot */}
              {zoomShotUrl && (
                <div
                  className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4"
                  onClick={() => setZoomShotUrl(null)}
                >
                  <img
                    src={zoomShotUrl}
                    alt="Zoomed trading screenshot"
                    className="max-h-[90vh] max-w-[95vw] rounded-xl object-contain shadow-2xl"
                  />
                </div>
              )}
            </div>
            )
          )}

          {/* TAB 3: QUICK DAILY SNAPSHOT (10-SECOND SYNC) */}
          {isProActive && tab === "SNAPSHOT" && (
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
                    {availableStrategies.map((st) => (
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
