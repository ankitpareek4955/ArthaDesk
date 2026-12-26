import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Scale,
  Upload,
  X,
} from "lucide-react";
import { formatSupabaseError } from "../lib/supabaseClient";
import type {
  BrokerAccount,
  BrokerFeeProfile,
  BrokerName,
  EnrichedLedgerEntry,
  LedgerEntry,
  ParsedImportRow,
  RiskRulesConfig,
} from "../types/trading";
import { formatDateIN, formatINR } from "../utils/formatters";
import {
  downloadTextFile,
  exportLedgerToCSV,
  parseBrokerReportFile,
} from "../utils/importParsers";
import { ProGateBanner, ProLockBadge } from "./ProLockBadge";

interface ImportBackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  brokers: BrokerAccount[];
  entries: LedgerEntry[];
  enrichedEntries: EnrichedLedgerEntry[];
  isDemoMode: boolean;
  isProActive?: boolean;
  onRequirePro?: (
    triggerFeature?: string,
    triggerDescription?: string,
  ) => void;
  onBulkImport: (rows: ParsedImportRow[]) => Promise<number>;
  onRestoreBackup: (rawJson: string, mode: "merge" | "replace") => Promise<void>;
  onResetDemo: () => void;
  onResetAllDeskData?: () => Promise<void>;
  onOpenTaxReport?: () => void;
  feeProfiles?: Record<BrokerName, BrokerFeeProfile>;
  riskRules?: RiskRulesConfig;
}

type ModalTab = "GROWW" | "SECONDARY" | "BACKUP";

