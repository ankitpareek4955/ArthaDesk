import type { SupabaseClient } from "@supabase/supabase-js";
import { getServerApiBase } from "../utils/nativePlatform";

export interface TiltFeaturesPayload {
  loss_streak: number;
  minutes_since_last_loss: number;
  lot_size_ratio: number;
  daily_max_loss_used_pct: number;
  trades_today_ratio: number;
  hour_ist: number;
}

export interface FeatureDriver {
  feature: string;
  label: string;
  value: number;
  impact: number;
  direction: "increases_risk" | "reduces_risk";
}

export interface TiltPredictionResponse {
  tilt_probability: number;
  risk_level: "Low" | "Moderate" | "High";
  auto_mistake_tag: string;
  is_behavioral_anomaly: boolean;
  anomaly_score: number | null;
  top_drivers: FeatureDriver[];
  model_version: string;
  disclaimer: string;
}

export interface AnchorTradePayload {
  id: string;
  broker_name: string;
  entry_date: string;
  entry_type: string;
  segment: string | null;
  gross_amount: number;
  charges: number;
  net_amount: number;
  margin_used: number;
  strategy: string | null;
  mistake_tag: string | null;
  is_expiry_day: boolean;
}

export interface ProofSummaryRecord {
  id: string;
  period_label: string;
  trade_count: number;
  net_pnl: number;
  merkle_root: string;
  batch_id_hex: string;
  tx_hash: string;
  chain_id: number;
  contract_address: string;
  schema_version: number;
  anchored_at: string;
}

export interface AnchorProofResponse {
  ok: boolean;
  proofId: string;
  periodLabel: string;
  tradeCount: number;
  netPnl: number;
  schemaVersion: number;
  merkleRoot: string;
  batchIdHex: string;
  txHash: string;
  chainId: number;
  contractAddress: string;
  explorerUrl: string | null;
  anchoredAt: string;
  verifyPath: string;
}

export interface VerifyProofResponse {
  ok: boolean;
  proofId: string;
  periodLabel: string;
  tradeCount: number;
  netPnl: number;
  schemaVersion: number;
  merkleRoot: string;
  recomputedRoot: string;
  merkleMatch: boolean;
  snapshotPresent: boolean;
  snapshotErased: boolean;
  batchIdHex: string;
  txHash: string;
  chainId: number;
  contractAddress: string;
  explorerUrl: string | null;
  anchoredAt: string;
  onChainVerified: boolean;
  onChainTimestamp: number | null;
  onChainTradeCount: number | null;
  onChainSchemaVersion: number | null;
  verificationError: string | null;
  disclaimer: string;
}

export interface ProofApiStatusResponse {
  ok: boolean;
  service: string;
  chainId: number;
  configured: {
    supabaseAdmin: boolean;
    rpcUrl: boolean;
    contractAddress: boolean;
    relayerConfigured: boolean;
  };
}

export function resolveMlApiUrl(): string | null {
  const raw = (import.meta.env.VITE_ML_API_URL as string | undefined)?.trim();
  if (raw) {
    return raw.replace(/\/+$/, "");
  }
  if (
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1")
  ) {
    return "http://localhost:8000";
  }
  return null;
}

function getApiBase(): string {
  // Web keeps same-origin `/api/proof`; Capacitor native routes to Vercel deployment.
  return getServerApiBase();
}

async function fetchWithTimeout(
  input: string,
  init: RequestInit,
  timeoutMs = 12000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export function formatFastApiErrorDetail(
  detail: unknown,
  fallback: string,
): string {
  if (typeof detail === "string") {
    const trimmed = detail.trim();
    return trimmed || fallback;
  }

  if (Array.isArray(detail)) {
    if (detail.length === 0) return fallback;
    const formatted = detail.slice(0, 3).map((item) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object") {
        const errObj = item as { loc?: unknown; msg?: unknown };
        const locParts = Array.isArray(errObj.loc)
          ? errObj.loc
              .map((part) => String(part))
              .filter((part, idx) => !(idx === 0 && part === "body"))
          : [];
        const field = locParts.length > 0 ? locParts.join(".") : "payload";
        const msg =
          typeof errObj.msg === "string" && errObj.msg.trim()
            ? errObj.msg.trim()
            : null;
        if (msg) return `${field}: ${msg}`;
      }
      try {
        return JSON.stringify(item);
      } catch {
        return String(item);
      }
    });
    const extraCount = detail.length - 3;
    const suffix = extraCount > 0 ? ` (+${extraCount} more)` : "";
    return `${formatted.join("; ")}${suffix}`;
  }

  if (detail && typeof detail === "object") {
    try {
      return JSON.stringify(detail);
    } catch {
      return fallback;
    }
  }

  return fallback;
}

