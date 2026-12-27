import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownUp,
  Calculator,
  CalendarOff,
  CheckCircle2,
  Image as ImageIcon,
  Mic,
  MicOff,
  Plus,
  Share2,
  Trash2,
  TrendingUp,
  Upload,
  X,
} from "lucide-react";
import {
  MISTAKE_TAGS,
  SEGMENTS,
  STRATEGY_PRESETS,
  type BrokerAccount,
  type BrokerFeeProfile,
  type BrokerName,
  type DailyCellSummary,
  type EnrichedLedgerEntry,
  type EntryType,
} from "../types/trading";
import type { NewEntryInput } from "../hooks/useTradeLedger";
import { formatDateIN, formatINR, formatPct } from "../utils/formatters";
import { estimateGrowwCharges } from "../utils/growwCharges";
import { compressChartImage } from "../utils/imageCompression";
import { inferExpiryDay } from "../utils/ledgerAnalytics";
import {
  PRELOADED_NSE_HOLIDAYS,
  lookupPreloadedHoliday,
} from "../utils/nseHolidays";
import { parseVoiceTradeTranscript } from "../utils/voiceTradeParser";
import { BrokerBadge } from "./BrokerBadge";
import { ProLockBadge } from "./ProLockBadge";

export type DrawerTab = "TRADE" | "CAPITAL" | "HOLIDAY";

interface DayDetailDrawerProps {
  isOpen: boolean;
  date: string;
  initialTab: DrawerTab;
  editingEntry: EnrichedLedgerEntry | null;
  brokers: BrokerAccount[];
  primaryBrokerId: string;
  defaultBrokerId?: string;
  daySummary?: DailyCellSummary;
  vaultStrategies?: string[];
  feeProfiles?: Record<BrokerName, BrokerFeeProfile>;
  isProActive?: boolean;
  onRequirePro?: (
    triggerFeature?: string,
    triggerDescription?: string,
  ) => void;
  onClose: () => void;
  onDateChange: (nextDate: string) => void;
  onSaveEntry: (input: NewEntryInput, editId?: string) => Promise<void>;
  onDeleteEntry: (id: string) => Promise<void>;
  onToggleHoliday: (date: string, name: string) => Promise<void>;
  onShareDay?: (isoDate: string) => void;
}

const CUSTOM_OPTION = "__CUSTOM__";

