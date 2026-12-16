import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  FileSpreadsheet,
  Sparkles,
  Upload,
  X,
  Zap,
} from "lucide-react";
import type { GrowwSnapshotInput } from "../hooks/useTradeLedger";
import { formatSupabaseError } from "../lib/supabaseClient";
import {
  SEGMENTS,
  STRATEGY_PRESETS,
  type BrokerStats,
  type LedgerEntry,
  type ParsedImportRow,
  type SegmentType,
} from "../types/trading";
import { formatDateIN, formatINR, getTodayIST } from "../utils/formatters";
import {
  parseBrokerReportFile,
  parseGrowwSnapshotText,
} from "../utils/importParsers";

interface SyncGrowwModalProps {
  isOpen: boolean;
  onClose: () => void;
  entries: LedgerEntry[];
  growwStats?: BrokerStats;
  onBulkImport: (rows: ParsedImportRow[]) => Promise<number>;
  onSaveSnapshot: (input: GrowwSnapshotInput) => Promise<void>;
}

type SyncTab = "REPORT" | "SNAPSHOT";

export function SyncGrowwModal({
  isOpen,
  onClose,
  entries,
  growwStats,
  onBulkImport,
  onSaveSnapshot,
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
                  ₹0 · No Paid API
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Upload Groww P&amp;L Excel/CSV reports with Margin &amp; Strategy tagging or enter a 10-second snapshot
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

        {/* Tabs */}
        <div className="grid grid-cols-2 gap-1 border-b border-slate-200 bg-slate-50 px-5 py-2 dark:border-[#1A1F29] dark:bg-[#10131A]">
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
            Upload Groww P&amp;L Report (.xlsx / .csv)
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
            Quick Daily Snapshot (10-Second Sync)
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
                  {/* Apply to All Rows Quick Bar */}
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

                  {/* Editable Preview Table */}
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
        </div>
      </div>
    </div>
  );
}
