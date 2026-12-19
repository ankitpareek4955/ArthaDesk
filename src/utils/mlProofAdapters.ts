import type { EnrichedLedgerEntry, RiskRulesConfig } from "../types/trading";
import type {
  AnchorTradePayload,
  TiltFeaturesPayload,
} from "../services/mlAndProofClient";

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

export const TILT_FEATURE_BOUNDS = {
  loss_streak: { min: 0, max: 50, fallback: 0 },
  minutes_since_last_loss: { min: 0, max: 10080, fallback: 180 },
  lot_size_ratio: { min: 0, max: 20, fallback: 1 },
  daily_max_loss_used_pct: { min: 0, max: 1000, fallback: 0 },
  trades_today_ratio: { min: 0, max: 20, fallback: 0 },
  hour_ist: { min: 0, max: 24, fallback: 11 },
} as const;

function sanitizeBoundedNumber(
  val: unknown,
  bounds: { min: number; max: number; fallback: number },
  decimals = 2,
): number {
  const n = typeof val === "number" ? val : Number(val);
  if (!Number.isFinite(n)) return bounds.fallback;
  const clamped = Math.min(bounds.max, Math.max(bounds.min, n));
  const factor = 10 ** decimals;
  const rounded = Math.round(clamped * factor) / factor;
  return Math.min(bounds.max, Math.max(bounds.min, rounded));
}

export function sanitizeTiltFeatures(
  raw: Partial<TiltFeaturesPayload>,
): TiltFeaturesPayload {
  return {
    loss_streak: sanitizeBoundedNumber(raw.loss_streak, TILT_FEATURE_BOUNDS.loss_streak, 0),
    minutes_since_last_loss: sanitizeBoundedNumber(
      raw.minutes_since_last_loss,
      TILT_FEATURE_BOUNDS.minutes_since_last_loss,
      1,
    ),
    lot_size_ratio: sanitizeBoundedNumber(
      raw.lot_size_ratio,
      TILT_FEATURE_BOUNDS.lot_size_ratio,
      2,
    ),
    daily_max_loss_used_pct: sanitizeBoundedNumber(
      raw.daily_max_loss_used_pct,
      TILT_FEATURE_BOUNDS.daily_max_loss_used_pct,
      1,
    ),
    trades_today_ratio: sanitizeBoundedNumber(
      raw.trades_today_ratio,
      TILT_FEATURE_BOUNDS.trades_today_ratio,
      2,
    ),
    hour_ist: sanitizeBoundedNumber(raw.hour_ist, TILT_FEATURE_BOUNDS.hour_ist, 0),
  };
}

function sanitizeVectorRow(row: number[]): number[] | null {
  if (!Array.isArray(row) || row.length !== 6) return null;
  if (!row.every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  return [
    sanitizeBoundedNumber(row[0], TILT_FEATURE_BOUNDS.loss_streak, 0),
    sanitizeBoundedNumber(row[1], TILT_FEATURE_BOUNDS.minutes_since_last_loss, 1),
    sanitizeBoundedNumber(row[2], TILT_FEATURE_BOUNDS.lot_size_ratio, 2),
    sanitizeBoundedNumber(row[3], TILT_FEATURE_BOUNDS.daily_max_loss_used_pct, 1),
    sanitizeBoundedNumber(row[4], TILT_FEATURE_BOUNDS.trades_today_ratio, 2),
    sanitizeBoundedNumber(row[5], TILT_FEATURE_BOUNDS.hour_ist, 0),
  ];
}

function getCurrentIstHour(): number {
  try {
    const parts = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "numeric",
      hour12: false,
    }).formatToParts(new Date());
    const hrPart = parts.find((p) => p.type === "hour")?.value;
    const hr = Number(hrPart);
    if (Number.isFinite(hr)) return clamp(hr % 24, 0, 23);
  } catch {
    // Fallback below
  }
  return clamp(new Date().getHours(), 0, 23);
}

