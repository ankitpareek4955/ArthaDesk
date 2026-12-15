import type { SegmentType } from "../types/trading";

export interface GrowwChargesBreakdown {
  brokerage: number;
  stt: number;
  exchangeTxn: number;
  sebi: number;
  stampDuty: number;
  gst: number;
  total: number;
  assumedTurnover: number;
}

/**
 * Estimates Groww brokerage + Indian statutory levies (STT, Exchange Txn, SEBI, Stamp Duty, 18% GST)
 * so manual trade entries align closely with the contract note.
 */
export function estimateGrowwCharges(params: {
  segment: string;
  grossPnl: number;
  turnoverOverride?: number;
  orderCount?: number;
}): GrowwChargesBreakdown {
  const { segment, grossPnl, turnoverOverride, orderCount = 2 } = params;
  const absPnl = Math.abs(grossPnl);

  // If user does not provide turnover, infer a realistic Indian F&O / Equity turnover proxy
  const defaultTurnover =
    segment === "Equity Delivery"
      ? Math.max(25_000, absPnl * 14)
      : segment === "Equity Intraday"
      ? Math.max(40_000, absPnl * 18)
      : Math.max(35_000, absPnl * 10);

  const turnover =
    turnoverOverride && turnoverOverride > 0 ? turnoverOverride : defaultTurnover;

  const isOptions =
    segment === "NIFTY F&O" ||
    segment === "BANKNIFTY F&O" ||
    segment === "SENSEX F&O" ||
    segment === "Stock Options";

  let brokerage = 0;
  let stt = 0;
  let exchangeTxn = 0;
  let stampDuty = 0;

  if (isOptions) {
    // Groww flat ₹20 per executed order (2 orders = ₹40 round-trip)
    brokerage = 20 * Math.max(2, orderCount);
    // STT on option sell premium (~0.1% on sell side -> ~0.05% on total turnover)
    stt = turnover * 0.0005;
    // NSE/BSE option txn charges (~0.03503%)
    exchangeTxn = turnover * 0.0003503;
    // Stamp duty on buy side (0.003% -> ~0.0015% of total turnover)
    stampDuty = turnover * 0.000015;
  } else if (segment === "Equity Intraday") {
    // Lower of ₹20 or 0.05% per order
    const perSideTurnover = turnover / 2;
    const perOrderFee = Math.min(20, perSideTurnover * 0.0005);
    brokerage = perOrderFee * Math.max(2, orderCount);
    // STT 0.025% on sell side -> 0.0125% on total turnover
    stt = turnover * 0.000125;
    exchangeTxn = turnover * 0.0000307;
    stampDuty = turnover * 0.000015;
  } else {
    // Equity Delivery (Groww charges 0.05% capped at ₹20 per order, min ₹2)
    const perSideTurnover = turnover / 2;
    const perOrderFee = Math.max(2, Math.min(20, perSideTurnover * 0.0005));
    brokerage = perOrderFee * Math.max(2, orderCount);
    // STT 0.1% on both buy and sell
    stt = turnover * 0.001;
    exchangeTxn = turnover * 0.0000307;
    stampDuty = turnover * 0.000075;
  }

  const sebi = turnover * 0.000001; // ₹10 per crore
  const gst = (brokerage + exchangeTxn + sebi) * 0.18;

  const round2 = (n: number) => Number(n.toFixed(2));
  const total = round2(brokerage + stt + exchangeTxn + sebi + stampDuty + gst);

  return {
    brokerage: round2(brokerage),
    stt: round2(stt),
    exchangeTxn: round2(exchangeTxn),
    sebi: round2(sebi),
    stampDuty: round2(stampDuty),
    gst: round2(gst),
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