export function DayDetailDrawer({
  isOpen,
  date,
  initialTab,
  editingEntry,
  brokers,
  primaryBrokerId,
  defaultBrokerId,
  daySummary,
  vaultStrategies = [],
  feeProfiles,
  isProActive = true,
  onRequirePro,
  onClose,
  onDateChange,
  onSaveEntry,
  onDeleteEntry,
  onToggleHoliday,
  onShareDay,
}: DayDetailDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>(initialTab);
  const [brokerId, setBrokerId] = useState<string>(primaryBrokerId);
  const [segment, setSegment] = useState<string>(SEGMENTS[0]);
  const [grossPnl, setGrossPnl] = useState<string>("");
  const [marginUsed, setMarginUsed] = useState<string>("");
  const [strategySelect, setStrategySelect] = useState<string>(
    STRATEGY_PRESETS[0],
  );
  const [customStrategy, setCustomStrategy] = useState<string>("");
  const [mistakeTag, setMistakeTag] = useState<string>("Followed Plan");
  const [isExpiryDay, setIsExpiryDay] = useState<boolean>(false);
  const [expiryTouched, setExpiryTouched] = useState<boolean>(false);
  const [chartImage, setChartImage] = useState<string | null>(null);
  const [chartBusy, setChartBusy] = useState<boolean>(false);

  // Voice-to-Log (Web Speech API) state
  const [isListening, setIsListening] = useState<boolean>(false);
  const [voiceTranscript, setVoiceTranscript] = useState<string>("");
  const [voiceHint, setVoiceHint] = useState<string>("");
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const speechSupported = useMemo(() => {
    if (typeof window === "undefined") return false;
    const win = window as unknown as {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
    };
    return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
  }, []);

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

  const [charges, setCharges] = useState<string>("0");
  const [autoIndianTaxes, setAutoIndianTaxes] = useState<boolean>(true);
  const [turnoverOverride, setTurnoverOverride] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [tagsInput, setTagsInput] = useState<string>("");

  const [capitalType, setCapitalType] = useState<"DEPOSIT" | "WITHDRAWAL">(
    "DEPOSIT",
  );
  const [capitalAmount, setCapitalAmount] = useState<string>("");
  const [capitalNotes, setCapitalNotes] = useState<string>("");

  const [holidayName, setHolidayName] = useState<string>("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;

    if (editingEntry) {
      onDateChange(editingEntry.entry_date);
      setBrokerId(editingEntry.broker_id);
      if (editingEntry.entry_type === "TRADE") {
        setTab("TRADE");
        setSegment(editingEntry.segment || SEGMENTS[0]);
        setGrossPnl(String(editingEntry.gross_amount));
        setMarginUsed(
          editingEntry.margin_used > 0 ? String(editingEntry.margin_used) : "",
        );
        const existingStrat = editingEntry.strategy ?? "";
        if (
          existingStrat &&
          availableStrategies.includes(existingStrat)
        ) {
          setStrategySelect(existingStrat);
          setCustomStrategy("");
        } else if (existingStrat) {
          setStrategySelect(CUSTOM_OPTION);
          setCustomStrategy(existingStrat);
        } else {
          setStrategySelect("");
          setCustomStrategy("");
        }
        setCharges(String(editingEntry.charges));
        setAutoIndianTaxes(false);
        setMistakeTag(editingEntry.mistake_tag ?? "");
        setIsExpiryDay(Boolean(editingEntry.is_expiry_day));
        setExpiryTouched(true);
        setChartImage(editingEntry.chart_image ?? null);
        setNotes(editingEntry.notes ?? "");
        setTagsInput((editingEntry.tags ?? []).join(", "));
      } else if (
        editingEntry.entry_type === "DEPOSIT" ||
        editingEntry.entry_type === "WITHDRAWAL"
      ) {
        setTab("CAPITAL");
        setCapitalType(editingEntry.entry_type);
        setCapitalAmount(String(Math.abs(editingEntry.gross_amount)));
        setCapitalNotes(editingEntry.notes ?? "");
      } else {
        setTab("HOLIDAY");
        setHolidayName(editingEntry.notes ?? "");
      }
      return;
    }

    setTab(initialTab);
    setBrokerId(defaultBrokerId || primaryBrokerId);
    setSegment(SEGMENTS[0]);
    setGrossPnl("");
    setMarginUsed("");
    setStrategySelect(STRATEGY_PRESETS[0]);
    setCustomStrategy("");
    setMistakeTag("Followed Plan");
    setIsExpiryDay(inferExpiryDay({ date, segment: SEGMENTS[0] }));
    setExpiryTouched(false);
    setChartImage(null);
    setVoiceTranscript("");
    setVoiceHint("");
    setCharges("0");
    setAutoIndianTaxes(true);
    setTurnoverOverride("");
    setNotes("");
    setTagsInput("");
    setCapitalType("DEPOSIT");
    setCapitalAmount("");
    setCapitalNotes("");
    setHolidayName(
      daySummary?.holidayName ?? lookupPreloadedHoliday(date) ?? "",
    );
  }, [
    isOpen,
    editingEntry,
    initialTab,
    primaryBrokerId,
    defaultBrokerId,
    date,
    daySummary?.holidayName,
  ]);

  const selectedBrokerName = useMemo(() => {
    const match = brokers.find((b) => b.id === brokerId);
    return match?.broker_name ?? "Groww";
  }, [brokers, brokerId]);

  const taxEstimate = useMemo(() => {
    const gross = Number(grossPnl) || 0;
    const margin = Number(marginUsed) || undefined;
    const turnover = Number(turnoverOverride) || undefined;
    return estimateGrowwCharges({
      segment,
      grossPnl: gross,
      marginUsed: margin,
      turnoverOverride: turnover,
      feeProfile: feeProfiles?.[selectedBrokerName],
    });
  }, [segment, grossPnl, marginUsed, turnoverOverride, feeProfiles, selectedBrokerName]);

  const effectiveCharges =
    tab === "TRADE" && autoIndianTaxes
      ? taxEstimate.total
      : Math.abs(Number(charges) || 0);

  const grossNum = Number(grossPnl) || 0;
  const previewNetAfterTax = Number((grossNum - effectiveCharges).toFixed(2));
  const marginNum = Math.max(0, Number(marginUsed) || 0);
  const liveTradeRoiPct =
    marginNum > 0 ? (previewNetAfterTax / marginNum) * 100 : null;

  // Stop voice recognition if drawer closes or tab switches
  useEffect(() => {
    if (!isOpen || tab !== "TRADE") {
      recognitionRef.current?.stop();
      setIsListening(false);
    }
  }, [isOpen, tab]);

  // Ctrl+V clipboard paste support for Trade Setup Chart Screenshot
  useEffect(() => {
    if (!isOpen || tab !== "TRADE") return;
    const handlePaste = async (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            setChartBusy(true);
            try {
              const compressed = await compressChartImage(file, 1000, 0.7);
              setChartImage(compressed);
            } finally {
              setChartBusy(false);
            }
            break;
          }
        }
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [isOpen, tab]);

  // Auto-detect expiry day when date or segment changes unless manually overridden
  useEffect(() => {
    if (!isOpen || editingEntry || expiryTouched) return;
    setIsExpiryDay(
      inferExpiryDay({
        date,
        segment,
        text: notes,
        strategy: strategySelect,
      }),
    );
  }, [isOpen, editingEntry, expiryTouched, date, segment, notes, strategySelect]);

  const resolvedStrategy =
    strategySelect === CUSTOM_OPTION
      ? customStrategy.trim()
      : strategySelect.trim();

  const existingHolidayEntry = useMemo(
    () =>
      daySummary?.entries.find((e) => e.entry_type === "HOLIDAY") ?? null,
    [daySummary],
  );

  if (!isOpen) return null;

  const handleSaveTrade = async (keepOpen: boolean) => {
    const parsedGross = Number(grossPnl);
    if (!Number.isFinite(parsedGross) || grossPnl.trim() === "") return;

    setSaving(true);
    try {
      const tags = tagsInput
        .split(",")
        .map((t) => t.trim().replace(/^#/, ""))
        .filter(Boolean);

      await onSaveEntry(
        {
          broker_id: brokerId,
          entry_date: date,
          entry_type: "TRADE",
          segment,
          gross_amount: parsedGross,
          charges: effectiveCharges,
          margin_used: marginNum,
          strategy: resolvedStrategy || null,
          mistake_tag: mistakeTag.trim() || null,
          is_expiry_day: isExpiryDay,
          chart_image: chartImage,
          tax_breakdown: autoIndianTaxes
            ? taxEstimate
            : {
                brokerage: 0,
                stt: 0,
                exchangeTxn: 0,
                sebi: 0,
                stampDuty: 0,
                gst: 0,
                govtTaxesTotal: effectiveCharges,
                total: effectiveCharges,
              },
          notes: notes.trim() || `${segment} trade`,
          tags,
        },
        editingEntry?.id,
      );

      if (keepOpen && !editingEntry) {
        setGrossPnl("");
        setTurnoverOverride("");
        setChartImage(null);
        setNotes("");
        setTagsInput("");
      } else {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleToggleVoice = () => {
    if (!speechSupported) return;
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    type SpeechRecCtor = new () => {
      lang: string;
      interimResults: boolean;
      continuous: boolean;
      onresult: ((e: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
      onerror: ((e: { error?: string }) => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecCtor;
      webkitSpeechRecognition?: SpeechRecCtor;
    };
    const Rec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Rec) return;

    const rec = new Rec();
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.continuous = false;

    rec.onresult = (event) => {
      let fullText = "";
      let isFinal = false;
      for (let i = 0; i < event.results.length; i++) {
        fullText += event.results[i][0].transcript + " ";
        if (event.results[i].isFinal) isFinal = true;
      }
      const trimmed = fullText.trim();
      setVoiceTranscript(trimmed);

      if (isFinal && trimmed) {
        const parsed = parseVoiceTradeTranscript(trimmed);
        if (parsed.brokerName) {
          const matchBroker = brokers.find(
            (b) => b.broker_name === parsed.brokerName,
          );
          if (matchBroker) setBrokerId(matchBroker.id);
        }
        setSegment(parsed.segment);
        if (parsed.grossPnl !== null) setGrossPnl(String(parsed.grossPnl));
        if (parsed.marginUsed !== null) {
          setMarginUsed(String(parsed.marginUsed));
        }
        if (parsed.turnover !== null) {
          setTurnoverOverride(String(parsed.turnover));
        }
        if (parsed.strategy) {
          setStrategySelect(parsed.strategy);
          setCustomStrategy("");
        }
        setNotes(parsed.notes);
        setVoiceHint(
          `Parsed: ${parsed.symbol} · ${parsed.lots} Lot (${parsed.qty} Qty)${
            parsed.grossPnl !== null
              ? ` · Gross ${formatINR(parsed.grossPnl, { showSign: true })}`
              : ""
          }`,
        );
      }
    };

    rec.onerror = (err) => {
      setVoiceHint(`Voice error: ${err.error || "microphone unavailable"}`);
      setIsListening(false);
    };

    rec.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = rec;
    setVoiceTranscript("");
    setVoiceHint("");
    setIsListening(true);
    rec.start();
  };

  const handleChartFileChange = async (file: File | undefined) => {
    if (!file || !file.type.startsWith("image/")) return;
    setChartBusy(true);
    try {
      const compressed = await compressChartImage(file, 1000, 0.7);
      setChartImage(compressed);
    } finally {
      setChartBusy(false);
    }
  };

  const handleSaveCapital = async () => {
    const amt = Math.abs(Number(capitalAmount));
    if (!Number.isFinite(amt) || amt <= 0) return;

    setSaving(true);
    try {
      await onSaveEntry(
        {
          broker_id: brokerId,
          entry_date: date,
          entry_type: capitalType as EntryType,
          segment: null,
          gross_amount: amt,
          charges: 0,
          margin_used: 0,
          strategy: null,
          notes:
            capitalNotes.trim() ||
            (capitalType === "DEPOSIT"
              ? "Capital deposit"
              : "Capital withdrawal"),
          tags: [capitalType === "DEPOSIT" ? "capital" : "payout"],
        },
        editingEntry?.id,
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleHolidaySubmit = async () => {
    setSaving(true);
    try {
      await onToggleHoliday(date, holidayName);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm dark:bg-black/75 md:items-stretch md:justify-end">
      <div className="sheet-safe-pb flex h-[90dvh] w-full flex-col overflow-hidden overscroll-contain rounded-t-2xl border-t border-slate-200 bg-white shadow-2xl dark:border-[#1C212C] dark:bg-[#0B0E14] md:h-full md:max-w-xl md:rounded-none md:border-l md:border-t-0 md:pb-0">
        <div className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-slate-300 dark:bg-slate-600 md:hidden" />
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-[#1A1F29] sm:px-5 sm:py-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              {editingEntry
                ? "Edit Ledger Entry"
                : `Day Log · ${formatDateIN(date)}`}
            </h2>
            <p className="text-[11px] text-slate-500">
              Groww pre-selected as primary account
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-500 transition hover:text-slate-900 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-400 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1C212C] dark:bg-[#10131A]">
            <div className="flex items-center gap-2">
              <label className="text-xs text-slate-500 dark:text-slate-400">
                Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => onDateChange(e.target.value)}
                className="font-num rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#232936] dark:bg-[#090B0F] dark:text-white dark:focus:border-[#00D09C]/60"
              />
            </div>

            {daySummary && daySummary.tradeCount > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div>
                  <span className="text-slate-500">Day Net: </span>
                  <span
                    className={`font-num font-semibold ${
                      daySummary.netPnl >= 0
                        ? "text-emerald-600 dark:text-[#00D09C]"
                        : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {formatINR(daySummary.netPnl, { showSign: true })}
                  </span>
                </div>
                {onShareDay && (
                  <button
                    type="button"
                    onClick={() => onShareDay(date)}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#00D09C] dark:hover:bg-[#00D09C]/20"
                  >
                    <Share2 className="h-3 w-3" />
                    <span>Share This Day&apos;s P&amp;L</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {!editingEntry && (
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-[#1C212C] dark:bg-[#10131A]">
              <button
                type="button"
                onClick={() => setTab("TRADE")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                  tab === "TRADE"
                    ? "bg-emerald-600 text-white dark:bg-[#00D09C] dark:text-[#06120E]"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                <TrendingUp className="h-3.5 w-3.5" />
                Trade
              </button>
              <button
                type="button"
                onClick={() => setTab("CAPITAL")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                  tab === "CAPITAL"
                    ? "bg-indigo-600 text-white dark:bg-indigo-500"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                <ArrowDownUp className="h-3.5 w-3.5" />
                Deposit / Out
              </button>
              <button
                type="button"
                onClick={() => setTab("HOLIDAY")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                  tab === "HOLIDAY"
                    ? "bg-amber-500 text-slate-950"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                <CalendarOff className="h-3.5 w-3.5" />
                Holiday
              </button>
            </div>
          )}

          {tab === "TRADE" && (
            <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-[#1C212C] dark:bg-[#10131A]">
              {/* Voice-to-Log Bar (Free Browser Web Speech API en-IN) */}
              <div className="rounded-xl border border-emerald-200/80 bg-white p-3 dark:border-[#00D09C]/25 dark:bg-[#0B0E14]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        Voice-to-Log Trade (en-IN)
                      </p>
                      {!isProActive && <ProLockBadge compact />}
                    </div>
                    <p className="text-[10px] text-slate-500">
                      Try: &quot;NIFTY 26000 Call 1 lot buy 81.10 sell 85.70 ORB strategy Groww&quot;
                    </p>
                  </div>

                  {!isProActive && onRequirePro ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onRequirePro("Unlock Voice-to-Log Trade");
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-700 transition hover:bg-amber-500/20 dark:text-amber-300"
                    >
                      <Mic className="h-3.5 w-3.5" />
                      <span>Unlock Voice (PRO)</span>
                    </button>
                  ) : (
                  <button
                    type="button"
                    disabled={!speechSupported}
                    onClick={handleToggleVoice}
                    title={
                      speechSupported
                        ? isListening
                          ? "Click to stop listening"
                          : "Speak trade details to auto-fill"
                        : "SpeechRecognition not supported in this browser (use Chrome or Edge)"
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      !speechSupported
                        ? "cursor-not-allowed border border-slate-200 bg-slate-100 text-slate-400 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-500"
                        : isListening
                        ? "animate-pulse border border-red-400 bg-red-600 text-white shadow-[0_0_16px_rgba(239,68,68,0.45)]"
                        : "border border-emerald-300 bg-emerald-50 text-emerald-700 shadow-[0_0_14px_rgba(16,185,129,0.2)] hover:bg-emerald-100 dark:border-[#00D09C]/45 dark:bg-[#00D09C]/15 dark:text-[#00D09C] dark:hover:bg-[#00D09C]/20"
                    }`}
                  >
                    {isListening ? (
                      <>
                        <MicOff className="h-3.5 w-3.5" />
                        <span>Listening...</span>
                      </>
                    ) : (
                      <>
                        <Mic className="h-3.5 w-3.5" />
                        <span>Speak Trade</span>
                      </>
                    )}
                  </button>
                  )}
                </div>

                {(voiceTranscript || voiceHint) && (
                  <div className="mt-2 space-y-1 border-t border-slate-100 pt-2 text-[11px] dark:border-[#181D27]">
                    {voiceTranscript && (
                      <p className="italic text-slate-700 dark:text-slate-300">
                        &ldquo;{voiceTranscript}&rdquo;
                      </p>
                    )}
                    {voiceHint && (
                      <p className="font-num font-medium text-emerald-700 dark:text-[#00D09C]">
                        {voiceHint}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Broker
                </label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {brokers.map((b) => {
                    const isPrimary = b.is_primary || b.id === primaryBrokerId;
                    const isLocked = !isProActive && !isPrimary && !editingEntry;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          if (isLocked && onRequirePro) {
                            onClose();
                            onRequirePro("Unlock Multi-Broker Desk");
                            return;
                          }
                          setBrokerId(b.id);
                        }}
                        className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
                          brokerId === b.id
                            ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-[#00D09C]/60 dark:bg-[#00D09C]/15 dark:text-[#00D09C]"
                            : isLocked
                            ? "border-slate-200 bg-slate-50 text-slate-400 hover:border-amber-400/50 dark:border-[#202634] dark:bg-[#0B0E14] dark:text-slate-500"
                            : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-[#202634] dark:bg-[#0B0E14] dark:text-slate-400 dark:hover:border-[#2E3648]"
                        }`}
                      >
                        <span>
                          {b.broker_name}
                          {b.is_primary ? " (Primary)" : ""}
                        </span>
                        {isLocked && <ProLockBadge compact />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Segment, Gross P&L, Margin Used */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Segment
                  </label>
                  <select
                    value={segment}
                    onChange={(e) => setSegment(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:focus:border-[#00D09C]/60"
                  >
                    {SEGMENTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Gross P&amp;L (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={grossPnl}
                    onChange={(e) => setGrossPnl(e.target.value)}
                    placeholder="e.g. 6500 or -2400"
                    className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600 dark:focus:border-[#00D09C]/60"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Margin Used (₹)
                    </label>
                    {liveTradeRoiPct !== null && (
                      <span
                        className={`font-num text-[10px] font-semibold ${
                          liveTradeRoiPct >= 0
                            ? "text-emerald-600 dark:text-[#00D09C]"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {formatPct(liveTradeRoiPct)}
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={marginUsed}
                    onChange={(e) => setMarginUsed(e.target.value)}
                    placeholder="e.g. 10000"
                    className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600 dark:focus:border-[#00D09C]/60"
                  />
                </div>
              </div>

              {/* Strategy Selector + Custom Strategy */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Trade Strategy
                  </label>
                  <select
                    value={strategySelect}
                    onChange={(e) => setStrategySelect(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:focus:border-[#00D09C]/60"
                  >
                    <option value="">No Strategy</option>
                    {availableStrategies.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                    <option value={CUSTOM_OPTION}>+ Custom Strategy...</option>
                  </select>
                </div>

                {strategySelect === CUSTOM_OPTION ? (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Custom Strategy Name
                    </label>
                    <input
                      type="text"
                      value={customStrategy}
                      onChange={(e) => setCustomStrategy(e.target.value)}
                      placeholder="e.g. Opening 5-min Pin Bar"
                      className="w-full rounded-lg border border-emerald-400 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none dark:border-[#00D09C]/50 dark:bg-[#090B0F] dark:text-white"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Tags
                    </label>
                    <input
                      type="text"
                      value={tagsInput}
                      onChange={(e) => setTagsInput(e.target.value)}
                      placeholder="expiry, a-setup"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600 dark:focus:border-[#00D09C]/60"
                    />
                  </div>
                )}
              </div>

              {/* Mistake / Execution Tag + Expiry Day Toggle */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Mistake / Execution Tag
                  </label>
                  <select
                    value={mistakeTag}
                    onChange={(e) => setMistakeTag(e.target.value)}
                    className={`w-full rounded-lg border px-3 py-2 text-xs font-medium focus:outline-none dark:bg-[#090B0F] ${
                      mistakeTag === "Followed Plan"
                        ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-[#00D09C]/45 dark:text-[#00D09C]"
                        : mistakeTag
                        ? "border-red-300 bg-red-50 text-red-700 dark:border-red-500/45 dark:text-red-300"
                        : "border-slate-300 bg-white text-slate-900 dark:border-[#222835] dark:text-white"
                    }`}
                  >
                    <option value="">Untagged</option>
                    {MISTAKE_TAGS.map((tag) => (
                      <option key={tag} value={tag}>
                        {tag}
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
                      checked={isExpiryDay}
                      onChange={(e) => {
                        setExpiryTouched(true);
                        setIsExpiryDay(e.target.checked);
                      }}
                      className="h-4 w-4 rounded border-slate-300 text-amber-500 focus:ring-amber-500 dark:border-slate-600 dark:bg-[#0B0E14]"
                    />
                  </label>
                </div>
              </div>

              {/* Indian Taxes & Brokerage Helper Receipt */}
              <div className="space-y-2.5 rounded-lg border border-slate-200 bg-white p-3 dark:border-[#1C212C] dark:bg-[#0B0E14]">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={autoIndianTaxes}
                      onChange={(e) => setAutoIndianTaxes(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 dark:border-slate-600 dark:bg-[#090B0F] dark:text-[#00D09C]"
                    />
                    <Calculator className="h-3.5 w-3.5 text-emerald-600 dark:text-[#00D09C]" />
                    <span>Auto-Calculate Indian Taxes &amp; Brokerage</span>
                  </label>
                  <span className="font-num text-xs font-semibold text-amber-700 dark:text-amber-300">
                    -{formatINR(effectiveCharges)}
                  </span>
                </div>

                {autoIndianTaxes ? (
                  <div className="space-y-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500 dark:border-[#191E28] dark:text-slate-400">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>Turnover override (₹):</span>
                      <input
                        type="number"
                        value={turnoverOverride}
                        onChange={(e) => setTurnoverOverride(e.target.value)}
                        placeholder={`Auto (~${formatINR(taxEstimate.assumedTurnover, { compact: true })})`}
                        className="font-num w-36 rounded border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-slate-200 dark:focus:border-[#00D09C]/60"
                      />
                    </div>
                    <div className="font-num grid grid-cols-3 gap-1.5 text-[10px] text-slate-500 sm:grid-cols-6">
                      <div>Brok: ₹{taxEstimate.brokerage}</div>
                      <div>STT: ₹{taxEstimate.stt}</div>
                      <div>Txn: ₹{taxEstimate.exchangeTxn}</div>
                      <div>SEBI: ₹{taxEstimate.sebi}</div>
                      <div>Stamp: ₹{taxEstimate.stampDuty}</div>
                      <div>GST: ₹{taxEstimate.gst}</div>
                    </div>
                    <div className="font-num flex flex-wrap items-center gap-1.5 rounded-md bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600 dark:bg-[#10131A] dark:text-slate-300">
                      <span>{formatINR(grossNum, { showSign: true })}</span>
                      <span>−</span>
                      <span>Brok ₹{taxEstimate.brokerage}</span>
                      <span>−</span>
                      <span>Govt Taxes ₹{taxEstimate.govtTaxesTotal}</span>
                      <span>=</span>
                      <strong
                        className={
                          previewNetAfterTax >= 0
                            ? "text-emerald-600 dark:text-[#00D09C]"
                            : "text-red-600 dark:text-red-400"
                        }
                      >
                        {formatINR(previewNetAfterTax, { showSign: true })}
                      </strong>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-500 dark:text-slate-400">
                      Exact Brokerage &amp; Govt Taxes (₹)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={charges}
                      onChange={(e) => setCharges(e.target.value)}
                      className="font-num w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:focus:border-[#00D09C]/60"
                    />
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 border-t border-slate-100 pt-2.5 text-xs dark:border-[#191E28]">
                  <div>
                    <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                      Gross P&amp;L
                    </span>
                    <span className="font-num tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatINR(grossNum, { showSign: true })}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                      Charges Drag
                    </span>
                    <span className="font-num tabular-nums font-semibold text-amber-700 dark:text-amber-300">
                      -{formatINR(effectiveCharges)}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                      Net P&amp;L
                    </span>
                    <span
                      className={`font-num tabular-nums text-sm font-bold ${
                        previewNetAfterTax >= 0
                          ? "text-emerald-600 dark:text-[#00D09C]"
                          : "text-red-600 dark:text-red-400"
                      }`}
                    >
                      {formatINR(previewNetAfterTax, { showSign: true })}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Notes / Setup
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="NIFTY 26000 CE breakout"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600 dark:focus:border-[#00D09C]/60"
                />
              </div>

              {/* Trade Setup Chart Screenshot Vault */}
              <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-[#1C212C] dark:bg-[#0B0E14]">
                <div className="mb-2 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200">
                    <ImageIcon className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
                    <span>Trade Chart Screenshot (Optional · Paste Ctrl+V)</span>
                  </span>
                  {chartImage && (
                    <button
                      type="button"
                      onClick={() => setChartImage(null)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-red-600 hover:underline dark:text-red-400"
                    >
                      <X className="h-3 w-3" /> Remove
                    </button>
                  )}
                </div>

                {chartImage ? (
                  <img
                    src={chartImage}
                    alt="Trade chart setup attachment"
                    className="max-h-40 w-full rounded-lg border border-slate-200 bg-black/5 object-contain dark:border-[#222835] dark:bg-black/40"
                  />
                ) : (
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-xs text-slate-600 transition hover:border-indigo-400 dark:border-[#242B3A] dark:bg-[#10131A] dark:text-slate-400">
                    <Upload className="h-3.5 w-3.5" />
                    <span>
                      {chartBusy
                        ? "Compressing chart..."
                        : "Upload TradingView / Broker chart or press Ctrl+V"}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => handleChartFileChange(e.target.files?.[0])}
                    />
                  </label>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                {!editingEntry && (
                  <button
                    type="button"
                    disabled={saving || grossPnl.trim() === ""}
                    onClick={() => handleSaveTrade(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#00D09C] dark:hover:bg-[#00D09C]/20"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Save &amp; Add Another
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving || grossPnl.trim() === ""}
                  onClick={() => handleSaveTrade(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50 dark:bg-[#00D09C] dark:text-[#06120E] dark:hover:bg-[#19DFAD]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {editingEntry ? "Update Trade" : "Save Trade"}
                </button>
              </div>
            </div>
          )}

          {tab === "CAPITAL" && (
            <div className="space-y-4 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 dark:border-indigo-500/25 dark:bg-[#10131A]">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Broker
                </label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {brokers.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBrokerId(b.id)}
                      className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
                        brokerId === b.id
                          ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-[#202634] dark:bg-[#0B0E14] dark:text-slate-400 dark:hover:border-[#2E3648]"
                      }`}
                    >
                      {b.broker_name}
                      {b.is_primary ? " (Primary)" : ""}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setCapitalType("DEPOSIT")}
                  className={`rounded-lg border py-2 text-xs font-semibold transition ${
                    capitalType === "DEPOSIT"
                      ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200"
                      : "border-slate-200 bg-white text-slate-600 dark:border-[#202634] dark:bg-[#0B0E14] dark:text-slate-400"
                  }`}
                >
                  + Deposit (In)
                </button>
                <button
                  type="button"
                  onClick={() => setCapitalType("WITHDRAWAL")}
                  className={`rounded-lg border py-2 text-xs font-semibold transition ${
                    capitalType === "WITHDRAWAL"
                      ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200"
                      : "border-slate-200 bg-white text-slate-600 dark:border-[#202634] dark:bg-[#0B0E14] dark:text-slate-400"
                  }`}
                >
                  - Withdrawal (Out)
                </button>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Amount (₹)
                </label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  value={capitalAmount}
                  onChange={(e) => setCapitalAmount(e.target.value)}
                  placeholder="50000"
                  className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Notes
                </label>
                <input
                  type="text"
                  value={capitalNotes}
                  onChange={(e) => setCapitalNotes(e.target.value)}
                  placeholder="UPI margin top-up / Profit payout"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={saving || Number(capitalAmount) <= 0}
                  onClick={handleSaveCapital}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {editingEntry ? "Update" : `Save ${capitalType}`}
                </button>
              </div>
            </div>
          )}

          {tab === "HOLIDAY" && (
            <div className="space-y-4 rounded-xl border border-amber-200 bg-amber-50/40 p-4 dark:border-amber-500/25 dark:bg-[#10131A]">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  NSE / BSE Holiday Name
                </label>
                <input
                  type="text"
                  value={holidayName}
                  onChange={(e) => setHolidayName(e.target.value)}
                  placeholder="Diwali Laxmi Pujan / Republic Day"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-amber-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600"
                />
              </div>

              <div>
                <p className="mb-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  Pre-loaded NSE Holidays:
                </p>
                <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                  {PRELOADED_NSE_HOLIDAYS.filter((h) =>
                    h.date.startsWith(date.slice(0, 4)),
                  ).map((h) => (
                    <button
                      key={h.date}
                      type="button"
                      onClick={() => {
                        onDateChange(h.date);
                        setHolidayName(h.name);
                      }}
                      className={`rounded-md border px-2 py-1 text-[10px] transition ${
                        h.date === date
                          ? "border-amber-500 bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200"
                          : "border-slate-200 bg-white text-slate-700 hover:border-amber-400 dark:border-[#202634] dark:bg-[#0B0E14] dark:text-slate-300 dark:hover:border-amber-500/40"
                      }`}
                    >
                      {h.date.slice(5)} · {h.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleToggleHolidaySubmit}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition ${
                    existingHolidayEntry
                      ? "border border-red-300 bg-red-50 text-red-700 hover:bg-red-100 dark:border-red-500/40 dark:bg-red-500/15 dark:text-red-300 dark:hover:bg-red-500/25"
                      : "bg-amber-500 text-slate-950 hover:bg-amber-400"
                  }`}
                >
                  <CalendarOff className="h-3.5 w-3.5" />
                  {existingHolidayEntry
                    ? "Remove Holiday"
                    : "Mark Market Holiday"}
                </button>
              </div>
            </div>
          )}

          {!editingEntry && daySummary && daySummary.entries.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Logged on {formatDateIN(date)} ({daySummary.entries.length})
              </h3>
              <div className="space-y-2">
                {daySummary.entries.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs dark:border-[#1C212C] dark:bg-[#10131A]"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.entry_type !== "HOLIDAY" && (
                          <BrokerBadge broker={item.broker_name} />
                        )}
                        <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 ring-1 ring-slate-200 dark:bg-[#171B24] dark:text-slate-300 dark:ring-0">
                          {item.segment || item.entry_type}
                        </span>
                        {item.strategy && (
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                            {item.strategy}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-slate-700 dark:text-slate-300">
                        {item.notes || "—"}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      <div className="font-num text-right">
                        <p
                          className={`font-semibold ${
                            item.entry_type === "HOLIDAY"
                              ? "text-amber-700 dark:text-amber-300"
                              : item.entry_type === "DEPOSIT" ||
                                item.entry_type === "WITHDRAWAL"
                              ? "text-indigo-600 dark:text-indigo-300"
                              : item.net_amount >= 0
                              ? "text-emerald-600 dark:text-[#00D09C]"
                              : "text-red-600 dark:text-red-400"
                          }`}
                        >
                          {item.entry_type === "HOLIDAY"
                            ? "Holiday"
                            : item.entry_type === "WITHDRAWAL"
                            ? `-${formatINR(item.net_amount)}`
                            : formatINR(item.net_amount, { showSign: true })}
                        </p>
                        {(item.charges > 0 || item.margin_used > 0) && (
                          <p className="text-[10px] text-slate-500">
                            {item.margin_used > 0
                              ? `Cap ${formatINR(item.margin_used, { compact: true })}`
                              : ""}
                            {item.margin_used > 0 && item.charges > 0
                              ? " · "
                              : ""}
                            {item.charges > 0
                              ? `Tax -${formatINR(item.charges)}`
                              : ""}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteEntry(item.id)}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-red-600 dark:text-slate-500 dark:hover:bg-[#1B202C] dark:hover:text-red-400"
                        title="Delete entry"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
