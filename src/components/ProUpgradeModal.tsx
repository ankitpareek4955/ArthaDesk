import { useEffect, useMemo, useState } from "react";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Lock,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import {
  DEFAULT_BILLING_PLANS,
  startRazorpayCheckout,
  type BillingPlan,
  type BillingPlanCode,
} from "../lib/billing";
import { formatDateIN } from "../utils/formatters";

export interface ProUpgradeModalProps {
  open: boolean;
  onClose: () => void;
  triggerFeature?: string;
  triggerDescription?: string;
  user: User | null;
  supabase: SupabaseClient | null;
  plans?: BillingPlan[];
  isProActive?: boolean;
  proUntil?: string | null;
  onSuccess?: (nextProUntil: string, triggerFeature?: string) => void;
  onPending?: (message: string) => void;
  onRequireSignIn?: (message?: string) => void;
}

const FEATURE_DESCRIPTIONS: Record<string, string> = {
  "Unlock CA Tax Report":
    "Export complete ITR-3 F&O turnover, statutory STT/CTT, exchange charges, and audit-ready CSV/PDF schedules.",
  "Unlock Multi-Broker Desk":
    "Track Upstox, Angel One, Zerodha, and Groww side-by-side with per-broker workspaces, sync, and fee profiles.",
  "Unlock Verified Proof":
    "Anchor salted zero-PII SHA-256 Merkle proofs of your trade ledger onto Polygon Amoy and share verifiable proof links.",
  "Unlock Full History & Analytics":
    "Access your entire historical trade ledger beyond 30 days / 50 entries, older Monthly/Weekly boards, and Deep Discipline Analytics.",
  "Unlock OCR Screenshot Sync":
    "Extract trades automatically from dark & light broker screenshots across Groww, Zerodha, Upstox, and Angel One.",
  "Unlock Broker Sync & Auto-Import":
    "Sync Groww, Zerodha, Upstox & Angel One statements (.xlsx/.csv), Screenshot OCR, and 10-Second Snapshots with automatic deduplication.",
  "Unlock Voice-to-Log Trade":
    "Log Indian F&O contracts, lot sizes, entry/exit averages, and strategies hands-free using en-IN voice recognition.",
  "Unlock ArthaChat AI Coach":
    "Unlock the full ArthaChat F&O Trading Coach — live Quant rule audits, Cloud AI (Gemini/Groq), Strategy Vault (bot_strategies), and Bulk Playbook Import.",
  "Unlock Cloud AI ArthaChat":
    "Unlock ArthaChat Cloud AI reasoning (Gemini/Groq), live rule audits, Strategy Vault (bot_strategies), and Bulk Import.",
  "Unlock Broker Fee Profiles":
    "Customize statutory brokerage, STT, exchange transaction, SEBI, stamp duty, and GST rates per broker.",
};

const PRO_HIGHLIGHTS = [
  "Groww, Upstox, Angel One & Zerodha Broker Sync (CSV/Excel, OCR & 10s Snapshot)",
  "Full ArthaChat AI Coach, Strategy Vault & Bulk Playbook Import",
  "Multi-broker desk, Voice-to-Log & custom Broker Fee Profiles",
  "Full trade history + Deep Strategy, Mistake Cost & Expiry Analytics",
  "Zero-PII Polygon Amoy Merkle proofs & CA ITR-3 Tax exports",
];

