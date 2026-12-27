import { useMemo, useState } from "react";
import { Download, FileText, Lock, Printer, Scale, X } from "lucide-react";
import {
  BROKER_ORDER,
  type BrokerFilter,
  type BrokerName,
  type EnrichedLedgerEntry,
} from "../types/trading";
import { formatDateIN, formatINR, getTodayIST } from "../utils/formatters";
import { downloadTextFile } from "../utils/importParsers";
import { ProGateBanner, ProLockBadge } from "./ProLockBadge";

interface TaxCaReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  enrichedEntries: EnrichedLedgerEntry[];
  availableBrokers?: BrokerName[];
  userEmail?: string | null;
  isProActive?: boolean;
  onRequirePro?: (
    triggerFeature?: string,
    triggerDescription?: string,
  ) => void;
}

interface FiscalYearRange {
  key: string;
  label: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
}

function getCurrentIndianFYStartYear(): number {
  const today = getTodayIST();
  const [y, m] = today.split("-").map(Number);
  return m >= 4 ? y : y - 1;
}

function buildFiscalYears(entries: EnrichedLedgerEntry[]): FiscalYearRange[] {
  const curStart = getCurrentIndianFYStartYear();
  const startYears = new Set<number>([curStart - 1, curStart, curStart + 1]);

  for (const e of entries) {
    if (e.entry_type !== "TRADE") continue;
    const [y, m] = e.entry_date.split("-").map(Number);
    if (y && m) startYears.add(m >= 4 ? y : y - 1);
  }

  return Array.from(startYears)
    .sort((a, b) => b - a)
    .map((sy) => {
      const nextShort = String(sy + 1).slice(-2);
      return {
        key: `FY${sy}-${nextShort}`,
        label: `FY ${sy}-${nextShort} (1 Apr ${sy} – 31 Mar ${sy + 1})`,
        startDate: `${sy}-04-01`,
        endDate: `${sy + 1}-03-31`,
      };
    });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function TaxCaReportModal({
  isOpen,
  onClose,
  enrichedEntries,
  availableBrokers,
  userEmail,
  isProActive = true,
  onRequirePro,
}: TaxCaReportModalProps) {
  const dropdownBrokers = availableBrokers ?? BROKER_ORDER;
  const fiscalYears = useMemo(
    () => buildFiscalYears(enrichedEntries),
    [enrichedEntries],
  );
  const defaultFyKey = useMemo(() => {
    const curStart = getCurrentIndianFYStartYear();
    return `FY${curStart}-${String(curStart + 1).slice(-2)}`;
  }, []);

  const [selectedFyKey, setSelectedFyKey] = useState<string>(defaultFyKey);
  const [brokerFilter, setBrokerFilter] = useState<BrokerFilter>("ALL");

  const activeFy =
    fiscalYears.find((f) => f.key === selectedFyKey) ?? fiscalYears[0];

  const reportData = useMemo(() => {
    if (!activeFy) {
      return {
        trades: [] as EnrichedLedgerEntry[],
        fnoTurnover: 0,
        totalGrossPnl: 0,
        totalBrokerage: 0,
        totalGovtTaxes: 0,
        totalCharges: 0,
        netRealizedPnl: 0,
        foProfitSum: 0,
        foLossAbsSum: 0,
      };
    }

    const trades = enrichedEntries.filter((e) => {
      if (e.entry_type !== "TRADE") return false;
      if (
        e.entry_date < activeFy.startDate ||
        e.entry_date > activeFy.endDate
      ) {
        return false;
      }
      if (brokerFilter !== "ALL" && e.broker_name !== brokerFilter) return false;
      return true;
    });

    let fnoTurnover = 0;
    let totalGrossPnl = 0;
    let totalBrokerage = 0;
    let totalGovtTaxes = 0;
    let totalCharges = 0;
    let netRealizedPnl = 0;
    let foProfitSum = 0;
    let foLossAbsSum = 0;

    for (const t of trades) {
      const absGross = Math.abs(t.gross_amount);
      fnoTurnover += absGross;
      if (t.gross_amount >= 0) foProfitSum += t.gross_amount;
      else foLossAbsSum += absGross;

      totalGrossPnl += t.gross_amount;
      totalCharges += t.charges;
      netRealizedPnl += t.net_amount;

      const brok =
        typeof t.tax_breakdown?.brokerage === "number" &&
        t.tax_breakdown.brokerage >= 0
          ? t.tax_breakdown.brokerage
          : Math.min(t.charges, 40);
      const govt = Math.max(0, t.charges - brok);
      totalBrokerage += brok;
      totalGovtTaxes += govt;
    }

    const r2 = (n: number) => Number(n.toFixed(2));
    return {
      trades,
      fnoTurnover: r2(fnoTurnover),
      totalGrossPnl: r2(totalGrossPnl),
      totalBrokerage: r2(totalBrokerage),
      totalGovtTaxes: r2(totalGovtTaxes),
      totalCharges: r2(totalCharges),
      netRealizedPnl: r2(netRealizedPnl),
      foProfitSum: r2(foProfitSum),
      foLossAbsSum: r2(foLossAbsSum),
    };
  }, [enrichedEntries, activeFy, brokerFilter]);

  if (!isOpen || !activeFy) return null;

  const handleDownloadCaCSV = () => {
    const escape = (v: unknown) => {
      const s = String(v ?? "");
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };

    const header = [
      "Trade Date",
      "Broker",
      "Segment",
      "Strategy",
      "Mistake Tag",
      "Expiry Day",
      "Margin Used (INR)",
      "ITR-3 Turnover |Gross P&L| (INR)",
      "Gross P&L (INR)",
      "Brokerage (INR)",
      "Govt Taxes & Statutory Fees (INR)",
      "Total Charges (INR)",
      "Net Realized P&L After Tax (INR)",
      "Notes",
    ];

    const rows = reportData.trades.map((t) => {
      const brok =
        typeof t.tax_breakdown?.brokerage === "number"
          ? t.tax_breakdown.brokerage
          : Math.min(t.charges, 40);
      const govt = Math.max(0, t.charges - brok);
      return [
        t.entry_date,
        t.broker_name,
        t.segment ?? "",
        t.strategy ?? "",
        t.mistake_tag ?? "",
        t.is_expiry_day ? "Yes" : "No",
        (t.margin_used ?? 0).toFixed(2),
        Math.abs(t.gross_amount).toFixed(2),
        t.gross_amount.toFixed(2),
        brok.toFixed(2),
        govt.toFixed(2),
        t.charges.toFixed(2),
        t.net_amount.toFixed(2),
        t.notes ?? "",
      ]
        .map(escape)
        .join(",");
    });

    const summaryFooter = [
      "",
      [
        "ITR-3 TAX SUMMARY",
        activeFy.key,
        brokerFilter === "ALL" ? "All Brokers Combined" : brokerFilter,
        `Total Trades: ${reportData.trades.length}`,
      ]
        .map(escape)
        .join(","),
      `Total Positive Trades Sum (INR),${reportData.foProfitSum.toFixed(2)}`,
      `Total Loss Trades Abs Sum (INR),${reportData.foLossAbsSum.toFixed(2)}`,
      `Indian Income Tax F&O Turnover (Sum |Gross P&L|) (INR),${reportData.fnoTurnover.toFixed(2)}`,
      `Total Gross P&L (INR),${reportData.totalGrossPnl.toFixed(2)}`,
      `Total Brokerage (INR),${reportData.totalBrokerage.toFixed(2)}`,
      `Total Govt Statutory Taxes (INR),${reportData.totalGovtTaxes.toFixed(2)}`,
      `Total Charges & Expenses (INR),${reportData.totalCharges.toFixed(2)}`,
      `Net Realized Profit/Loss After Taxes (INR),${reportData.netRealizedPnl.toFixed(2)}`,
    ];

    const csv = [header.join(","), ...rows, ...summaryFooter].join("\n");
    const brokerSlug = brokerFilter === "ALL" ? "all-brokers" : brokerFilter.toLowerCase().replace(/\s+/g, "-");
    downloadTextFile(
      `arthadesk-itr3-${activeFy.key.toLowerCase()}-${brokerSlug}.csv`,
      csv,
      "text/csv;charset=utf-8;",
    );
  };

  const handlePrintPdfReport = () => {
    const printWin = window.open("", "_blank", "width=980,height=780");
    if (!printWin) return;

    const tradeRowsHtml = reportData.trades
      .map((t) => {
        const brok =
          typeof t.tax_breakdown?.brokerage === "number"
            ? t.tax_breakdown.brokerage
            : Math.min(t.charges, 40);
        const govt = Math.max(0, t.charges - brok);
        return `
          <tr>
            <td>${escapeHtml(formatDateIN(t.entry_date))}</td>
            <td>${escapeHtml(t.broker_name)}</td>
            <td>${escapeHtml(t.segment ?? "")}</td>
            <td>${escapeHtml(t.strategy ?? "—")}</td>
            <td class="num">${formatINR(Math.abs(t.gross_amount))}</td>
            <td class="num">${formatINR(t.gross_amount, { showSign: true })}</td>
            <td class="num">-${formatINR(brok)}</td>
            <td class="num">-${formatINR(govt)}</td>
            <td class="num bold ${t.net_amount >= 0 ? "pos" : "neg"}">${formatINR(t.net_amount, { showSign: true })}</td>
            <td>${escapeHtml(t.notes ?? "")}</td>
          </tr>
        `;
      })
      .join("");

    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>ArthaDesk CA & ITR-3 Tax Report · ${escapeHtml(activeFy.key)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; background: #ffffff; margin: 28px; font-size: 12px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 18px; }
    .title { font-size: 18px; font-weight: 700; margin: 0; }
    .sub { font-size: 11px; color: #475569; margin-top: 4px; }
    .grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 10px; margin-bottom: 18px; }
    .card { border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; background: #f8fafc; }
    .card-label { font-size: 10px; text-transform: uppercase; color: #475569; letter-spacing: 0.04em; }
    .card-val { font-size: 14px; font-weight: 700; margin-top: 4px; font-family: ui-monospace, SFMono-Regular, monospace; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 11px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; }
    th { background: #f1f5f9; font-size: 10px; text-transform: uppercase; color: #334155; }
    .num { text-align: right; font-family: ui-monospace, SFMono-Regular, monospace; white-space: nowrap; }
    .bold { font-weight: 700; }
    .pos { color: #047857; }
    .neg { color: #b91c1c; }
    .note { margin-top: 16px; font-size: 10px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 8px; }
    @media print { body { margin: 12mm; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="title">ArthaDesk — ITR-3 Indian F&amp;O &amp; Equity Tax Statement</h1>
      <div class="sub">Period: <strong>${escapeHtml(activeFy.label)}</strong> · Broker Scope: <strong>${escapeHtml(brokerFilter === "ALL" ? "All Brokers Combined" : brokerFilter)}</strong>${userEmail ? ` · Account: ${escapeHtml(userEmail)}` : ""}</div>
    </div>
    <div class="sub">Generated: ${escapeHtml(getTodayIST())} (IST)</div>
  </div>

  <div class="grid">
    <div class="card">
      <div class="card-label">ITR-3 F&amp;O Turnover (Σ|P&amp;L|)</div>
      <div class="card-val">${formatINR(reportData.fnoTurnover)}</div>
    </div>
    <div class="card">
      <div class="card-label">Total Gross P&amp;L</div>
      <div class="card-val ${reportData.totalGrossPnl >= 0 ? "pos" : "neg"}">${formatINR(reportData.totalGrossPnl, { showSign: true })}</div>
    </div>
    <div class="card">
      <div class="card-label">Brokerage (Sec 37 Expense)</div>
      <div class="card-val">-${formatINR(reportData.totalBrokerage)}</div>
    </div>
    <div class="card">
      <div class="card-label">Govt Statutory Taxes</div>
      <div class="card-val">-${formatINR(reportData.totalGovtTaxes)}</div>
    </div>
    <div class="card">
      <div class="card-label">Net Taxable Profit / Loss</div>
      <div class="card-val ${reportData.netRealizedPnl >= 0 ? "pos" : "neg"}">${formatINR(reportData.netRealizedPnl, { showSign: true })}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Date</th>
        <th>Broker</th>
        <th>Segment</th>
        <th>Strategy</th>
        <th class="num">Turnover |P&amp;L|</th>
        <th class="num">Gross P&amp;L</th>
        <th class="num">Brokerage</th>
        <th class="num">Govt Taxes</th>
        <th class="num">Net P&amp;L</th>
        <th>Notes</th>
      </tr>
    </thead>
    <tbody>
      ${tradeRowsHtml || '<tr><td colspan="10" style="text-align:center;padding:18px;color:#64748b;">No executed trades found for the selected Financial Year & broker scope.</td></tr>'}
    </tbody>
  </table>

  <div class="note">
    Note: F&amp;O turnover follows ICAI Guidance Note (sum of absolute profits and absolute losses per trade). Statutory expenses (Brokerage, STT, Exchange Txn, SEBI, Stamp Duty, GST) are deductible business expenses under ITR-3 (Sec 43(5) non-speculative business income). Audit limit is ₹10 Cr for &gt;95% digital transactions.
  </div>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm dark:bg-black/75 md:items-center md:p-4">
      <div className="sheet-safe-pb flex max-h-[90dvh] w-full flex-col overflow-hidden overscroll-contain rounded-t-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#1C212C] dark:bg-[#0B0E14] md:max-h-[92vh] md:max-w-4xl md:rounded-2xl md:pb-0">
        <div className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-slate-300 dark:bg-slate-600 md:hidden" />
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-[#1A1F29] sm:px-5 sm:py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-300">
              <Scale className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Indian F&amp;O Turnover &amp; CA-Ready ITR-3 Tax Export
              </h2>
              <p className="text-[11px] text-slate-500">
                1 Apr – 31 Mar Financial Year · ICAI Turnover (Σ|Gross P&amp;L|), Brokerage &amp; Govt Taxes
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

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Filters */}
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-[#1C212C] dark:bg-[#10131A] sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Financial Year
              </label>
              <select
                value={activeFy.key}
                onChange={(e) => setSelectedFyKey(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
              >
                {fiscalYears.map((fy) => (
                  <option key={fy.key} value={fy.key}>
                    {fy.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Broker Scope
              </label>
              <select
                value={brokerFilter}
                onChange={(e) => setBrokerFilter(e.target.value as BrokerFilter)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
              >
                <option value="ALL">Combined Selected</option>
                {dropdownBrokers.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* CA Summary Strip */}
          {!isProActive && onRequirePro && (
            <ProGateBanner
              title="CA ITR-3 Report Preview (Free Tier)"
              description="Upgrade to ArthaDesk Pro to unlock full F&O turnover, brokerage/statutory tax splits, CSV exports, and CA-ready PDF reports."
              onUnlock={() => {
                onClose();
                onRequirePro("Unlock CA Tax Report");
              }}
            />
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/10">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                F&amp;O Turnover (Σ|P&amp;L|)
              </p>
              <p
                className={`font-num mt-1 text-sm font-bold text-slate-900 dark:text-white ${
                  !isProActive ? "select-none blur-[5px]" : ""
                }`}
              >
                {formatINR(reportData.fnoTurnover)}
              </p>
              <p className="font-num mt-0.5 text-[10px] text-slate-500">
                {reportData.trades.length} trades
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1C212C] dark:bg-[#10131A]">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Total Gross P&amp;L
              </p>
              <p
                className={`font-num mt-1 text-sm font-bold ${
                  reportData.totalGrossPnl >= 0
                    ? "text-emerald-600 dark:text-[#00D09C]"
                    : "text-red-600 dark:text-red-400"
                } ${!isProActive ? "select-none blur-[5px]" : ""}`}
              >
                {formatINR(reportData.totalGrossPnl, { showSign: true })}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1C212C] dark:bg-[#10131A]">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Total Brokerage
              </p>
              <p
                className={`font-num mt-1 text-sm font-bold text-amber-700 dark:text-amber-300 ${
                  !isProActive ? "select-none blur-[5px]" : ""
                }`}
              >
                -{formatINR(reportData.totalBrokerage)}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1C212C] dark:bg-[#10131A]">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Total Govt Taxes
              </p>
              <p
                className={`font-num mt-1 text-sm font-bold text-amber-700 dark:text-amber-300 ${
                  !isProActive ? "select-none blur-[5px]" : ""
                }`}
              >
                -{formatINR(reportData.totalGovtTaxes)}
              </p>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 dark:border-[#00D09C]/35 dark:bg-[#0E1517] col-span-2 sm:col-span-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-[#00D09C]">
                Net Realized P&amp;L
              </p>
              <p
                className={`font-num mt-1 text-sm font-bold ${
                  reportData.netRealizedPnl >= 0
                    ? "text-emerald-600 dark:text-[#00D09C]"
                    : "text-red-600 dark:text-red-400"
                }`}
              >
                {formatINR(reportData.netRealizedPnl, { showSign: true })}
              </p>
            </div>
          </div>

          {/* Trade Preview */}
          <div className="relative max-h-60 overflow-auto rounded-xl border border-slate-200 dark:border-[#1C212C]">
            {!isProActive && (
              <div className="sticky inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-white/80 px-4 py-10 text-center backdrop-blur-[3px] dark:bg-[#090B0F]/80">
                <Lock className="h-5 w-5 text-amber-500" />
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  Trade-by-trade ITR-3 schedule is locked on Free Tier
                </p>
                {onRequirePro && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onRequirePro("Unlock CA Tax Report");
                    }}
                    className="rounded-lg bg-[#00B386] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#009e77]"
                  >
                    Unlock Pro Pass
                  </button>
                )}
              </div>
            )}
            <table
              className={`w-full min-w-[700px] text-left text-xs ${
                !isProActive ? "hidden" : ""
              }`}
            >
              <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase text-slate-500 dark:bg-[#10131A]">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Broker</th>
                  <th className="px-3 py-2">Segment</th>
                  <th className="px-3 py-2 text-right">Turnover |P&amp;L|</th>
                  <th className="px-3 py-2 text-right">Gross</th>
                  <th className="px-3 py-2 text-right">Charges</th>
                  <th className="px-3 py-2 text-right">Net After Tax</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#171B24]">
                {reportData.trades.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-8 text-center text-slate-500"
                    >
                      No trades recorded in {activeFy.key} for{" "}
                      {brokerFilter === "ALL" ? "any broker" : brokerFilter}.
                    </td>
                  </tr>
                ) : (
                  reportData.trades.map((t) => (
                    <tr key={t.id}>
                      <td className="font-num whitespace-nowrap px-3 py-2 text-slate-700 dark:text-slate-300">
                        {formatDateIN(t.entry_date)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-700 dark:text-slate-300">
                        {t.broker_name}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-600 dark:text-slate-400">
                        {t.segment}
                      </td>
                      <td className="font-num whitespace-nowrap px-3 py-2 text-right text-indigo-700 dark:text-indigo-300">
                        {formatINR(Math.abs(t.gross_amount))}
                      </td>
                      <td className="font-num whitespace-nowrap px-3 py-2 text-right">
                        {formatINR(t.gross_amount, { showSign: true })}
                      </td>
                      <td className="font-num whitespace-nowrap px-3 py-2 text-right text-amber-700 dark:text-amber-300">
                        -{formatINR(t.charges)}
                      </td>
                      <td
                        className={`font-num whitespace-nowrap px-3 py-2 text-right font-semibold ${
                          t.net_amount >= 0
                            ? "text-emerald-600 dark:text-[#00D09C]"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {formatINR(t.net_amount, { showSign: true })}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs dark:border-[#1C212C] dark:bg-[#10131A]">
            <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
              <FileText className="h-4 w-4 shrink-0 text-slate-400" />
              <span>
                ITR-3 non-speculative F&amp;O business format · Digital audit threshold ₹10 Cr
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!isProActive && onRequirePro ? (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRequirePro("Unlock CA Tax Report");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#00B386] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#009e77]"
                >
                  <ProLockBadge compact label="PRO" />
                  <span>Unlock CSV &amp; PDF Export</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleDownloadCaCSV}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/15 dark:text-[#00D09C] dark:hover:bg-[#00D09C]/20"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download CA CSV
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintPdfReport}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print / Save PDF Report
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