export function computeLocalRuleBasedTiltScore(
  features: TiltFeaturesPayload,
): TiltPredictionResponse {
  const drivers: FeatureDriver[] = [];

  const streakImpact = Math.min(0.4, features.loss_streak * 0.11);
  if (features.loss_streak > 0) {
    drivers.push({
      feature: "loss_streak",
      label: "Consecutive Loss Streak",
      value: features.loss_streak,
      impact: Number(streakImpact.toFixed(3)),
      direction: "increases_risk",
    });
  }

  const lossLimitImpact = Math.min(
    0.35,
    (Math.max(0, features.daily_max_loss_used_pct) / 100) * 0.28,
  );
  if (features.daily_max_loss_used_pct >= 50) {
    drivers.push({
      feature: "daily_max_loss_used_pct",
      label: "Daily Max Loss Utilized (%)",
      value: features.daily_max_loss_used_pct,
      impact: Number(lossLimitImpact.toFixed(3)),
      direction: "increases_risk",
    });
  }

  const sizeImpact =
    features.lot_size_ratio > 1.25
      ? Math.min(0.3, (features.lot_size_ratio - 1.0) * 0.18)
      : 0;
  if (sizeImpact > 0) {
    drivers.push({
      feature: "lot_size_ratio",
      label: "Lot Sizing vs Usual",
      value: features.lot_size_ratio,
      impact: Number(sizeImpact.toFixed(3)),
      direction: "increases_risk",
    });
  }

  const freqImpact =
    features.trades_today_ratio > 0.9
      ? Math.min(0.28, (features.trades_today_ratio - 0.85) * 0.22)
      : 0;
  if (freqImpact > 0) {
    drivers.push({
      feature: "trades_today_ratio",
      label: "Trades Today vs Cap Ratio",
      value: features.trades_today_ratio,
      impact: Number(freqImpact.toFixed(3)),
      direction: "increases_risk",
    });
  }

  const cooldownImpact =
    features.minutes_since_last_loss < 20 && features.loss_streak > 0
      ? 0.18
      : -0.06;
  drivers.push({
    feature: "minutes_since_last_loss",
    label: "Cooldown Since Last Loss (min)",
    value: features.minutes_since_last_loss,
    impact: cooldownImpact,
    direction: cooldownImpact >= 0 ? "increases_risk" : "reduces_risk",
  });

  const rawScore =
    0.12 + streakImpact + lossLimitImpact + sizeImpact + freqImpact + Math.max(0, cooldownImpact);
  const tiltProb = Number(Math.max(0.05, Math.min(0.97, rawScore)).toFixed(4));
  const riskLevel: "Low" | "Moderate" | "High" =
    tiltProb >= 0.65 ? "High" : tiltProb >= 0.35 ? "Moderate" : "Low";

  const autoTag =
    features.loss_streak >= 2 && features.minutes_since_last_loss < 20
      ? "Revenge Trade"
      : features.trades_today_ratio > 1.0
      ? "Overtrading"
      : features.lot_size_ratio > 1.4
      ? "FOMO"
      : "Followed Plan";

  return {
    tilt_probability: tiltProb,
    risk_level: riskLevel,
    auto_mistake_tag: autoTag,
    is_behavioral_anomaly: tiltProb >= 0.72 || features.lot_size_ratio >= 2.2,
    anomaly_score: null,
    top_drivers: drivers
      .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))
      .slice(0, 4),
    model_version: "local-rule-v1",
    disclaimer:
      "Local rule-based behavioral fallback (ML microservice sleeping or unavailable). Post-trade analytics only — not investment advice.",
  };
}

export async function predictTiltRisk(
  features: TiltFeaturesPayload,
  recentTradeVectors?: number[][],
  options?: { onSlowStart?: () => void },
): Promise<TiltPredictionResponse> {
  const mlBase = resolveMlApiUrl();
  if (!mlBase) {
    throw new Error(
      "ML microservice URL (VITE_ML_API_URL) is not configured for this environment.",
    );
  }

  const cleanVectors = Array.isArray(recentTradeVectors)
    ? recentTradeVectors.filter(
        (row) =>
          Array.isArray(row) &&
          row.length === 6 &&
          row.every((v) => typeof v === "number" && Number.isFinite(v)),
      )
    : [];

  const slowTimer =
    typeof window !== "undefined" && options?.onSlowStart
      ? window.setTimeout(() => options.onSlowStart?.(), 3000)
      : null;

  try {
    const response = await fetchWithTimeout(
      `${mlBase}/ml/predict`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          features,
          recent_trade_vectors: cleanVectors.length >= 15 ? cleanVectors : undefined,
        }),
      },
      25000,
    );

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const fallbackMsg = `ML prediction failed (HTTP ${response.status}).`;
      const rawDetail = data && (data.detail ?? data.error);
      throw new Error(formatFastApiErrorDetail(rawDetail, fallbackMsg));
    }
    return data as TiltPredictionResponse;
  } finally {
    if (slowTimer !== null) {
      window.clearTimeout(slowTimer);
    }
  }
}

