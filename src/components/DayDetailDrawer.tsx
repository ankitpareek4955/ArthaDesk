import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownUp,
  Calculator,
  CalendarOff,
  CheckCircle2,
  Plus,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import {
  MISTAKE_TAGS,
  SEGMENTS,
  STRATEGY_PRESETS,
  type BrokerAccount,
  type DailyCellSummary,
  type EnrichedLedgerEntry,
  type EntryType,
} from "../types/trading";
import type { NewEntryInput } from "../hooks/useTradeLedger";
import { formatDateIN, formatINR, formatPct } from "../utils/formatters";
import { estimateGrowwCharges } from "../utils/growwCharges";
import { inferExpiryDay } from "../utils/ledgerAnalytics";
import {
  PRELOADED_NSE_HOLIDAYS,
  lookupPreloadedHoliday,
} from "../utils/nseHolidays";
import { BrokerBadge } from "./BrokerBadge";

export type DrawerTab = "TRADE" | "CAPITAL" | "HOLIDAY";

interface DayDetailDrawerProps {
  isOpen: boolean;
  date: string;
  initialTab: DrawerTab;
  editingEntry: EnrichedLedgerEntry | null;
  brokers: BrokerAccount[];
  primaryBrokerId: string;
  daySummary?: DailyCellSummary;
  onClose: () => void;
  onDateChange: (nextDate: string) => void;
  onSaveEntry: (input: NewEntryInput, editId?: string) => Promise<void>;
  onDeleteEntry: (id: string) => Promise<void>;
  onToggleHoliday: (date: string, name: string) => Promise<void>;
}

const CUSTOM_OPTION = "__CUSTOM__";

export function DayDetailDrawer({
  isOpen,
  date,
  initialTab,
  editingEntry,
  brokers,
  primaryBrokerId,
  daySummary,
  onClose,
  onDateChange,
  onSaveEntry,
  onDeleteEntry,
  onToggleHoliday,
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
          (STRATEGY_PRESETS as readonly string[]).includes(existingStrat)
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
    setBrokerId(primaryBrokerId);
    setSegment(SEGMENTS[0]);
    setGrossPnl("");
    setMarginUsed("");
    setStrategySelect(STRATEGY_PRESETS[0]);
    setCustomStrategy("");
    setMistakeTag("Followed Plan");
    setIsExpiryDay(inferExpiryDay({ date, segment: SEGMENTS[0] }));
    setExpiryTouched(false);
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
    date,
    daySummary?.holidayName,
  ]);

  const taxEstimate = useMemo(() => {
    const gross = Number(grossPnl) || 0;
    const margin = Number(marginUsed) || undefined;
    const turnover = Number(turnoverOverride) || undefined;
    return estimateGrowwCharges({
      segment,
      grossPnl: gross,
      marginUsed: margin,
      turnoverOverride: turnover,
    });
  }, [segment, grossPnl, marginUsed, turnoverOverride]);

  const effectiveCharges =
    tab === "TRADE" && autoIndianTaxes
      ? taxEstimate.total
      : Math.abs(Number(charges) || 0);

  const grossNum = Number(grossPnl) || 0;
  const previewNetAfterTax = Number((grossNum - effectiveCharges).toFixed(2));
  const marginNum = Math.max(0, Number(marginUsed) || 0);
  const liveTradeRoiPct =
    marginNum > 0 ? (previewNetAfterTax / marginNum) * 100 : null;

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
        setNotes("");
        setTagsInput("");
      } else {
        onClose();
      }
    } finally {
      setSaving(false);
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
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm dark:bg-black/75">
      <div className="flex h-full w-full max-w-xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-[#1C212C] dark:bg-[#0B0E14]">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-[#1A1F29]">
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
              <div className="text-xs">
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
                          ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-[#00D09C]/60 dark:bg-[#00D09C]/12 dark:text-[#00D09C]"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-[#202634] dark:bg-[#0B0E14] dark:text-slate-400 dark:hover:border-[#2E3648]"
                      }`}
                    >
                      {b.broker_name}
                      {b.is_primary ? " (Primary)" : ""}
                    </button>
                  ))}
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
                    {STRATEGY_PRESETS.map((st) => (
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

                <div className="flex items-center justify-between border-t border-slate-100 pt-2 text-xs dark:border-[#191E28]">
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    Net Amount Won After Taxes
                  </span>
                  <span
                    className={`font-num text-sm font-bold ${
                      previewNetAfterTax >= 0
                        ? "text-emerald-600 dark:text-[#00D09C]"
                        : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {formatINR(previewNetAfterTax, { showSign: true })}
                  </span>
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
                          ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/18 dark:text-indigo-200"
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
                      ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/18 dark:text-indigo-200"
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
                      ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/18 dark:text-indigo-200"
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
