import React, { useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import type { EnrichedLedgerEntry, RiskRulesConfig } from "../types/trading";
import {
  anchorTradeProof,
  checkProofApiStatus,
  computeLocalRuleBasedTiltScore,
  fetchUserProofs,
  predictTiltRisk,
  resolveMlApiUrl,
  saveMlRiskLog,
  verifyTradeProof,
  type ProofApiStatusResponse,
  type ProofSummaryRecord,
  type TiltPredictionResponse,
  type VerifyProofResponse,
} from "../services/mlAndProofClient";
import {
  buildAnchorPayloadFromEntries,
  buildTiltInputFromLedger,
} from "../utils/mlProofAdapters";
import {
  getServerApiBase,
  isNativeApp,
  openExternalUrl,
} from "../utils/nativePlatform";
import { ProLockBadge } from "./ProLockBadge";

interface ProofVerifyBadgeProps {
  entries: EnrichedLedgerEntry[];
  riskRules: RiskRulesConfig;
  todayIST: string;
  periodLabel: string;
  isRealDeskActive: boolean;
  supabase: SupabaseClient | null;
  userId?: string;
  isProActive?: boolean;
  onRequirePro?: (
    triggerFeature?: string,
    triggerDescription?: string,
  ) => void;
}

function formatInrCompact(val: number): string {
  const abs = Math.abs(val);
  const formatted = abs.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${val < 0 ? "-" : val > 0 ? "+" : ""}₹${formatted}`;
}

function shortHash(hash: string): string {
  if (!hash || hash.length < 16) return hash;
  return `${hash.slice(0, 10)}...${hash.slice(-8)}`;
}

export const ProofVerifyBadge: React.FC<ProofVerifyBadgeProps> = ({
  entries,
  riskRules,
  todayIST,
  periodLabel,
  isRealDeskActive,
  supabase,
  userId,
  isProActive = true,
  onRequirePro,
}) => {
  const mlConfiguredUrl = resolveMlApiUrl();

  const tiltInput = useMemo(
    () => buildTiltInputFromLedger({ entries, riskRules, todayIST }),
    [entries, riskRules, todayIST],
  );

  const anchorableTrades = useMemo(
    () => buildAnchorPayloadFromEntries(entries),
    [entries],
  );

  // Behavioral ML state
  const [mlLoading, setMlLoading] = useState(false);
  const [mlWaking, setMlWaking] = useState(false);
  const [mlPrediction, setMlPrediction] =
    useState<TiltPredictionResponse | null>(null);
  const [mlError, setMlError] = useState<string | null>(null);
  const [mlFallbackNote, setMlFallbackNote] = useState<string | null>(null);

  // Blockchain Proof state
  const [proofStatus, setProofStatus] = useState<ProofApiStatusResponse | null>(
    null,
  );
  const [recentProofs, setRecentProofs] = useState<ProofSummaryRecord[]>([]);
  const [anchoring, setAnchoring] = useState(false);
  const [anchorError, setAnchorError] = useState<string | null>(null);
  const [anchorSuccessMsg, setAnchorSuccessMsg] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [verifiedDetail, setVerifiedDetail] =
    useState<VerifyProofResponse | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void checkProofApiStatus().then((status) => {
      if (active) setProofStatus(status);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!isRealDeskActive || !supabase || !userId) {
      setRecentProofs([]);
      return;
    }
    let active = true;
    void fetchUserProofs(supabase, userId).then((rows) => {
      if (active) setRecentProofs(rows);
    });
    return () => {
      active = false;
    };
  }, [isRealDeskActive, supabase, userId]);

  const handleRunTiltScan = async () => {
    setMlLoading(true);
    setMlWaking(false);
    setMlError(null);
    setMlFallbackNote(null);
    try {
      const result = await predictTiltRisk(
        tiltInput.features,
        tiltInput.recentTradeVectors,
        {
          onSlowStart: () => setMlWaking(true),
        },
      );
      setMlPrediction(result);
      if (isRealDeskActive) {
        void saveMlRiskLog(supabase, userId, result, tiltInput.features);
      }
    } catch (err) {
      const reason =
        err instanceof Error ? err.message : "Could not reach ML service.";
      // Graceful rule-based fallback if ML service is sleeping / unreachable
      const fallbackResult = computeLocalRuleBasedTiltScore(tiltInput.features);
      setMlPrediction(fallbackResult);
      setMlFallbackNote(
        `Cloud ML unavailable (${reason}). Showing local rule-based behavioral score.`,
      );
    } finally {
      setMlLoading(false);
      setMlWaking(false);
    }
  };

  const handleAnchorProof = async () => {
    setAnchorError(null);
    setAnchorSuccessMsg(null);

    if (!isProActive && onRequirePro) {
      onRequirePro("Unlock Verified Proof");
      return;
    }

    if (!isRealDeskActive) {
      setAnchorError(
        "Switch to My Real Desk (signed in) to anchor a zero-PII proof on Polygon.",
      );
      return;
    }
    if (anchorableTrades.length === 0) {
      setAnchorError("Log or import at least 1 trade before anchoring a proof.");
      return;
    }

    setAnchoring(true);
    try {
      const res = await anchorTradeProof({
        supabase,
        trades: anchorableTrades,
        periodLabel,
        schemaVersion: 1,
      });
      setAnchorSuccessMsg(
        `Anchored ${res.tradeCount} trade(s) on Polygon (${shortHash(res.txHash)}).`,
      );
      const updated = await fetchUserProofs(supabase, userId);
      setRecentProofs(updated);
      const verifyRes = await verifyTradeProof(res.proofId).catch(() => null);
      if (verifyRes) setVerifiedDetail(verifyRes);
    } catch (err) {
      setAnchorError(
        err instanceof Error ? err.message : "Failed to anchor trade proof.",
      );
    } finally {
      setAnchoring(false);
    }
  };

  const handleVerifyInline = async (proofId: string) => {
    setVerifyingId(proofId);
    setAnchorError(null);
    try {
      const result = await verifyTradeProof(proofId);
      setVerifiedDetail(result);
    } catch (err) {
      setAnchorError(
        err instanceof Error ? err.message : "Verification request failed.",
      );
    } finally {
      setVerifyingId(null);
    }
  };

  const handleCopyVerifyLink = async (proofId: string) => {
    if (!isProActive && onRequirePro) {
      onRequirePro("Unlock Verified Proof");
      return;
    }
    const base = isNativeApp()
      ? `${getServerApiBase() || "https://arthadesk.vercel.app"}/`
      : `${window.location.origin}${window.location.pathname}`;
    const shareUrl = `${base}?verify=${proofId}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedId(proofId);
      window.setTimeout(() => setCopiedId(null), 2200);
    } catch {
      // Clipboard blocked
    }
  };

  const riskBadgeClass =
    mlPrediction?.risk_level === "High"
      ? "border-rose-500/30 bg-rose-500/10 text-rose-500 dark:text-rose-400"
      : mlPrediction?.risk_level === "Moderate"
        ? "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
        : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400";

  const polygonReady = Boolean(
    proofStatus?.configured.contractAddress &&
      proofStatus?.configured.relayerConfigured &&
      proofStatus?.configured.supabaseAdmin,
  );

  return (
    <section className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
      {/* Card 1: Behavioral Tilt Risk (ML) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-all duration-200 hover:border-slate-300 dark:border-slate-700/60 dark:bg-[#0f172a]/90 dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] dark:hover:border-slate-600/80">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
                <Activity className="h-4 w-4" />
              </span>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Behavioral Tilt Risk (ML)
              </h3>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300">
                Non-Advisory
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Post-trade discipline &amp; mistake audit from your loss streak,
              lot-sizing ratio, and daily limit usage ({tiltInput.tradeCount}{" "}
              trades scanned).
            </p>
          </div>

          <button
            type="button"
            onClick={handleRunTiltScan}
            disabled={mlLoading || tiltInput.tradeCount === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:text-indigo-300"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {mlLoading ? "Scoring..." : "Analyze Behavior"}
          </button>
        </div>

        {/* Live Telemetry Snapshot Pills */}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg border border-slate-200/80 bg-slate-50 px-2 py-1.5 dark:border-[#1C212C] dark:bg-[#0B0F17]">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Loss Streak
            </div>
            <div className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
              {tiltInput.features.loss_streak}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200/80 bg-slate-50 px-2 py-1.5 dark:border-[#1C212C] dark:bg-[#0B0F17]">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Lot Ratio
            </div>
            <div className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
              {tiltInput.features.lot_size_ratio.toFixed(2)}x
            </div>
          </div>
          <div className="rounded-lg border border-slate-200/80 bg-slate-50 px-2 py-1.5 dark:border-[#1C212C] dark:bg-[#0B0F17]">
            <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Daily Loss Used
            </div>
            <div className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
              {tiltInput.features.daily_max_loss_used_pct.toFixed(0)}%
            </div>
          </div>
        </div>

        {mlLoading && mlWaking && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-700 dark:text-indigo-300">
            <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0" />
            <span>
              Waking ML risk engine... (Render cold starts can take up to 20s)
            </span>
          </div>
        )}

        {(mlError || mlFallbackNote) && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-300">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <div>
              <div>{mlFallbackNote || mlError}</div>
              {!mlConfiguredUrl && (
                <div className="mt-1 text-[11px] opacity-85">
                  Run <code className="font-mono">uvicorn main:app --port 8000</code>{" "}
                  inside <code className="font-mono">ml-service/</code> or set{" "}
                  <code className="font-mono">VITE_ML_API_URL</code>.
                </div>
              )}
            </div>
          </div>
        )}

        {mlPrediction ? (
          <div className="mt-3 space-y-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-[#1C212C] dark:bg-[#0B0F17]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${riskBadgeClass}`}
                >
                  {mlPrediction.risk_level} Tilt Risk ·{" "}
                  {Math.round(mlPrediction.tilt_probability * 100)}%
                </span>
                <span className="rounded-md bg-slate-200/70 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-white/[0.06] dark:text-slate-300">
                  Tag: {mlPrediction.auto_mistake_tag}
                </span>
              </div>
              {mlPrediction.is_behavioral_anomaly && (
                <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                  IsolationForest Outlier
                </span>
              )}
            </div>

            {mlPrediction.top_drivers.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Top Standardized Behavioral Drivers
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {mlPrediction.top_drivers.map((d) => (
                    <span
                      key={d.feature}
                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 dark:border-white/10 dark:bg-[#10131A] dark:text-slate-300"
                    >
                      {d.label}:{" "}
                      <span className="font-mono font-semibold">{d.value}</span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <p className="text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
              {mlPrediction.disclaimer} (model: {mlPrediction.model_version})
            </p>
          </div>
        ) : (
          !mlError && (
            <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
              Click <strong>Analyze Behavior</strong> to evaluate tilt risk and
              auto-detect execution discipline patterns without any price
              prediction or trade advice.
            </p>
          )
        )}
      </div>

      {/* Card 2: Zero-PII Blockchain Journal Proof */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-all duration-200 hover:border-slate-300 dark:border-slate-700/60 dark:bg-[#0f172a]/90 dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] dark:hover:border-slate-600/80">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Journal Integrity Proof (Polygon)
              </h3>
              <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                Zero-PII
              </span>
              {!isProActive && (
                <ProLockBadge
                  compact
                  onClick={() => onRequirePro?.("Unlock Verified Proof")}
                />
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Anchors a salted SHA-256 Merkle root of up to 500 trades on
              Polygon. No wallet popup, name, email, or broker ID on-chain.
            </p>
          </div>

          <button
            type="button"
            onClick={handleAnchorProof}
            disabled={
              isProActive &&
              (anchoring || !isRealDeskActive || anchorableTrades.length === 0)
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Link2 className="h-3.5 w-3.5" />
            {!isProActive
              ? "Unlock Proof Anchoring (PRO)"
              : anchoring
              ? "Anchoring..."
              : `Anchor ${anchorableTrades.length} Trade${anchorableTrades.length === 1 ? "" : "s"}`}
          </button>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            Period: <strong className="text-slate-700 dark:text-slate-200">{periodLabel}</strong>
          </span>
          <span>•</span>
          <span>
            Relayer:{" "}
            <strong
              className={
                polygonReady
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-amber-600 dark:text-amber-400"
              }
            >
              {polygonReady
                ? `Ready (Chain ${proofStatus?.chainId ?? 80002})`
                : "Awaiting server contract/relayer env"}
            </strong>
          </span>
        </div>

        {anchorError && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-600 dark:text-rose-300">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{anchorError}</span>
          </div>
        )}

        {anchorSuccessMsg && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{anchorSuccessMsg}</span>
          </div>
        )}

        {recentProofs.length > 0 ? (
          <div className="mt-3 space-y-2">
            {recentProofs.slice(0, 3).map((proof) => (
              <div
                key={proof.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs dark:border-[#1C212C] dark:bg-[#0B0F17]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
                    <span>{proof.period_label}</span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      ({proof.trade_count} trades ·{" "}
                      {formatInrCompact(proof.net_pnl)})
                    </span>
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    Root {shortHash(proof.merkle_root)}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleVerifyInline(proof.id)}
                    disabled={verifyingId === proof.id}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-[#10131A] dark:text-slate-200 dark:hover:bg-white/[0.06]"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${verifyingId === proof.id ? "animate-spin" : ""}`}
                    />
                    Verify
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyVerifyLink(proof.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-white/10 dark:bg-[#10131A] dark:text-slate-200 dark:hover:bg-white/[0.06]"
                    title={
                      isProActive
                        ? "Copy public verification link"
                        : "Pro Pass required to share verification links"
                    }
                  >
                    <Copy className="h-3 w-3" />
                    {copiedId === proof.id ? "Copied" : isProActive ? "Link" : "Share (PRO)"}
                  </button>
                  {proof.tx_hash && (() => {
                    const txUrl =
                      proof.chain_id === 137
                        ? `https://polygonscan.com/tx/${proof.tx_hash}`
                        : `https://amoy.polygonscan.com/tx/${proof.tx_hash}`;
                    return (
                      <a
                        href={txUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => {
                          if (isNativeApp()) {
                            e.preventDefault();
                            void openExternalUrl(txUrl);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-400"
                      >
                        Tx <ExternalLink className="h-3 w-3" />
                      </a>
                    );
                  })()}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
            {isRealDeskActive
              ? "No anchored proofs yet. Anchor your verified journal batch to generate a public tamper-proof link."
              : "Demo Preview keeps sample trades local. Switch to My Real Desk to anchor real Supabase journal proofs."}
          </p>
        )}

        {verifiedDetail && (
          <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                {verifiedDetail.onChainVerified && verifiedDetail.merkleMatch
                  ? "On-Chain Merkle Verification Passed"
                  : "Verification Result"}
              </span>
              <button
                type="button"
                onClick={() => setVerifiedDetail(null)}
                className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-1 text-[11px] text-slate-600 dark:text-slate-300">
              <div>
                On-chain match:{" "}
                <strong>{verifiedDetail.onChainVerified ? "YES" : "NO"}</strong>
              </div>
              <div>
                Snapshot:{" "}
                <strong>
                  {verifiedDetail.snapshotPresent
                    ? "Verified"
                    : "Erased (DPDP)"}
                </strong>
              </div>
              <div>
                Trades:{" "}
                <strong className="font-mono">
                  {verifiedDetail.onChainTradeCount ?? verifiedDetail.tradeCount}
                </strong>
              </div>
              <div>
                Net P&amp;L:{" "}
                <strong className="font-mono">
                  {formatInrCompact(verifiedDetail.netPnl)}
                </strong>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

interface PublicProofVerificationCardProps {
  proofId: string;
  onDismiss: () => void;
}

export const PublicProofVerificationCard: React.FC<
  PublicProofVerificationCardProps
> = ({ proofId, onDismiss }) => {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<VerifyProofResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void verifyTradeProof(proofId)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to verify proof.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [proofId]);

  return (
    <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-[#1C212C] dark:bg-[#10131A]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                ArthaDesk Cryptographic Proof Check
              </h2>
              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                Proof ID: {proofId}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
            aria-label="Close proof verification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading && (
          <div className="mt-5 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <RefreshCw className="h-4 w-4 animate-spin text-emerald-500" />
            Recomputing Merkle root &amp; querying Polygon registry...
          </div>
        )}

        {!loading && error && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-600 dark:text-rose-300">
            {error}
          </div>
        )}

        {!loading && data && (
          <div className="mt-4 space-y-3 text-xs">
            <div
              className={`flex items-center justify-between rounded-xl border p-3 ${
                data.onChainVerified && data.merkleMatch
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300"
              }`}
            >
              <span className="font-semibold">
                {data.onChainVerified && data.merkleMatch
                  ? "Verified Immutable on Polygon"
                  : "Verification Incomplete / Mismatch"}
              </span>
              <span className="font-mono text-[11px]">
                Chain {data.chainId} · v{data.schemaVersion}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1C212C] dark:bg-[#0B0F17]">
              <div>
                <div className="text-[10px] uppercase text-slate-500">Period</div>
                <div className="font-semibold text-slate-900 dark:text-white">
                  {data.periodLabel}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-500">
                  Net Realized P&amp;L
                </div>
                <div className="font-mono font-semibold text-slate-900 dark:text-white">
                  {formatInrCompact(data.netPnl)} ({data.tradeCount} trades)
                </div>
              </div>
              <div className="col-span-2">
                <div className="text-[10px] uppercase text-slate-500">
                  Salted SHA-256 Merkle Root
                </div>
                <div className="break-all font-mono text-[11px] text-slate-800 dark:text-slate-200">
                  {data.merkleRoot}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-500">
                  Snapshot Status
                </div>
                <div className="font-medium text-slate-800 dark:text-slate-200">
                  {data.snapshotErased
                    ? "Erased (On-chain commitment verified)"
                    : "Present & Recomputed Match"}
                </div>
              </div>
              <div>
                <div className="text-[10px] uppercase text-slate-500">
                  Anchored At
                </div>
                <div className="font-mono text-slate-800 dark:text-slate-200">
                  {new Date(data.anchoredAt).toLocaleString("en-IN")}
                </div>
              </div>
            </div>

            {data.verificationError && (
              <div className="text-[11px] text-amber-600 dark:text-amber-400">
                Note: {data.verificationError}
              </div>
            )}

            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              {data.disclaimer}
            </p>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              {data.explorerUrl && (
                <a
                  href={data.explorerUrl}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => {
                    if (isNativeApp() && data.explorerUrl) {
                      e.preventDefault();
                      void openExternalUrl(data.explorerUrl);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                >
                  View on PolygonScan <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={onDismiss}
                className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
              >
                Continue to ArthaDesk
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