export function ProUpgradeModal({
  open,
  onClose,
  triggerFeature,
  triggerDescription,
  user,
  supabase,
  plans = DEFAULT_BILLING_PLANS,
  isProActive = false,
  proUntil = null,
  onSuccess,
  onPending,
  onRequireSignIn,
}: ProUpgradeModalProps) {
  const effectivePlans = useMemo(
    () => (plans.length > 0 ? plans : DEFAULT_BILLING_PLANS),
    [plans],
  );

  const [selectedCode, setSelectedCode] = useState<BillingPlanCode>("pro_365d");
  const [busy, setBusy] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{
    type: "ok" | "pending" | "info" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    setStatusNotice(null);
    setBusy(false);
    const hasYearly = effectivePlans.some((p) => p.code === "pro_365d");
    setSelectedCode(hasYearly ? "pro_365d" : (effectivePlans[0]?.code ?? "pro_30d"));
  }, [open, effectivePlans, triggerFeature]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  const monthlyPlan =
    effectivePlans.find((p) => p.code === "pro_30d") ?? DEFAULT_BILLING_PLANS[0];
  const yearlyPlan =
    effectivePlans.find((p) => p.code === "pro_365d") ?? DEFAULT_BILLING_PLANS[1];

  const activePlan =
    selectedCode === yearlyPlan.code ? yearlyPlan : monthlyPlan;
  const activeRupees = Math.round(activePlan.amount_paise / 100);
  const monthlyRupees = Math.round(monthlyPlan.amount_paise / 100);
  const yearlyRupees = Math.round(yearlyPlan.amount_paise / 100);

  const heading = triggerFeature?.trim() || "Upgrade to ArthaDesk Pro";
  const subtitle =
    triggerDescription?.trim() ||
    (triggerFeature ? FEATURE_DESCRIPTIONS[triggerFeature] : undefined) ||
    "Unlock the full multi-broker trading desk, ITR-3 CA tax exports, OCR & voice logging, Cloud AI coach, and verifiable Polygon proofs.";

  const handleCheckout = async () => {
    if (busy) return;
    if (!user || !supabase) {
      onClose();
      onRequireSignIn?.(
        "Sign in or create an account to activate your prepaid ArthaDesk Pro Pass.",
      );
      return;
    }

    setBusy(true);
    setStatusNotice(null);

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) {
        setBusy(false);
        onClose();
        onRequireSignIn?.(
          "Your session expired. Please sign in again to complete Razorpay checkout.",
        );
        return;
      }

      const displayName =
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : undefined;

      await startRazorpayCheckout({
        planCode: activePlan.code,
        accessToken,
        userEmail: user.email,
        userName: displayName,
        onSuccess: (nextProUntil) => {
          setBusy(false);
          setStatusNotice({
            type: "ok",
            text: `Pro Pass active until ${formatDateIN(nextProUntil.slice(0, 10))}. Unlocking now...`,
          });
          onSuccess?.(nextProUntil, triggerFeature);
        },
        onPending: (msg) => {
          setBusy(false);
          setStatusNotice({ type: "pending", text: msg });
          onPending?.(msg);
        },
        onError: (msg) => {
          setBusy(false);
          setStatusNotice({ type: "err", text: msg });
        },
        onDismiss: () => {
          setBusy(false);
          setStatusNotice({
            type: "info",
            text: "Razorpay checkout closed — no charge was made.",
          });
        },
      });
    } catch (err) {
      setBusy(false);
      setStatusNotice({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Unable to initiate Razorpay checkout.",
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/75 backdrop-blur-md transition-opacity duration-200 md:items-center md:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pro-upgrade-modal-title"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      {/* Distinct Gradient Border Shell */}
      <div
        className="w-full rounded-t-3xl bg-gradient-to-br from-[#00B386]/55 via-amber-400/45 to-[#00B386]/30 p-[1.5px] pb-0 shadow-[0_24px_80px_-16px_rgba(0,179,134,0.35)] transition-transform duration-200 md:max-w-2xl md:rounded-3xl md:pb-[1.5px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex max-h-[90dvh] flex-col overflow-hidden rounded-t-[22px] bg-white dark:bg-[#0B1118] md:max-h-[92vh] md:rounded-[22px]">
          <div className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-slate-300 dark:bg-slate-600 md:hidden" />

          <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-7 sm:pb-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:border-amber-400/35 dark:bg-amber-400/15 dark:text-amber-300">
                  <Sparkles className="h-3 w-3" />
                  ArthaDesk Pro Pass
                </span>
                {isProActive && proUntil && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#00B386]/35 bg-[#00B386]/10 px-2.5 py-0.5 font-num text-[10px] font-semibold text-[#00B386]">
                    Active until {formatDateIN(proUntil.slice(0, 10))}
                  </span>
                )}
              </div>
              <h2
                id="pro-upgrade-modal-title"
                className="font-display text-lg font-bold tracking-tight text-[#111827] dark:text-white sm:text-xl"
              >
                {heading}
              </h2>
              <p className="max-w-xl text-xs leading-relaxed text-[#6B7280] dark:text-slate-300 sm:text-[13px]">
                {subtitle}
              </p>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              aria-label="Close upgrade modal"
              className="rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] p-2 text-[#6B7280] transition hover:text-[#111827] disabled:opacity-50 dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-slate-400 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Side-by-side 2-Plan Selector */}
          <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            {/* 30-Day Plan */}
            <button
              type="button"
              disabled={busy}
              onClick={() => setSelectedCode(monthlyPlan.code)}
              className={`relative flex flex-col justify-between rounded-2xl border p-4 text-left transition-all ${
                selectedCode === monthlyPlan.code
                  ? "border-[#00B386] bg-[#00B386]/[0.06] ring-2 ring-[#00B386]/25 dark:bg-[#00B386]/[0.09]"
                  : "border-[#E5E7EB] bg-[#F7F9FB]/70 hover:border-slate-300 dark:border-white/[0.08] dark:bg-white/[0.02] dark:hover:border-white/[0.18]"
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#111827] dark:text-white">
                    {monthlyPlan.name}
                  </span>
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                      selectedCode === monthlyPlan.code
                        ? "border-[#00B386] bg-[#00B386] text-white"
                        : "border-slate-300 dark:border-white/20"
                    }`}
                  >
                    {selectedCode === monthlyPlan.code && (
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    )}
                  </span>
                </div>

                <div className="mt-2.5 flex items-baseline gap-1.5">
                  <span className="font-num tabular-nums text-2xl font-bold text-[#111827] dark:text-white">
                    ₹{monthlyRupees}
                  </span>
                  <span className="text-xs text-[#6B7280] dark:text-slate-400">
                    one-time prepaid
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] text-[#6B7280] dark:text-slate-400">
                  Full Pro access for {monthlyPlan.duration_days} days · flexible monthly renewal
                </p>
              </div>
            </button>

            {/* 1-Year Plan (Highlighted Best Value) */}
            <button
              type="button"
              disabled={busy}
              onClick={() => setSelectedCode(yearlyPlan.code)}
              className={`relative flex flex-col justify-between rounded-2xl border p-4 text-left transition-all ${
                selectedCode === yearlyPlan.code
                  ? "border-[#00B386] bg-gradient-to-br from-[#00B386]/[0.11] via-[#00B386]/[0.05] to-amber-500/[0.06] ring-2 ring-[#00B386]/30"
                  : "border-amber-500/35 bg-amber-500/[0.04] hover:border-[#00B386]/60 dark:border-amber-400/30 dark:bg-amber-400/[0.04]"
              }`}
            >
              <span className="absolute -top-2.5 right-4 rounded-full bg-gradient-to-r from-[#00B386] to-emerald-500 px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white shadow-sm">
                BEST VALUE
              </span>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#111827] dark:text-white">
                    {yearlyPlan.name}
                  </span>
                  <span
                    className={`flex h-4 w-4 items-center justify-center rounded-full border ${
                      selectedCode === yearlyPlan.code
                        ? "border-[#00B386] bg-[#00B386] text-white"
                        : "border-slate-300 dark:border-white/20"
                    }`}
                  >
                    {selectedCode === yearlyPlan.code && (
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    )}
                  </span>
                </div>

                <div className="mt-2.5 flex items-baseline gap-1.5">
                  <span className="font-num tabular-nums text-2xl font-bold text-[#111827] dark:text-white">
                    ₹{yearlyRupees}
                  </span>
                  <span className="text-xs text-[#6B7280] dark:text-slate-400">
                    one-time prepaid
                  </span>
                </div>
                <p className="mt-1.5 font-num text-[11px] font-medium text-[#00B386]">
                  ~₹83/month · Save ₹789 (44%) vs monthly
                </p>
              </div>
            </button>
          </div>

          {/* Concise Included Features */}
          <div className="mt-4 rounded-2xl border border-[#E5E7EB] bg-[#F7F9FB]/80 p-3.5 dark:border-white/[0.08] dark:bg-white/[0.02]">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#6B7280] dark:text-slate-400">
              Included in Pro Pass
            </p>
            <ul className="mt-2 grid grid-cols-1 gap-1.5 text-xs text-[#374151] dark:text-slate-300 sm:grid-cols-2">
              {PRO_HIGHLIGHTS.map((item) => (
                <li key={item} className="flex items-start gap-1.5">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#00B386]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Inline Feedback Notice */}
          {statusNotice && (
            <div
              className={`mt-4 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                statusNotice.type === "ok"
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : statusNotice.type === "pending"
                  ? "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  : statusNotice.type === "info"
                  ? "border-slate-300 bg-slate-100 text-slate-700 dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-slate-300"
                  : "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
              }`}
            >
              {statusNotice.type === "ok" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" />
              ) : statusNotice.type === "pending" ? (
                <Clock className="h-4 w-4 shrink-0" />
              ) : statusNotice.type === "err" ? (
                <AlertCircle className="h-4 w-4 shrink-0" />
              ) : (
                <Lock className="h-4 w-4 shrink-0" />
              )}
              <span>{statusNotice.text}</span>
            </div>
          )}

          </div>

          {/* Sticky Primary Razorpay CTA Footer (always visible above mobile fold) */}
          <div className="sheet-safe-pb shrink-0 space-y-2 border-t border-slate-200/80 bg-white/95 px-4 pt-3 backdrop-blur-md dark:border-white/[0.08] dark:bg-[#0B1118]/95 sm:px-7 sm:pb-6 sm:pt-4">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCheckout()}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#00B386] px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-[#00B386]/25 transition hover:bg-[#009e77] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65"
            >
              <CreditCard className="h-4 w-4" />
              <span>
                {busy
                  ? "Opening Razorpay Checkout..."
                  : !user
                  ? `Sign In to Pay ₹${activeRupees} with Razorpay`
                  : isProActive
                  ? `Extend +${activePlan.duration_days} Days · Pay ₹${activeRupees}`
                  : `Pay ₹${activeRupees} with Razorpay`}
              </span>
            </button>

            <div className="flex flex-wrap items-center justify-center gap-1.5 text-center text-[11px] text-[#6B7280] dark:text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-[#00B386]" />
              <span>
                Secured by Razorpay · UPI, Cards, Netbanking · One-time INR pass · Zero auto-debit
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
