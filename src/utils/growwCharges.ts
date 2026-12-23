import type {
  BrokerFeeProfile,
  BrokerName,
  SegmentType,
  TaxBreakdown,
} from "../types/trading";

export interface GrowwChargesBreakdown extends TaxBreakdown {
  assumedTurnover: number;
}

export function getDefaultFeeProfile(
  brokerName: BrokerName,
  effectiveDate = new Date().toISOString().slice(0, 10),
): BrokerFeeProfile {
  return {
    broker_name: brokerName,
    effective_date: effectiveDate,
    brokerage_per_order: 20,
    stt_rate_pct: 0.075,
    exchange_rate_pct: 0.03503,
    sebi_rate_pct: 0.0001,
    stamp_rate_pct: 0.0015,
    gst_pct: 18,
  };
}

/**
 * Calculates Indian brokerage + 2026 statutory government levies:
 * - Brokerage: ₹20/order (₹40 buy+sell) for F&O / Intraday; 0.05% capped at ₹20/order for Delivery
 * - STT (2026 rates): 0.15% on Options sell premium (~0.075% total turnover),
 *   0.05% on Futures sell (~0.025% total), 0.025% on Equity Intraday sell (~0.0125% total),
 *   0.10% on Equity Delivery buy+sell
 * - Stamp Duty: 0.003% buy side (~0.0015% total) for F&O/Intraday; 0.015% buy side for Delivery
 * - NSE/BSE Exchange Txn + SEBI Turnover Fee (₹10/crore)
 * - 18% GST on (Brokerage + Exchange Txn + SEBI)
 *
 * Accepts an optional per-broker `feeProfile` override (respecting editable effective rates).
 */
export function estimateGrowwCharges(params: {
  segment: string;
  grossPnl: number;
  turnoverOverride?: number;
  marginUsed?: number;
  orderCount?: number;
  isFutures?: boolean;
  feeProfile?: Partial<BrokerFeeProfile> | null;
}): GrowwChargesBreakdown {
  const {
    segment,
    grossPnl,
    turnoverOverride,
    marginUsed,
    orderCount = 2,
    isFutures = false,
    feeProfile,
  } = params;
  const absPnl = Math.abs(grossPnl);

  // Infer realistic turnover if not explicitly provided
  const marginProxy = marginUsed && marginUsed > 0 ? marginUsed * 2.1 : 0;
  const defaultTurnover =
    segment === "Equity Delivery"
      ? Math.max(25_000, marginProxy, absPnl * 14)
      : segment === "Equity Intraday"
      ? Math.max(40_000, marginProxy, absPnl * 18)
      : Math.max(15_000, marginProxy, absPnl * 12);

  const turnover =
    turnoverOverride && turnoverOverride > 0 ? turnoverOverride : defaultTurnover;

  const isOptions =
    segment === "NIFTY F&O" ||
    segment === "BANKNIFTY F&O" ||
    segment === "SENSEX F&O" ||
    segment === "Stock Options";

  const customBrokerage =
    feeProfile &&
    typeof feeProfile.brokerage_per_order === "number" &&
    Number.isFinite(feeProfile.brokerage_per_order) &&
    feeProfile.brokerage_per_order >= 0
      ? feeProfile.brokerage_per_order
      : 20;

  let brokerage = 0;
  let stt = 0;
  let exchangeTxn = 0;
  let stampDuty = 0;

  if (isOptions && !isFutures) {
    // Default ₹20 per executed order (₹40 round-trip)
    brokerage = customBrokerage * Math.max(2, orderCount);
    // 2026 STT: 0.15% on sell-side options premium (~0.075% on total buy+sell turnover)
    const sttRate =
      feeProfile &&
      typeof feeProfile.stt_rate_pct === "number" &&
      Number.isFinite(feeProfile.stt_rate_pct) &&
      feeProfile.stt_rate_pct >= 0
        ? feeProfile.stt_rate_pct / 100
        : 0.00075;
    // NSE/BSE options exchange txn (~0.03503%)
    const exchRate =
      feeProfile &&
      typeof feeProfile.exchange_rate_pct === "number" &&
      Number.isFinite(feeProfile.exchange_rate_pct) &&
      feeProfile.exchange_rate_pct >= 0
        ? feeProfile.exchange_rate_pct / 100
        : 0.0003503;
    // Stamp duty: 0.003% on buy side (~0.0015% of total turnover)
    const stampRate =
      feeProfile &&
      typeof feeProfile.stamp_rate_pct === "number" &&
      Number.isFinite(feeProfile.stamp_rate_pct) &&
      feeProfile.stamp_rate_pct >= 0
        ? feeProfile.stamp_rate_pct / 100
        : 0.000015;

    stt = turnover * sttRate;
    exchangeTxn = turnover * exchRate;
    stampDuty = turnover * stampRate;
  } else if (isFutures) {
    brokerage = customBrokerage * Math.max(2, orderCount);
    // 2026 STT: 0.05% on futures sell side (~0.025% of total turnover)
    stt = turnover * 0.00025;
    exchangeTxn = turnover * 0.0000173;
    stampDuty = turnover * 0.00001;
  } else if (segment === "Equity Intraday") {
    const perSideTurnover = turnover / 2;
    const perOrderFee = Math.min(customBrokerage, perSideTurnover * 0.0005);
    brokerage = perOrderFee * Math.max(2, orderCount);
    // STT: 0.025% on sell side (~0.0125% of total turnover)
    stt = turnover * 0.000125;
    exchangeTxn = turnover * 0.0000307;
    stampDuty = turnover * 0.000015;
  } else {
    const perSideTurnover = turnover / 2;
    const perOrderFee = Math.max(
      Math.min(2, customBrokerage),
      Math.min(customBrokerage, perSideTurnover * 0.0005),
    );
    brokerage = perOrderFee * Math.max(2, orderCount);
    // STT: 0.10% on both buy and sell
    stt = turnover * 0.001;
    exchangeTxn = turnover * 0.0000307;
    stampDuty = turnover * 0.000075;
  }

  const sebiRate =
    feeProfile &&
    typeof feeProfile.sebi_rate_pct === "number" &&
    Number.isFinite(feeProfile.sebi_rate_pct) &&
    feeProfile.sebi_rate_pct >= 0
      ? feeProfile.sebi_rate_pct / 100
      : 0.000001; // ₹10 per crore

  const gstRate =
    feeProfile &&
    typeof feeProfile.gst_pct === "number" &&
    Number.isFinite(feeProfile.gst_pct) &&
    feeProfile.gst_pct >= 0
      ? feeProfile.gst_pct / 100
      : 0.18;

  const sebi = turnover * sebiRate;
  const gst = (brokerage + exchangeTxn + sebi) * gstRate;

  const round2 = (n: number) => Number(n.toFixed(2));
  const govtTaxesTotal = round2(stt + exchangeTxn + sebi + stampDuty + gst);
  const total = round2(brokerage + govtTaxesTotal);

  return {
    brokerage: round2(brokerage),
    stt: round2(stt),
    exchangeTxn: round2(exchangeTxn),
    sebi: round2(sebi),
    stampDuty: round2(stampDuty),
    gst: round2(gst),
    govtTaxesTotal,
    total,
    assumedTurnover: Math.round(turnover),
  };
}

export function isValidSegment(value: string): value is SegmentType {
  return [
    "NIFTY F&O",
    "BANKNIFTY F&O",
    "SENSEX F&O",
    "Stock Options",
    "Equity Intraday",
    "Equity Delivery",
  ].includes(value);
}
