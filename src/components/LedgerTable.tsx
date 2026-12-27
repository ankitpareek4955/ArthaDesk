import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownUp,
  Edit2,
  Image as ImageIcon,
  Scale,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  BROKER_ORDER,
  SEGMENTS,
  STRATEGY_PRESETS,
  type BrokerFilter,
  type BrokerName,
  type EnrichedLedgerEntry,
  type EntryType,
} from "../types/trading";
import { BROKER_THEMES, formatDateIN, formatINR, formatPct, getTodayIST } from "../utils/formatters";
import { getEntrySignedImpact } from "../utils/ledgerAnalytics";
import { BrokerBadge } from "./BrokerBadge";
import { ProGateBanner, ProLockBadge } from "./ProLockBadge";

interface LedgerTableProps {
  enrichedEntries: EnrichedLedgerEntry[];
  activeFilter: BrokerFilter;
  availableBrokers?: BrokerName[];
  lockBrokerFilter?: boolean;
  isProActive?: boolean;
  onRequirePro?: (
    triggerFeature?: string,
    triggerDescription?: string,
  ) => void;
  onEditEntry: (entry: EnrichedLedgerEntry) => void;
  onDeleteEntry: (id: string) => void;
  onOpenTaxReport?: () => void;
  externalFilter?: {
    token: number;
    strategy?: string;
    segment?: string;
    search?: string;
  } | null;
}

const ENTRY_BADGES: Record<EntryType, string> = {
  TRADE:
    "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-200",
  DEPOSIT:
    "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300",
  WITHDRAWAL:
    "border-indigo-200 bg-indigo-50/70 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200",
  HOLIDAY:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300",
};

