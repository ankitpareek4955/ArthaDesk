export type BrokerName = "Groww" | "Upstox" | "Angel One" | "Zerodha";

export type BrokerFilter = "ALL" | BrokerName;

export type BoardTimeframe = "overall" | "monthly" | "weekly";

export type EntryType = "TRADE" | "DEPOSIT" | "WITHDRAWAL" | "HOLIDAY";

export type SegmentType =
  | "NIFTY F&O"
  | "BANKNIFTY F&O"
  | "SENSEX F&O"
  | "Stock Options"
  | "Equity Intraday"
  | "Equity Delivery";

export const BROKER_ORDER: BrokerName[] = [
  "Groww",
  "Upstox",
  "Angel One",
  "Zerodha",
];

export const SEGMENTS: SegmentType[] = [
  "NIFTY F&O",
  "BANKNIFTY F&O",
  "SENSEX F&O",
  "Stock Options",
  "Equity Intraday",
  "Equity Delivery",
];

export const STRATEGY_PRESETS = [
  "ORB Breakout",
  "VWAP Rejection",
  "EMA Crossover",
  "Support / Resistance",
  "Expiry Gamma / Straddle",
  "Momentum Scalp",
  "Trend Continuation",
] as const;

export const MISTAKE_TAGS = [
  "Followed Plan",
  "FOMO",
  "Overtrading",
  "Revenge Trade",
  "Early Exit",
  "No Stop-Loss",
  "Averaging Loser",
] as const;

export type MistakeTag = (typeof MISTAKE_TAGS)[number];

export interface RiskRulesConfig {
  enabled: boolean;
  maxDailyLoss: number;
  maxTradesPerDay: number;
}

export interface TaxBreakdown {
  brokerage: number;
  stt: number;
  exchangeTxn: number;
  sebi: number;
  stampDuty: number;
  gst: number;
  govtTaxesTotal: number;
  total: number;
  assumedTurnover?: number;
  govt_taxes?: number;
  buy_avg?: number;
  sell_avg?: number;
  qty?: number;
  lot_size?: number;
}

export interface BrokerAccount {
  id: string;
  user_id: string;
  broker_name: BrokerName;
  is_primary: boolean;
  initial_capital: number;
  margin_utilized: number;
  created_at: string;
}

export interface LedgerEntry {
  id: string;
  user_id: string;
  broker_id: string;
  entry_date: string; // YYYY-MM-DD
  entry_type: EntryType;
  segment: string | null;
  gross_amount: number;
  charges: number;
  net_amount: number;
  margin_used?: number;
  strategy?: string | null;
  mistake_tag?: string | null;
  is_expiry_day?: boolean;
  chart_image?: string | null;
  tax_breakdown?: TaxBreakdown | null;
  notes: string | null;
  tags: string[];
  external_ref?: string | null;
  created_at: string;
}

export interface EnrichedLedgerEntry extends LedgerEntry {
  broker_name: BrokerName;
  margin_used: number;
  strategy: string | null;
  mistake_tag: string | null;
  is_expiry_day: boolean;
  chart_image?: string | null;
  trade_roi_pct: number | null;
  broker_running_balance: number;
  combined_total_balance: number;
}

export interface BrokerStats {
  broker: BrokerAccount;
  depositedCapital: number;
  withdrawals: number;
  netCapital: number;
  grossPnl: number;
  totalCharges: number;
  netPnl: number;
  currentBalance: number;
  marginUtilized: number;
  availableCash: number;
  roiPct: number;
  winDays: number;
  lossDays: number;
  tradingDays: number;
  winRatePct: number;
  avgWin: number;
  avgLoss: number;
  tradeCount: number;
  todayNetPnl: number;
}

export interface KpiSummary {
  currentTotalBalance: number;
  tradingCapital: number;
  availableFreeCash: number;
  netDepositedCapital: number;
  totalDeposits: number;
  totalWithdrawals: number;
  totalMarginUsed: number;
  avgMarginPerTrade: number;
  returnOnMarginPct: number;
  grossTradingPnl: number;
  totalCharges: number;
  netTradingPnl: number;
  roiPct: number;
  winDays: number;
  lossDays: number;
  tradingDays: number;
  winRatePct: number;
  avgWin: number;
  avgLoss: number;
  todayNetPnl: number;
  tradeCount: number;
}