export async function saveMlRiskLog(
  supabase: SupabaseClient | null,
  userId: string | undefined,
  prediction: TiltPredictionResponse,
  features: TiltFeaturesPayload,
): Promise<void> {
  if (!supabase || !userId) return;
  try {
    await supabase.from("ml_risk_logs").insert({
      user_id: userId,
      tilt_probability: prediction.tilt_probability,
      risk_level: prediction.risk_level,
      auto_mistake_tag: prediction.auto_mistake_tag,
      model_version: prediction.model_version,
      features,
    });
  } catch {
    // Non-blocking audit log; ignore if migration hasn't been executed yet
  }
}

export async function checkProofApiStatus(): Promise<ProofApiStatusResponse | null> {
  try {
    const res = await fetchWithTimeout(
      `${getApiBase()}/api/proof`,
      { method: "GET" },
      8000,
    );
    if (!res.ok) return null;
    return (await res.json()) as ProofApiStatusResponse;
  } catch {
    return null;
  }
}

export async function anchorTradeProof(params: {
  supabase: SupabaseClient | null;
  trades: AnchorTradePayload[];
  periodLabel: string;
  schemaVersion?: number;
}): Promise<AnchorProofResponse> {
  if (!params.supabase) {
    throw new Error("Sign in to Supabase on My Real Desk to anchor proofs on Polygon.");
  }

  const { data: sessionData, error: sessionErr } =
    await params.supabase.auth.getSession();
  const accessToken = sessionData?.session?.access_token;
  if (sessionErr || !accessToken) {
    throw new Error("Active Supabase session required to anchor a proof.");
  }

  const response = await fetchWithTimeout(
    `${getApiBase()}/api/proof`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        periodLabel: params.periodLabel,
        schemaVersion: params.schemaVersion ?? 1,
        trades: params.trades,
      }),
    },
    45000,
  );

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 429) {
      const retry = response.headers.get("Retry-After") || payload?.retryAfterSeconds;
      throw new Error(
        `Proof rate limit reached. Please wait ${retry ? `${retry}s` : "a moment"} before retrying.`,
      );
    }
    if (response.status === 401) {
      throw new Error("Sign in to My Real Desk to anchor a proof on Polygon.");
    }
    throw new Error(
      (payload && payload.error) || `Proof anchoring failed (HTTP ${response.status}).`,
    );
  }

  return payload as AnchorProofResponse;
}

export async function verifyTradeProof(
  proofId: string,
  accessToken?: string,
): Promise<VerifyProofResponse> {
  const headers: Record<string, string> = {};
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  const response = await fetchWithTimeout(
    `${getApiBase()}/api/proof?id=${encodeURIComponent(proofId)}`,
    { method: "GET", headers },
    15000,
  );

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 429) {
      const retry = response.headers.get("Retry-After") || payload?.retryAfterSeconds;
      throw new Error(
        `Verification rate limit reached. Wait ${retry ? `${retry}s` : "a moment"} and retry.`,
      );
    }
    throw new Error(
      (payload && payload.error) ||
        `Proof verification failed (HTTP ${response.status}).`,
    );
  }

  return payload as VerifyProofResponse;
}

export async function fetchUserProofs(
  supabase: SupabaseClient | null,
  userId: string | undefined,
): Promise<ProofSummaryRecord[]> {
  if (!supabase || !userId) return [];
  try {
    const { data, error } = await supabase
      .from("trade_proofs")
      .select(
        "id, period_label, trade_count, net_pnl, merkle_root, batch_id_hex, tx_hash, chain_id, contract_address, schema_version, anchored_at",
      )
      .eq("user_id", userId)
      .order("anchored_at", { ascending: false })
      .limit(5);

    if (error || !Array.isArray(data)) return [];
    return data.map((row) => ({
      ...row,
      net_pnl: Number(row.net_pnl || 0),
    })) as ProofSummaryRecord[];
  } catch {
    return [];
  }
}