function getEntryIstHour(isoOrDate: string): number {
  const parsed = Date.parse(isoOrDate);
  if (Number.isFinite(parsed)) {
    try {
      const parts = new Intl.DateTimeFormat("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "numeric",
        hour12: false,
      }).formatToParts(new Date(parsed));
      const hrPart = parts.find((p) => p.type === "hour")?.value;
      const hr = Number(hrPart);
      if (Number.isFinite(hr)) return clamp(hr % 24, 0, 23);
    } catch {
      return clamp(new Date(parsed).getHours(), 0, 23);
    }
  }
  return 11;
}

export function buildTiltInputFromLedger(params: {
  entries: EnrichedLedgerEntry[];
  riskRules: RiskRulesConfig;
  todayIST: string;
}): {
  features: TiltFeaturesPayload;
  recentTradeVectors: number[][];
  tradeCount: number;
} {
  const trades = params.entries
    .filter((e) => e.entry_type === "TRADE")
    .sort((a, b) => {
      const dateDiff = a.entry_date.localeCompare(b.entry_date);
      if (dateDiff !== 0) return dateDiff;
      return a.created_at.localeCompare(b.created_at);
    });

  if (trades.length === 0) {
    return {
      features: {
        loss_streak: 0,
        minutes_since_last_loss: 240,
        lot_size_ratio: 1,
        daily_max_loss_used_pct: 0,
        trades_today_ratio: 0,
        hour_ist: getCurrentIstHour(),
      },
      recentTradeVectors: [],
      tradeCount: 0,
    };
  }

  const maxDailyLoss = Math.max(100, Number(params.riskRules.maxDailyLoss) || 2000);
  const maxTradesPerDay = Math.max(1, Number(params.riskRules.maxTradesPerDay) || 4);

  // Consecutive trailing losses
  let lossStreak = 0;
  for (let i = trades.length - 1; i >= 0; i -= 1) {
    if (trades[i].net_amount < 0) {
      lossStreak += 1;
    } else {
      break;
    }
  }

  // Minutes since last losing trade
  let minutesSinceLastLoss = 240;
  for (let i = trades.length - 1; i >= 0; i -= 1) {
    if (trades[i].net_amount < 0) {
      const lossTs = Date.parse(trades[i].created_at || trades[i].entry_date);
      if (Number.isFinite(lossTs)) {
        const diffMin = Math.max(0, (Date.now() - lossTs) / 60000);
        minutesSinceLastLoss = clamp(Math.round(diffMin * 10) / 10, 0, 1440);
      }
      break;
    }
  }

  // Lot / margin ratio of latest trade vs historical average
  const positiveMargins = trades
    .map((t) => Number(t.margin_used || 0))
    .filter((m) => Number.isFinite(m) && m > 0);
  const latestMargin = Number(trades[trades.length - 1].margin_used || 0);
  const avgMargin =
    positiveMargins.length > 0
      ? positiveMargins.reduce((sum, m) => sum + m, 0) / positiveMargins.length
      : 0;
  const lotSizeRatio =
    latestMargin > 0 && avgMargin > 0
      ? clamp(Math.round((latestMargin / avgMargin) * 100) / 100, 0.1, 10)
      : 1;

  // Today's trades & max loss utilization
  const todayTrades = trades.filter((t) => t.entry_date === params.todayIST);
  const todayNetPnl = todayTrades.reduce(
    (sum, t) => sum + Number(t.net_amount || 0),
    0,
  );
  const dailyMaxLossUsedPct =
    todayNetPnl < 0
      ? clamp(Math.round((Math.abs(todayNetPnl) / maxDailyLoss) * 1000) / 10, 0, 500)
      : 0;
  const tradesTodayRatio = clamp(
    Math.round((todayTrades.length / maxTradesPerDay) * 100) / 100,
    0,
    10,
  );

  // Rolling vectors for IsolationForest anomaly detection (needs >= 15 rows)
  const recentWindow = trades.slice(-100);
  const recentTradeVectors: number[][] = [];
  let runningLossStreak = 0;
  let lastLossMs: number | null = null;
  let cumulativeMargin = 0;
  let marginSamples = 0;
  const dayCounts = new Map<string, number>();
  const dayNet = new Map<string, number>();

  for (const t of recentWindow) {
    const prevCount = dayCounts.get(t.entry_date) ?? 0;
    const nextCount = prevCount + 1;
    dayCounts.set(t.entry_date, nextCount);

    const prevNet = dayNet.get(t.entry_date) ?? 0;
    const nextNet = prevNet + Number(t.net_amount || 0);
    dayNet.set(t.entry_date, nextNet);

    const m = Number(t.margin_used || 0);
    const baselineMargin =
      marginSamples > 0 ? cumulativeMargin / marginSamples : m > 0 ? m : 1;
    const rowLotRatio =
      m > 0 && baselineMargin > 0 ? clamp(m / baselineMargin, 0.1, 10) : 1;
    if (m > 0) {
      cumulativeMargin += m;
      marginSamples += 1;
    }

    const rowTs = Date.parse(t.created_at || t.entry_date);
    const minsFromLoss =
      lastLossMs !== null && Number.isFinite(rowTs)
        ? clamp((rowTs - lastLossMs) / 60000, 0, 1440)
        : 240;

    const rowLossPct =
      nextNet < 0 ? clamp((Math.abs(nextNet) / maxDailyLoss) * 100, 0, 500) : 0;
    const rowTradesRatio = clamp(nextCount / maxTradesPerDay, 0, 10);
    const rowHour = getEntryIstHour(t.created_at || t.entry_date);

    const candidateRow = [
      clamp(runningLossStreak, 0, 50),
      Math.round(minsFromLoss * 10) / 10,
      Math.round(rowLotRatio * 100) / 100,
      Math.round(rowLossPct * 10) / 10,
      Math.round(rowTradesRatio * 100) / 100,
      rowHour,
    ];
    const cleanRow = sanitizeVectorRow(candidateRow);
    if (cleanRow) {
      recentTradeVectors.push(cleanRow);
    }

    if (t.net_amount < 0) {
      runningLossStreak += 1;
      if (Number.isFinite(rowTs)) {
        lastLossMs = rowTs;
      }
    } else {
      runningLossStreak = 0;
    }
  }

  const sanitizedFeatures = sanitizeTiltFeatures({
    loss_streak: lossStreak,
    minutes_since_last_loss: minutesSinceLastLoss,
    lot_size_ratio: lotSizeRatio,
    daily_max_loss_used_pct: dailyMaxLossUsedPct,
    trades_today_ratio: tradesTodayRatio,
    hour_ist: getCurrentIstHour(),
  });

  return {
    features: sanitizedFeatures,
    recentTradeVectors: recentTradeVectors.length >= 15 ? recentTradeVectors : [],
    tradeCount: trades.length,
  };
}

export function buildAnchorPayloadFromEntries(
  entries: EnrichedLedgerEntry[],
): AnchorTradePayload[] {
  return entries
    .filter((e) => e.entry_type === "TRADE")
    .sort((a, b) => {
      const dateDiff = a.entry_date.localeCompare(b.entry_date);
      if (dateDiff !== 0) return dateDiff;
      return a.id.localeCompare(b.id);
    })
    .slice(-500)
    .map((e) => ({
      id: e.id,
      broker_name: e.broker_name,
      entry_date: e.entry_date,
      entry_type: e.entry_type,
      segment: e.segment,
      gross_amount: Number(e.gross_amount || 0),
      charges: Number(e.charges || 0),
      net_amount: Number(e.net_amount || 0),
      margin_used: Number(e.margin_used || 0),
      strategy: e.strategy,
      mistake_tag: e.mistake_tag,
      is_expiry_day: Boolean(e.is_expiry_day),
    }));
}
