import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownUp,
  ArrowRight,
  BarChart3,
  Briefcase,
  Calculator,
  Calendar,
  FileSpreadsheet,
  ListOrdered,
  Moon,
  Plus,
  Search,
  ShieldAlert,
  Sun,
  X,
  Zap,
} from "lucide-react";
import type {
  BrokerFilter,
  BrokerName,
  BrokerStats,
  EnrichedLedgerEntry,
} from "../types/trading";
import { BROKER_THEMES, formatDateIN, formatINR } from "../utils/formatters";

interface CommandItem {
  id: string;
  group: "Actions" | "Navigate" | "Brokers" | "Trades";
  title: string;
  subtitle: string;
  rightText?: string;
  rightTone?: "profit" | "loss" | "neutral";
  dotClass?: string;
  icon: "log" | "sync" | "capital" | "calc" | "risk" | "tax" | "theme" | "view" | "broker" | "trade";
  onSelect: () => void;
}

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  entries: EnrichedLedgerEntry[];
  brokerStats: BrokerStats[];
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenQuickTrade: () => void;
  onOpenSync: () => void;
  onOpenCapital: () => void;
  onOpenLotCalc: () => void;
  onOpenRiskRules: () => void;
  onOpenTaxReport: () => void;
  onFilterBroker: (filter: BrokerFilter) => void;
  onOpenBrokerFocus: (broker: BrokerName) => void;
  onNavigateSection: (
    target: "OVERVIEW" | "CALENDAR" | "ANALYTICS" | "LEDGER",
    anchorId: string,
  ) => void;
  onEditEntry: (entry: EnrichedLedgerEntry) => void;
}