export function ImportBackupModal({
  isOpen,
  onClose,
  brokers,
  entries,
  enrichedEntries,
  isDemoMode,
  isProActive = true,
  onRequirePro,
  onBulkImport,
  onRestoreBackup,
  onResetDemo,
  onResetAllDeskData,
  onOpenTaxReport,
  feeProfiles,
  riskRules,
}: ImportBackupModalProps) {
  const [tab, setTab] = useState<ModalTab>(isProActive ? "GROWW" : "BACKUP");
  const [secondaryBroker, setSecondaryBroker] = useState<BrokerName>("Zerodha");
  const [parsedRows, setParsedRows] = useState<ParsedImportRow[]>([]);
  const [summaryMsg, setSummaryMsg] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [restoreMode, setRestoreMode] = useState<"merge" | "replace">("merge");
  const [resetStepConfirm, setResetStepConfirm] = useState(false);
  const [resetTypedWord, setResetTypedWord] = useState("");

  if (!isOpen) return null;

  const handleReportUpload = async (
    file: File | undefined,
    brokerName: BrokerName,
  ) => {
    if (!file) return;
    setBusy(true);
    setErrorMsg("");
    try {
      const targetBroker = brokers.find((b) => b.broker_name === brokerName);
      const scopedEntries = targetBroker
        ? entries.filter((e) => e.broker_id === targetBroker.id)
        : entries;
      const res = await parseBrokerReportFile(
        file,
        brokerName,
        scopedEntries,
        targetBroker?.id,
      );
      setParsedRows(res.rows);
      setSummaryMsg(res.sheetSummary);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to parse report file.",
      );
      setParsedRows([]);
    } finally {
      setBusy(false);
    }
  };

  const handleCommitImport = async () => {
    setBusy(true);
    setErrorMsg("");
    try {
      await onBulkImport(parsedRows);
      setParsedRows([]);
      setSummaryMsg("");
      onClose();
    } catch (err) {
      console.error("Broker report import error:", err);
      setErrorMsg(formatSupabaseError(err, "Import failed."));
    } finally {
      setBusy(false);
    }
  };

  const handleExportJSON = () => {
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        app: "ArthaDesk - TradeLedger IN",
        version: 2,
        brokers,
        entries,
        settings: {
          feeProfiles: feeProfiles ?? null,
          riskRules: riskRules ?? null,
        },
      },
      null,
      2,
    );
    downloadTextFile(
      `arthadesk-backup-${new Date().toISOString().slice(0, 10)}.json`,
      payload,
      "application/json",
    );
  };

  const handleExportCSV = () => {
    const csv = exportLedgerToCSV(enrichedEntries);
    downloadTextFile(
      `arthadesk-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
      "text/csv;charset=utf-8;",
    );
  };

  const handleExportAllBoth = () => {
    handleExportJSON();
    window.setTimeout(() => handleExportCSV(), 150);
  };

  const handleJSONRestoreFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setErrorMsg("");
    try {
      const text = await file.text();
      await onRestoreBackup(text, restoreMode);
      onClose();
    } catch (err) {
      console.error("JSON restore error:", err);
      setErrorMsg(
        formatSupabaseError(err, "Failed to restore JSON backup."),
      );
    } finally {
      setBusy(false);
    }
  };

  const newRowCount = parsedRows.filter((r) => !r.isDuplicate).length;
  const dupRowCount = parsedRows.length - newRowCount;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm dark:bg-black/75 sm:p-4">
      <div className="flex max-h-[88vh] w-[calc(100vw-24px)] max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#1C212C] dark:bg-[#0B0E14] sm:max-h-[90vh] sm:w-full">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-[#1A1F29] sm:px-5 sm:py-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Report Importer &amp; Backup
            </h2>
            <p className="text-[11px] text-slate-500">
              Groww Excel (.xlsx), Zerodha/Upstox/Angel One CSV, and JSON/CSV export
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-500 hover:text-slate-900 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-400 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1 border-b border-slate-200 bg-slate-50 px-5 py-2 dark:border-[#1A1F29] dark:bg-[#10131A]">
          <button
            type="button"
            onClick={() => {
              if (!isProActive && onRequirePro) {
                onClose();
                onRequirePro("Unlock Broker Sync & Auto-Import");
                return;
              }
              setTab("GROWW");
              setParsedRows([]);
              setSummaryMsg("");
              setErrorMsg("");
            }}
            className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold transition ${
              tab === "GROWW"
                ? "bg-emerald-600 text-white dark:bg-[#00D09C] dark:text-[#06120E]"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <span>Groww Excel / CSV</span>
            {!isProActive && <ProLockBadge compact />}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!isProActive && onRequirePro) {
                onClose();
                onRequirePro("Unlock Broker Sync & Auto-Import");
                return;
              }
              setTab("SECONDARY");
              setParsedRows([]);
              setSummaryMsg("");
              setErrorMsg("");
            }}
            className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold transition ${
              tab === "SECONDARY"
                ? "bg-slate-900 text-white dark:bg-[#1B212D]"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <span>Zerodha / Upstox / Angel</span>
            {!isProActive && <ProLockBadge compact />}
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("BACKUP");
              setErrorMsg("");
            }}
            className={`rounded-lg py-1.5 text-xs font-semibold transition ${
              tab === "BACKUP"
                ? "bg-indigo-600 text-white dark:bg-indigo-500"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            Export &amp; Restore
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {errorMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-500/35 dark:bg-red-500/10 dark:text-red-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {(tab === "GROWW" || tab === "SECONDARY") && (
            !isProActive && onRequirePro ? (
              <ProGateBanner
                title="Broker Sync & Auto-Import (Pro)"
                description="Groww Excel/CSV statement imports and secondary broker imports require ArthaDesk Pro Pass. Manual + Log Trade and JSON Backup remain free."
                ctaLabel="Unlock Broker Sync (PRO)"
                onUnlock={() => {
                  onClose();
                  onRequirePro("Unlock Broker Sync & Auto-Import");
                }}
              />
            ) : (
            <>
              {tab === "SECONDARY" && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1C212C] dark:bg-[#10131A]">
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Broker Format
                  </span>
                  <div className="flex gap-2">
                    {(["Zerodha", "Upstox", "Angel One"] as BrokerName[]).map(
                      (b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setSecondaryBroker(b)}
                          className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                            secondaryBroker === b
                              ? "border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-[#00D09C]/60 dark:bg-[#00D09C]/15 dark:text-[#00D09C]"
                              : "border-slate-200 bg-white text-slate-600 dark:border-[#222835] dark:bg-[#0B0E14] dark:text-slate-400"
                          }`}
                        >
                          {b}
                        </button>
                      ),
                    )}
                  </div>
                </div>
              )}

              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-8 text-center transition hover:border-emerald-500 dark:border-[#242B3A] dark:bg-[#10131A] dark:hover:border-[#00D09C]/50">
                <FileSpreadsheet className="h-8 w-8 text-emerald-600 dark:text-[#00D09C]" />
                <p className="mt-2 text-sm font-semibold text-slate-900 dark:text-white">
                  {tab === "GROWW"
                    ? "Drop Groww F&O P&L or Stocks P&L (.xlsx / .csv)"
                    : `Drop ${secondaryBroker} Tradebook / P&L (.csv / .xlsx)`}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {tab === "GROWW"
                    ? "Groww Profile → Reports · Separates Gross P&L from Brokerage & Taxes"
                    : "Automatic duplicate detection against existing ledger entries"}
                </p>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) =>
                    handleReportUpload(
                      e.target.files?.[0],
                      tab === "GROWW" ? "Groww" : secondaryBroker,
                    )
                  }
                />
                <span className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm dark:border-[#252C3B] dark:bg-[#161B24] dark:text-slate-200 dark:shadow-none">
                  <Upload className="h-3.5 w-3.5" />
                  {busy ? "Parsing..." : "Select File"}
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
                    · {dupRowCount} skipped
                  </span>
                </div>
              )}

              {parsedRows.length > 0 && (
                <div className="space-y-3">
                  <div className="max-h-56 overflow-auto rounded-xl border border-slate-200 dark:border-[#1C212C]">
                    <table className="w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-[#10131A]">
                        <tr>
                          <th className="px-3 py-2">Date</th>
                          <th className="px-3 py-2">Segment</th>
                          <th className="px-3 py-2">Note</th>
                          <th className="px-3 py-2 text-right">Gross</th>
                          <th className="px-3 py-2 text-right">Fees</th>
                          <th className="px-3 py-2 text-right">Net</th>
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
                            <td className="whitespace-nowrap px-3 py-2 text-slate-700 dark:text-slate-300">
                              {r.segment}
                            </td>
                            <td className="max-w-[200px] truncate px-3 py-2 text-slate-500 dark:text-slate-400">
                              {r.notes}
                            </td>
                            <td className="font-num whitespace-nowrap px-3 py-2 text-right">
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
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busy || newRowCount === 0}
                      onClick={handleCommitImport}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50 dark:bg-[#00D09C] dark:text-[#06120E] dark:hover:bg-[#19DFAD]"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Import {newRowCount} New Trade(s)
                    </button>
                  </div>
                </div>
              )}
            </>
            )
          )}

          {tab === "BACKUP" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#1C212C] dark:bg-[#10131A]">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    JSON Full Backup
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    All broker accounts, trades, deposits, withdrawals, and holidays.
                  </p>
                  <button
                    type="button"
                    onClick={handleExportJSON}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download JSON
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#1C212C] dark:bg-[#10131A]">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Chronological CSV
                  </h3>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Includes per-broker and combined running balances in INR.
                  </p>
                  <button
                    type="button"
                    onClick={handleExportCSV}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/15 dark:text-[#00D09C] dark:hover:bg-[#00D09C]/20"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download CSV
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-[#00D09C]/30 dark:bg-[#00D09C]/[0.06]">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    One-Click Full Export (CSV + JSON)
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    Downloads both your spreadsheet CSV and complete JSON snapshot (trades, tags, notes, fee profiles, and risk rules).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleExportAllBoth}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#00B386] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#009e77]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV + JSON
                </button>
              </div>

              {onOpenTaxReport && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-500/30 dark:bg-amber-500/[0.06]">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      ITR-3 F&amp;O Turnover &amp; CA Tax Statement
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                      Filter by Financial Year (1 Apr – 31 Mar) &amp; broker, compute Σ|P&amp;L| turnover, and export CA CSV or printable PDF.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenTaxReport();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
                  >
                    <Scale className="h-3.5 w-3.5" />
                    Open Tax / CA Export
                  </button>
                </div>
              )}

              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#1C212C] dark:bg-[#10131A]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Restore JSON Backup
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Merge or replace your current ledger entries.
                    </p>
                  </div>
                  <div className="flex gap-1 rounded-lg border border-slate-200 bg-white p-1 text-xs dark:border-[#222835] dark:bg-[#0B0E14]">
                    <button
                      type="button"
                      onClick={() => setRestoreMode("merge")}
                      className={`rounded px-2.5 py-1 font-medium ${
                        restoreMode === "merge"
                          ? "bg-indigo-600 text-white dark:bg-indigo-500"
                          : "text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      Merge
                    </button>
                    <button
                      type="button"
                      onClick={() => setRestoreMode("replace")}
                      className={`rounded px-2.5 py-1 font-medium ${
                        restoreMode === "replace"
                          ? "bg-red-600 text-white dark:bg-red-500"
                          : "text-slate-500 dark:text-slate-400"
                      }`}
                    >
                      Replace
                    </button>
                  </div>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-sm hover:border-slate-300 dark:border-[#252C3B] dark:bg-[#151922] dark:text-slate-200 dark:shadow-none dark:hover:border-[#323B4E]">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Select .json Backup</span>
                  <input
                    type="file"
                    accept=".json"
                    className="hidden"
                    onChange={(e) => handleJSONRestoreFile(e.target.files?.[0])}
                  />
                </label>
              </div>

              {isDemoMode && (
                <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-500/25 dark:bg-amber-500/5">
                  <div>
                    <h3 className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                      Reset Demo Workspace
                    </h3>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      Restore initial multi-broker sample ledger in LocalStorage.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onResetDemo();
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-200 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/20"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset Demo
                  </button>
                </div>
              )}

              {onResetAllDeskData && (
                <div className="space-y-3 rounded-xl border border-rose-200 bg-rose-50/50 p-4 dark:border-rose-500/30 dark:bg-rose-500/[0.06]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                        Reset / Delete {isDemoMode ? "Demo" : "My Real"} Desk Data
                      </h3>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        Permanently clears all trades, capital flows, and resets broker balances to ₹0.00. Export CSV + JSON first.
                      </p>
                    </div>
                    {!resetStepConfirm && (
                      <button
                        type="button"
                        onClick={() => {
                          setResetStepConfirm(true);
                          setResetTypedWord("");
                        }}
                        className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200"
                      >
                        Reset Desk Data...
                      </button>
                    )}
                  </div>

                  {resetStepConfirm && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-rose-200/80 pt-3 dark:border-rose-500/25">
                      <input
                        type="text"
                        value={resetTypedWord}
                        onChange={(e) => setResetTypedWord(e.target.value)}
                        placeholder='Type RESET to confirm'
                        className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:outline-none dark:border-rose-500/40 dark:bg-[#090B0F] dark:text-white"
                      />
                      <button
                        type="button"
                        disabled={
                          busy || resetTypedWord.trim().toUpperCase() !== "RESET"
                        }
                        onClick={async () => {
                          setBusy(true);
                          setErrorMsg("");
                          try {
                            await onResetAllDeskData();
                            setResetStepConfirm(false);
                            setResetTypedWord("");
                            onClose();
                          } catch (err) {
                            setErrorMsg(
                              formatSupabaseError(
                                err,
                                "Failed to reset desk data.",
                              ),
                            );
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500 disabled:opacity-45"
                      >
                        Confirm Permanent Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetStepConfirm(false);
                          setResetTypedWord("");
                        }}
                        className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