export interface DailyCellSummary {
  date: string;
  netPnl: number;
  grossPnl: number;
  charges: number;
  tradeCount: number;
  deposits: number;
  withdrawals: number;
  hasCapitalFlow: boolean;
  isHoliday: boolean;
  holidayName: string | null;
  entries: EnrichedLedgerEntry[];
}

export interface EquityCurvePoint {
  date: string;
  label: string;
  Combined: number;
  Groww: number;
  Upstox: number;
  "Angel One": number;
  Zerodha: number;
  netTradingCum: number;
}

export interface MonthlyPnlPoint {
  monthKey: string; // YYYY-MM
  label: string; // e.g., Oct 26
  netPnl: number;
  grossPnl: number;
  charges: number;
  trades: number;
}

export interface SegmentContributionPoint {
  segment: string;
  netPnl: number;
  grossPnl: number;
  charges: number;
  trades: number;
  winTrades: number;
  lossTrades: number;
  winRatePct: number;
}

export interface StrategyPerformancePoint {
  strategy: string;
  trades: number;
  winTrades: number;
  lossTrades: number;
  winRatePct: number;
  totalMarginUsed: number;
  grossPnl: number;
  totalCharges: number;
  netWonAfterTax: number;
  roiPct: number;
}

export interface MistakeCostPoint {
  mistakeTag: string;
  trades: number;
  grossPnl: number;
  totalCharges: number;
  netPnl: number;
}

export interface ExpiryComparisonBucket {
  label: string;
  isExpiry: boolean;
  trades: number;
  winTrades: number;
  lossTrades: number;
  winRatePct: number;
  chargesPaid: number;
  netWonAfterTaxes: number;
}

export interface ParsedImportRow {
  entry_date: string;
  broker_name: BrokerName;
  entry_type: EntryType;
  segment: SegmentType;
  symbol?: string;
  buy_avg?: number;
  sell_avg?: number;
  buy_value?: number;
  sell_value?: number;
  quantity?: number;
  gross_amount: number;
  charges: number;
  net_amount: number;
  margin_used: number;
  strategy: string;
  mistake_tag: string;
  is_expiry_day: boolean;
  tax_breakdown?: TaxBreakdown | null;
  notes: string;
  tags: string[];
  external_ref: string;
  isDuplicate?: boolean;
}

export type MarketRegime = "Trending" | "Sideways" | "Volatile" | "Expiry Day";

export type StrategyCategory =
  | "Option Buying"
  | "Option Selling"
  | "Scalping"
  | "Swing / Equity";

export interface BotStrategy {
  id: string;
  user_id: string;
  name: string;
  category: StrategyCategory | string;
  market_regime: MarketRegime;
  instruments: string[];
  timeframe: string;
  entry_rules: string;
  sl_target_rules: string;
  avoid_conditions: string;
  is_active: boolean;
  created_at: string;
}

export type NewBotStrategyInput = Omit<
  BotStrategy,
  "id" | "user_id" | "created_at"
>;

export type ArthaChatProvider = "gemini" | "groq";

export type ArthaChatLanguage = "Hinglish" | "English";

export interface ArthaChatSettings {
  provider: ArthaChatProvider;
  apiKey: string;
  language: ArthaChatLanguage;
  maxDailyLoss: number;
  maxTradesPerDay: number;
}

export interface ArthaChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  engineUsed?: string;
  timestamp: string;
}

export interface BrokerFeeProfile {
  broker_name: BrokerName;
  effective_date: string; // YYYY-MM-DD
  brokerage_per_order: number;
  stt_rate_pct: number; // % of total buy+sell turnover (default 0.075 for 2026 options)
  exchange_rate_pct: number; // % of total turnover (default 0.03503 for options)
  sebi_rate_pct: number; // % of total turnover (default 0.0001 = ₹10/crore)
  stamp_rate_pct: number; // % of total turnover (default 0.0015 for F&O/Intraday)
  gst_pct: number; // % on (brokerage + exchange + sebi), default 18
}

export interface ImportColumnMapping {
  symbolCol: number;
  dateCol: number;
  sideCol: number;
  qtyCol: number;
  buyAvgCol: number;
  sellAvgCol: number;
  buyValCol: number;
  sellValCol: number;
  grossPnlCol: number;
  chargesCol: number;
  orderIdCol: number;
  segmentCol: number;
}