export function CommandPaletteModal({
  isOpen,
  onClose,
  entries,
  brokerStats,
  isDark,
  onToggleTheme,
  onOpenQuickTrade,
  onOpenSync,
  onOpenCapital,
  onOpenLotCalc,
  onOpenRiskRules,
  onOpenTaxReport,
  onFilterBroker,
  onOpenBrokerFocus,
  onNavigateSection,
  onEditEntry,
}: CommandPaletteModalProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setQuery("");
      setSelectedIndex(0);
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleAndroidBack = (evt: Event) => {
      evt.preventDefault();
      onClose();
    };
    window.addEventListener("arthadesk:android-back", handleAndroidBack);
    return () => {
      window.removeEventListener("arthadesk:android-back", handleAndroidBack);
    };
  }, [isOpen, onClose]);

  const items = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();

    const quickActions: CommandItem[] = [
      {
        id: "act-log",
        group: "Actions",
        title: "Log New Trade",
        subtitle: "Record F&O or equity entry with tax breakdown",
        icon: "log",
        onSelect: onOpenQuickTrade,
      },
      {
        id: "act-sync",
        group: "Actions",
        title: "Sync Brokers (Free)",
        subtitle: "Import Excel/CSV, OCR Screenshot, or 10s snapshot",
        icon: "sync",
        onSelect: onOpenSync,
      },
      {
        id: "act-capital",
        group: "Actions",
        title: "Add Deposit / Withdrawal",
        subtitle: "Update broker capital flows without distorting ROI",
        icon: "capital",
        onSelect: onOpenCapital,
      },
      {
        id: "act-calc",
        group: "Actions",
        title: "Lot Size & Risk Calculator",
        subtitle: "Pre-trade position sizing & Indian charges breakeven",
        icon: "calc",
        onSelect: onOpenLotCalc,
      },
      {
        id: "act-risk",
        group: "Actions",
        title: "Risk Rules & Kill-Switch",
        subtitle: "Configure max daily loss and trade count guardrails",
        icon: "risk",
        onSelect: onOpenRiskRules,
      },
      {
        id: "act-tax",
        group: "Actions",
        title: "Export CA Tax / Turnover Report",
        subtitle: "Download ITR-3 financial year statement",
        icon: "tax",
        onSelect: onOpenTaxReport,
      },
      {
        id: "act-theme",
        group: "Actions",
        title: isDark ? "Switch to Light Mode" : "Switch to Dark Mode",
        subtitle: "Toggle theme across desk & charts",
        icon: "theme",
        onSelect: onToggleTheme,
      },
    ];

    const navItems: CommandItem[] = [
      {
        id: "nav-overview",
        group: "Navigate",
        title: "Jump to Overview",
        subtitle: "KPI command metrics & desk summary",
        icon: "view",
        onSelect: () => onNavigateSection("OVERVIEW", "section-overview"),
      },
      {
        id: "nav-calendar",
        group: "Navigate",
        title: "Jump to Day-Wise Calendar",
        subtitle: "Daily P&L heatmap & NSE/BSE holidays",
        icon: "view",
        onSelect: () => onNavigateSection("CALENDAR", "section-calendar"),
      },
      {
        id: "nav-analytics",
        group: "Navigate",
        title: "Jump to Performance Analytics",
        subtitle: "Strategy win rates, mistake cost & ML tilt risk",
        icon: "view",
        onSelect: () => onNavigateSection("ANALYTICS", "section-analytics"),
      },
      {
        id: "nav-ledger",
        group: "Navigate",
        title: "Jump to Running Ledger",
        subtitle: "Full searchable transaction ledger",
        icon: "view",
        onSelect: () => onNavigateSection("LEDGER", "section-ledger"),
      },
    ];

    const brokerItems: CommandItem[] = [
      {
        id: "brk-all",
        group: "Brokers",
        title: "Filter: All Brokers Combined",
        subtitle: "Aggregate capital & P&L across active accounts",
        icon: "broker",
        onSelect: () => onFilterBroker("ALL"),
      },
      ...brokerStats.map((s) => ({
        id: `brk-${s.broker.broker_name}`,
        group: "Brokers" as const,
        title: `${s.broker.broker_name} Workspace`,
        subtitle: `${s.tradeCount} trade${s.tradeCount === 1 ? "" : "s"} · ${s.winRatePct.toFixed(0)}% win days`,
        rightText: formatINR(s.currentBalance),
        rightTone: "neutral" as const,
        dotClass: BROKER_THEMES[s.broker.broker_name].dotBg,
        icon: "broker" as const,
        onSelect: () => onOpenBrokerFocus(s.broker.broker_name),
      })),
    ];

    const matchingTrades: CommandItem[] = entries
      .filter((entry) => {
        if (!q) return entry.entry_type === "TRADE";
        const hay = `${entry.segment ?? ""} ${entry.broker_name} ${entry.strategy ?? ""} ${entry.mistake_tag ?? ""} ${entry.notes ?? ""} ${entry.entry_date}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, q ? 8 : 4)
      .map((entry) => {
        const net = entry.net_amount;
        const primaryTitle =
          entry.notes?.split("·")[0]?.trim() ||
          entry.segment ||
          entry.entry_type;
        return {
          id: `tr-${entry.id}`,
          group: "Trades" as const,
          title: primaryTitle,
          subtitle: `${entry.broker_name} · ${formatDateIN(entry.entry_date)}${
            entry.strategy ? ` · ${entry.strategy}` : ""
          }`,
          rightText: formatINR(net, { showSign: true }),
          rightTone: net > 0 ? "profit" : net < 0 ? "loss" : "neutral",
          dotClass: BROKER_THEMES[entry.broker_name].dotBg,
          icon: "trade" as const,
          onSelect: () => onEditEntry(entry),
        };
      });

    const pool = [...matchingTrades, ...brokerItems, ...quickActions, ...navItems];
    if (!q) {
      return [
        ...quickActions.slice(0, 4),
        ...brokerItems.slice(0, 5),
        ...matchingTrades.slice(0, 3),
      ];
    }
    return pool.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q),
    );
  }, [
    brokerStats,
    entries,
    isDark,
    onEditEntry,
    onFilterBroker,
    onNavigateSection,
    onOpenBrokerFocus,
    onOpenCapital,
    onOpenLotCalc,
    onOpenQuickTrade,
    onOpenRiskRules,
    onOpenSync,
    onOpenTaxReport,
    onToggleTheme,
    query,
  ]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!isOpen) return null;

  const renderIcon = (item: CommandItem) => {
    switch (item.icon) {
      case "log":
        return <Plus className="h-4 w-4 text-[#00B386]" />;
      case "sync":
        return <Zap className="h-4 w-4 text-[#00B386]" />;
      case "capital":
        return <ArrowDownUp className="h-4 w-4 text-indigo-500" />;
      case "calc":
        return <Calculator className="h-4 w-4 text-[#00B386]" />;
      case "risk":
        return <ShieldAlert className="h-4 w-4 text-[#EB5B3C]" />;
      case "tax":
        return <FileSpreadsheet className="h-4 w-4 text-slate-500 dark:text-slate-300" />;
      case "theme":
        return isDark ? (
          <Sun className="h-4 w-4 text-amber-400" />
        ) : (
          <Moon className="h-4 w-4 text-slate-700" />
        );
      case "broker":
        return item.dotClass ? (
          <span className={`h-2.5 w-2.5 rounded-full ${item.dotClass}`} />
        ) : (
          <Briefcase className="h-4 w-4 text-slate-500" />
        );
      case "trade":
        return <ListOrdered className="h-4 w-4 text-slate-500 dark:text-slate-300" />;
      default:
        return item.id.includes("calendar") ? (
          <Calendar className="h-4 w-4 text-slate-500" />
        ) : (
          <BarChart3 className="h-4 w-4 text-slate-500" />
        );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-3 pt-16 backdrop-blur-[2px] sm:pt-24"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search trades, brokers, and quick commands"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            setSelectedIndex((prev) =>
              items.length === 0 ? 0 : (prev + 1) % items.length,
            );
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setSelectedIndex((prev) =>
              items.length === 0
                ? 0
                : (prev - 1 + items.length) % items.length,
            );
          } else if (e.key === "Enter" && items[selectedIndex]) {
            e.preventDefault();
            const chosen = items[selectedIndex];
            onClose();
            chosen.onSelect();
          }
        }}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl transition-all duration-150 dark:border-white/[0.1] dark:bg-[#151B23]"
      >
        {/* Search Input Row */}
        <div className="flex items-center gap-3 border-b border-[#E5E7EB] px-4 py-3 dark:border-white/[0.08]">
          <Search className="h-4 w-4 shrink-0 text-[#6B7280] dark:text-[#8B949E]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search trades, symbols, Groww, Upstox, or commands..."
            className="w-full bg-transparent text-base text-[#111827] placeholder:text-[#6B7280] focus:outline-none dark:text-slate-100 dark:placeholder:text-[#8B949E] sm:text-sm"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F7F9FB] hover:text-[#111827] dark:text-[#8B949E] dark:hover:bg-white/[0.06] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[60vh] overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-[#6B7280] dark:text-[#8B949E]">
              No matching trades, brokers, or actions found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <div className="space-y-1">
              {items.map((item, idx) => {
                const active = idx === selectedIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => {
                      onClose();
                      item.onSelect();
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                      active
                        ? "bg-[#F7F9FB] dark:bg-white/[0.06]"
                        : "hover:bg-[#F7F9FB]/70 dark:hover:bg-white/[0.04]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white dark:border-white/[0.08] dark:bg-[#0D1117]">
                        {renderIcon(item)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold text-[#111827] dark:text-slate-100">
                            {item.title}
                          </span>
                          <span className="rounded bg-[#F7F9FB] px-1.5 py-0.5 text-[10px] font-medium text-[#6B7280] dark:bg-white/[0.05] dark:text-[#8B949E]">
                            {item.group}
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-[#6B7280] dark:text-[#8B949E]">
                          {item.subtitle}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {item.rightText && (
                        <span
                          className={`font-num tabular-nums text-xs font-semibold ${
                            item.rightTone === "profit"
                              ? "text-[#00B386]"
                              : item.rightTone === "loss"
                              ? "text-[#EB5B3C] dark:text-[#F26D5B]"
                              : "text-[#111827] dark:text-slate-200"
                          }`}
                        >
                          {item.rightText}
                        </span>
                      )}
                      <ArrowRight
                        className={`h-3.5 w-3.5 text-[#6B7280] transition-opacity dark:text-[#8B949E] ${
                          active ? "opacity-100" : "opacity-0"
                        }`}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="hidden items-center justify-between border-t border-[#E5E7EB] bg-[#F7F9FB] px-4 py-2 text-[11px] text-[#6B7280] dark:border-white/[0.08] dark:bg-[#0D1117] dark:text-[#8B949E] sm:flex">
          <span>Use ↑ ↓ to navigate · Enter to run</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
}