export function LedgerTable({
  enrichedEntries,
  activeFilter,
  availableBrokers,
  lockBrokerFilter = false,
  isProActive = true,
  onRequirePro,
  onEditEntry,
  onDeleteEntry,
  onOpenTaxReport,
  externalFilter = null,
}: LedgerTableProps) {
  const dropdownBrokers = availableBrokers ?? BROKER_ORDER;
  const [search, setSearch] = useState("");
  const [brokerOverride, setBrokerOverride] = useState<string>("SYNC");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [segmentFilter, setSegmentFilter] = useState<string>("ALL");
  const [strategyFilter, setStrategyFilter] = useState<string>("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [newestFirst, setNewestFirst] = useState(true);
  const [lightboxEntry, setLightboxEntry] =
    useState<EnrichedLedgerEntry | null>(null);

  useEffect(() => {
    if (!externalFilter) return;
    setStrategyFilter(externalFilter.strategy ?? "ALL");
    setSegmentFilter(externalFilter.segment ?? "ALL");
    setSearch(externalFilter.search ?? "");
  }, [externalFilter?.token]);

  const { accessibleEntries, archivedCount } = useMemo(() => {
    if (isProActive) {
      return { accessibleEntries: enrichedEntries, archivedCount: 0 };
    }
    const today = new Date(`${getTodayIST()}T00:00:00Z`);
    const cutoff = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    // Non-destructive Free window: keep latest 30 days OR latest 50 entries accessible
    const latest50Ids = new Set(enrichedEntries.slice(-50).map((e) => e.id));
    const visible = enrichedEntries.filter(
      (e) => e.entry_date >= cutoff || latest50Ids.has(e.id),
    );
    return {
      accessibleEntries: visible,
      archivedCount: Math.max(0, enrichedEntries.length - visible.length),
    };
  }, [enrichedEntries, isProActive]);

  const strategyOptions = useMemo(() => {
    const set = new Set<string>(STRATEGY_PRESETS);
    for (const e of accessibleEntries) {
      if (e.strategy?.trim()) set.add(e.strategy.trim());
    }
    return Array.from(set);
  }, [accessibleEntries]);

  const effectiveBrokerFilter = lockBrokerFilter
    ? activeFilter
    : brokerOverride === "SYNC"
    ? activeFilter
    : brokerOverride;

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = accessibleEntries.filter((e) => {
      if (
        effectiveBrokerFilter !== "ALL" &&
        e.broker_name !== effectiveBrokerFilter
      ) {
        return false;
      }
      if (typeFilter !== "ALL" && e.entry_type !== typeFilter) return false;
      if (segmentFilter !== "ALL" && e.segment !== segmentFilter) return false;
      if (strategyFilter === "UNTAGGED") {
        if (e.strategy?.trim()) return false;
      } else if (strategyFilter !== "ALL") {
        if ((e.strategy ?? "").trim() !== strategyFilter) return false;
      }
      if (dateFrom && e.entry_date < dateFrom) return false;
      if (dateTo && e.entry_date > dateTo) return false;
      if (q) {
        const hay = `${e.broker_name} ${e.entry_type} ${e.segment ?? ""} ${e.strategy ?? ""} ${e.notes ?? ""} ${(e.tags ?? []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return newestFirst ? [...list].reverse() : list;
  }, [
    accessibleEntries,
    effectiveBrokerFilter,
    typeFilter,
    segmentFilter,
    strategyFilter,
    dateFrom,
    dateTo,
    search,
    newestFirst,
  ]);

  return (
    <section className="rounded-2xl border border-slate-200/75 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] dark:border-[#1F2937] dark:bg-[#111827]">
      <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 dark:border-slate-700/60">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Running Balance Ledger
            </h2>
            <span className="font-num tabular-nums rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-800 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100">
              {filteredRows.length} / {enrichedEntries.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start">
            {onOpenTaxReport && (
              <button
                type="button"
                onClick={onOpenTaxReport}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25"
              >
                <Scale className="h-3.5 w-3.5" />
                <span>Tax / CA Report</span>
                {!isProActive && <ProLockBadge compact />}
              </button>
            )}
            <button
              type="button"
              onClick={() => setNewestFirst((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              <ArrowDownUp className="h-3.5 w-3.5" />
              {newestFirst ? "Newest First" : "Oldest First"}
            </button>
          </div>
        </div>

        <div
          className={`grid grid-cols-1 gap-2 sm:grid-cols-2 ${
            lockBrokerFilter ? "lg:grid-cols-6" : "lg:grid-cols-7"
          }`}
        >
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search symbol, strategy, note..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-800 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-[#1F2532] dark:bg-[#0B0E14] dark:text-slate-200 dark:placeholder-slate-600 dark:focus:border-[#00D09C]/60"
            />
          </div>

          {!lockBrokerFilter && (
            <select
              value={brokerOverride}
              onChange={(e) => setBrokerOverride(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100 dark:focus:border-emerald-500/60"
            >
              <option value="SYNC">
                Broker: {activeFilter === "ALL" ? "All Brokers" : activeFilter}
              </option>
              <option value="ALL">All Brokers</option>
              {dropdownBrokers.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          )}

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-[#1F2532] dark:bg-[#0B0E14] dark:text-slate-200 dark:focus:border-[#00D09C]/60"
          >
            <option value="ALL">All Types</option>
            <option value="TRADE">TRADE</option>
            <option value="DEPOSIT">DEPOSIT</option>
            <option value="WITHDRAWAL">WITHDRAWAL</option>
            <option value="HOLIDAY">HOLIDAY</option>
          </select>

          <select
            value={segmentFilter}
            onChange={(e) => setSegmentFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-[#1F2532] dark:bg-[#0B0E14] dark:text-slate-200 dark:focus:border-[#00D09C]/60"
          >
            <option value="ALL">All Segments</option>
            {SEGMENTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>

          <select
            value={strategyFilter}
            onChange={(e) => setStrategyFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-[#1F2532] dark:bg-[#0B0E14] dark:text-slate-200 dark:focus:border-[#00D09C]/60"
          >
            <option value="ALL">All Strategies</option>
            <option value="UNTAGGED">Untagged</option>
            {strategyOptions.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              title="From Date"
              className="w-1/2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-[#1F2532] dark:bg-[#0B0E14] dark:text-slate-300 dark:focus:border-[#00D09C]/60"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              title="To Date"
              className="w-1/2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-[#1F2532] dark:bg-[#0B0E14] dark:text-slate-300 dark:focus:border-[#00D09C]/60"
            />
          </div>
        </div>
      </div>

      {!isProActive && archivedCount > 0 && onRequirePro && (
        <div className="mt-3">
          <ProGateBanner
            title={`Free Window Active (${accessibleEntries.length} Recent Entries)`}
            description={`${archivedCount} older archived entries are safely stored in your account. Unlock ArthaDesk Pro to browse, filter, and export your full lifetime history.`}
            onUnlock={() => onRequirePro("Unlock Full History & Analytics")}
          />
        </div>
      )}

      {/* Mobile Groww-Style Stacked Trade Row List (< md) */}
      <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800/80 md:hidden">
        {filteredRows.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-500">
            No ledger entries match the current filters.
          </p>
        ) : (
          filteredRows.map((row) => {
            const impact = getEntrySignedImpact(row);
            const isHoliday = row.entry_type === "HOLIDAY";
            const isCapFlow =
              row.entry_type === "DEPOSIT" || row.entry_type === "WITHDRAWAL";
            const bTheme = BROKER_THEMES[row.broker_name];
            const titleText =
              row.notes?.trim() ||
              row.strategy?.trim() ||
              row.segment?.trim() ||
              row.entry_type;
            const subParts = [
              row.broker_name,
              row.segment || row.entry_type,
              formatDateIN(row.entry_date).replace(/ \d{4}$/, ""),
            ].filter(Boolean);

            return (
              <button
                key={`mob-${row.id}`}
                type="button"
                onClick={() => onEditEntry(row)}
                className="flex min-h-[64px] w-full items-center justify-between gap-3 py-3 text-left transition active:scale-[0.99]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-num text-[11px] font-bold text-white"
                    style={{
                      backgroundColor: isHoliday
                        ? "#D97706"
                        : isCapFlow
                        ? "#6366F1"
                        : bTheme.hex,
                    }}
                  >
                    {isHoliday
                      ? "HL"
                      : isCapFlow
                      ? row.entry_type === "DEPOSIT"
                        ? "IN"
                        : "OU"
                      : row.broker_name.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-semibold leading-snug text-slate-900 dark:text-slate-100">
                      {titleText}
                    </p>
                    <p className="truncate text-[12px] text-slate-500 dark:text-slate-400">
                      {subParts.join(" · ")}
                    </p>
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <p
                    className={`font-num tabular-nums text-[14px] font-bold ${
                      isHoliday
                        ? "text-amber-600 dark:text-amber-400"
                        : isCapFlow
                        ? "text-indigo-600 dark:text-indigo-300"
                        : impact >= 0
                        ? "text-emerald-600 dark:text-[#00D09C]"
                        : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {isHoliday
                      ? "Closed"
                      : formatINR(impact, { showSign: true, decimals: 0 })}
                  </p>
                  {row.charges > 0 && (
                    <p className="font-num tabular-nums text-[11px] text-amber-700 dark:text-amber-300/90">
                      Fee -{formatINR(row.charges, { decimals: 0 })}
                    </p>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Full Multi-Column Table (Desktop >= md) */}
      <div className="mt-3 hidden max-h-[560px] overflow-auto md:block">
        <table className="w-full min-w-[1160px] border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-white dark:bg-[#111827]">
            <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-700/70 dark:text-slate-400">
              <th className="py-2.5 pr-3">Date</th>
              <th className="px-2.5 py-2.5">Broker</th>
              <th className="px-2.5 py-2.5">Type</th>
              <th className="px-2.5 py-2.5">Strategy</th>
              <th className="px-2.5 py-2.5">Segment / Note</th>
              <th className="px-2.5 py-2.5 text-right">Margin Used</th>
              <th className="px-2.5 py-2.5 text-right">Gross</th>
              <th className="px-2.5 py-2.5 text-right">Taxes &amp; Charges</th>
              <th className="px-2.5 py-2.5 text-right">Net Won (After Tax)</th>
              <th className="px-2.5 py-2.5 text-right">ROI %</th>
              <th className="px-2.5 py-2.5 text-right">Broker Bal</th>
              <th className="px-2.5 py-2.5 text-right">Combined Bal</th>
              <th className="py-2.5 pl-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#171B24]">
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={13} className="py-10 text-center text-slate-500">
                  No ledger entries match the current filters.
                </td>
              </tr>
            ) : (
              filteredRows.map((row) => {
                const impact = getEntrySignedImpact(row);
                const isHoliday = row.entry_type === "HOLIDAY";
                const isTrade = row.entry_type === "TRADE";
                const isCapFlow =
                  row.entry_type === "DEPOSIT" ||
                  row.entry_type === "WITHDRAWAL";

                return (
                  <tr
                    key={row.id}
                    className="group transition hover:bg-slate-50 dark:hover:bg-[#141822]"
                  >
                    <td className="font-num whitespace-nowrap py-2.5 pr-3 text-slate-700 dark:text-slate-300">
                      {formatDateIN(row.entry_date)}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5">
                      {isHoliday ? (
                        <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300/80">
                          NSE / BSE
                        </span>
                      ) : (
                        <BrokerBadge broker={row.broker_name} />
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5">
                      <span
                        className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          ENTRY_BADGES[row.entry_type]
                        }`}
                      >
                        {row.entry_type}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2.5">
                      {row.strategy ? (
                        <span className="inline-block rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-800 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100">
                          {row.strategy}
                        </span>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-600">
                          —
                        </span>
                      )}
                    </td>
                    <td className="max-w-[240px] px-2.5 py-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {row.segment && (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-[#181D27] dark:text-slate-300">
                            {row.segment}
                          </span>
                        )}
                        {row.is_expiry_day && isTrade && (
                          <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                            Expiry
                          </span>
                        )}
                        {row.mistake_tag && isTrade && (
                          <span
                            className={`rounded border px-1.5 py-0.5 text-[9px] font-semibold ${
                              row.mistake_tag === "Followed Plan"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                                : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
                            }`}
                          >
                            {row.mistake_tag}
                          </span>
                        )}
                        <span className="truncate text-slate-800 dark:text-slate-200">
                          {row.notes || "—"}
                        </span>
                        {row.chart_image && (
                          <button
                            type="button"
                            onClick={() => setLightboxEntry(row)}
                            title="View attached chart setup screenshot"
                            className="inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 transition hover:bg-indigo-100 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
                          >
                            <ImageIcon className="h-3 w-3" />
                            <span>Chart</span>
                          </button>
                        )}
                      </div>
                      {row.tags && row.tags.length > 0 && (
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {row.tags.map((tag) => (
                            <span
                              key={tag}
                              className="text-[10px] text-slate-400 dark:text-slate-500"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="font-num whitespace-nowrap px-2.5 py-2.5 text-right text-slate-700 dark:text-slate-300">
                      {isTrade && row.margin_used > 0
                        ? formatINR(row.margin_used, { decimals: 0 })
                        : "—"}
                    </td>
                    <td className="font-num whitespace-nowrap px-2.5 py-2.5 text-right text-slate-700 dark:text-slate-300">
                      {isHoliday
                        ? "—"
                        : formatINR(row.gross_amount, {
                            showSign: isTrade,
                          })}
                    </td>
                    <td className="font-num whitespace-nowrap px-2.5 py-2.5 text-right text-amber-700 dark:text-amber-300/90">
                      {row.charges > 0 ? `-${formatINR(row.charges)}` : "—"}
                    </td>
                    <td
                      className={`font-num whitespace-nowrap px-2.5 py-2.5 text-right font-semibold ${
                        isHoliday
                          ? "text-amber-600 dark:text-amber-400"
                          : isCapFlow
                          ? "text-indigo-600 dark:text-indigo-300"
                          : impact >= 0
                          ? "text-emerald-600 dark:text-[#00D09C]"
                          : "text-red-600 dark:text-red-400"
                      }`}
                    >
                      {isHoliday
                        ? "Closed"
                        : formatINR(impact, { showSign: true })}
                    </td>
                    <td
                      className={`font-num whitespace-nowrap px-2.5 py-2.5 text-right font-semibold ${
                        row.trade_roi_pct === null
                          ? "text-slate-400 dark:text-slate-600"
                          : row.trade_roi_pct >= 0
                          ? "text-emerald-600 dark:text-[#00D09C]"
                          : "text-red-600 dark:text-red-400"
                      }`}
                    >
                      {row.trade_roi_pct !== null
                        ? formatPct(row.trade_roi_pct)
                        : "—"}
                    </td>
                    <td className="font-num whitespace-nowrap px-2.5 py-2.5 text-right text-slate-700 dark:text-slate-200">
                      {isHoliday
                        ? "—"
                        : formatINR(row.broker_running_balance)}
                    </td>
                    <td className="font-num whitespace-nowrap px-2.5 py-2.5 text-right font-semibold text-slate-900 dark:text-white">
                      {formatINR(row.combined_total_balance)}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pl-2.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditEntry(row)}
                          className="rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-emerald-600 dark:text-slate-500 dark:hover:bg-[#1B202C] dark:hover:text-[#00D09C]"
                          title="Edit entry"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteEntry(row.id)}
                          className="rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-red-600 dark:text-slate-500 dark:hover:bg-[#1B202C] dark:hover:text-red-400"
                          title="Delete entry"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Trade Chart Screenshot Full-Screen Lightbox */}
      {lightboxEntry && lightboxEntry.chart_image && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setLightboxEntry(null)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#1E2430] dark:bg-[#0B0E14]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 dark:border-[#1A1F29]">
              <div className="flex flex-wrap items-center gap-2">
                <BrokerBadge broker={lightboxEntry.broker_name} />
                <span className="font-num text-xs text-slate-500">
                  {formatDateIN(lightboxEntry.entry_date)}
                </span>
                {lightboxEntry.strategy && (
                  <span className="rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-300">
                    {lightboxEntry.strategy}
                  </span>
                )}
                {lightboxEntry.mistake_tag && (
                  <span
                    className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                      lightboxEntry.mistake_tag === "Followed Plan"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#00D09C]"
                        : "border-red-200 bg-red-50 text-red-700 dark:border-red-500/35 dark:bg-red-500/10 dark:text-red-300"
                    }`}
                  >
                    {lightboxEntry.mistake_tag}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLightboxEntry(null)}
                className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-500 hover:text-slate-900 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-400 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-auto bg-[#06080C] p-4">
              <img
                src={lightboxEntry.chart_image}
                alt={lightboxEntry.notes || "Trade setup chart"}
                className="mx-auto max-h-[65vh] rounded-lg object-contain"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs dark:border-[#1A1F29] dark:bg-[#10131A]">
              <div className="text-slate-600 dark:text-slate-300">
                {lightboxEntry.notes || lightboxEntry.segment}
              </div>
              <div className="font-num flex flex-wrap items-center gap-4">
                <span>
                  Margin:{" "}
                  <strong>
                    {lightboxEntry.margin_used > 0
                      ? formatINR(lightboxEntry.margin_used, { decimals: 0 })
                      : "—"}
                  </strong>
                </span>
                <span className="text-amber-700 dark:text-amber-300">
                  Charges: -{formatINR(lightboxEntry.charges)}
                </span>
                <span
                  className={`font-bold ${
                    lightboxEntry.net_amount >= 0
                      ? "text-emerald-600 dark:text-[#00D09C]"
                      : "text-red-600 dark:text-red-400"
                  }`}
                >
                  Net Won:{" "}
                  {formatINR(lightboxEntry.net_amount, { showSign: true })}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
