import type { BrokerName } from "../types/trading";

export interface BrokerTheme {
  name: BrokerName;
  hex: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  dotBg: string;
  cardRing: string;
  tagline: string;
}

export const BROKER_THEMES: Record<BrokerName, BrokerTheme> = {
  Groww: {
    name: "Groww",
    hex: "#00D09C",
    badgeBg: "bg-emerald-50 dark:bg-emerald-500/15",
    badgeText: "text-emerald-700 dark:text-emerald-300",
    badgeBorder: "border-emerald-200 dark:border-emerald-500/35",
    dotBg: "bg-emerald-500 dark:bg-emerald-400",
    cardRing: "border-emerald-200 dark:border-emerald-500/35",
    tagline: "Primary F&O & Equity",
  },
  Upstox: {
    name: "Upstox",
    hex: "#9333EA",
    badgeBg: "bg-purple-50 dark:bg-purple-500/15",
    badgeText: "text-purple-700 dark:text-purple-300",
    badgeBorder: "border-purple-200 dark:border-purple-500/35",
    dotBg: "bg-purple-500 dark:bg-purple-400",
    cardRing: "border-slate-200 dark:border-slate-700/60",
    tagline: "Options Desk",
  },
  "Angel One": {
    name: "Angel One",
    hex: "#F97316",
    badgeBg: "bg-orange-50 dark:bg-orange-500/15",
    badgeText: "text-orange-700 dark:text-orange-300",
    badgeBorder: "border-orange-200 dark:border-orange-500/35",
    dotBg: "bg-orange-500 dark:bg-orange-400",
    cardRing: "border-slate-200 dark:border-slate-700/60",
    tagline: "SmartAPI Swing",
  },
  Zerodha: {
    name: "Zerodha",
    hex: "#387ED1",
    badgeBg: "bg-slate-100 dark:bg-slate-800/90",
    badgeText: "text-slate-800 dark:text-slate-100",
    badgeBorder: "border-slate-200 dark:border-slate-600/70",
    dotBg: "bg-blue-500 dark:bg-blue-400",
    cardRing: "border-slate-200 dark:border-slate-700/60",
    tagline: "Kite Equity Core",
  },
};

export function formatINR(
  value: number,
  options: { showSign?: boolean; decimals?: number; compact?: boolean } = {},
): string {
  const { showSign = false, decimals = 2, compact = false } = options;
  const safeVal = Number.isFinite(value) ? value : 0;
  const abs = Math.abs(safeVal);

  if (compact) {
    const sign = safeVal < 0 ? "-" : showSign && safeVal > 0 ? "+" : "";
    if (abs >= 1_00_00_000) {
      return `${sign}₹${(abs / 1_00_00_000).toFixed(2)}Cr`;
    }
    if (abs >= 1_00_000) {
      return `${sign}₹${(abs / 1_00_000).toFixed(2)}L`;
    }
    if (abs >= 1_000) {
      return `${sign}₹${(abs / 1_000).toFixed(1)}k`;
    }
    return `${sign}₹${abs.toFixed(0)}`;
  }

  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(abs);

  if (safeVal < 0) return `-₹${formatted}`;
  if (showSign && safeVal > 0) return `+₹${formatted}`;
  return `₹${formatted}`;
}

export function formatPct(value: number, showSign = true): string {
  const safe = Number.isFinite(value) ? value : 0;
  const sign = showSign && safe > 0 ? "+" : "";
  return `${sign}${safe.toFixed(2)}%`;
}

export function formatDateIN(isoDate: string): string {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function getTodayIST(): string {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

export function getCurrentMonthIST(): string {
  return getTodayIST().slice(0, 7);
}
