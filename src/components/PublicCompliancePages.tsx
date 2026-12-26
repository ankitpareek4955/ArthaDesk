import {
  ArrowLeft,
  Check,
  CreditCard,
  Github,
  Mail,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
} from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import type { BillingPlan, BillingPlanCode } from "../lib/billing";
import { formatDateIN } from "../utils/formatters";

export type PublicRouteId =
  | "pricing"
  | "refund-policy"
  | "contact"
  | "privacy"
  | "terms";

export const SUPPORT_EMAIL = "ankitpareek4955@gmail.com";

interface PublicCompliancePagesProps {
  route: PublicRouteId;
  plans: BillingPlan[];
  isAuthenticated: boolean;
  isProActive: boolean;
  proUntil: string | null;
  checkoutBusyCode: string | null;
  checkoutNotice: { type: "ok" | "pending" | "err"; text: string } | null;
  onNavigateRoute: (route: PublicRouteId) => void;
  onBackToApp: () => void;
  onBuyPlan: (planCode: BillingPlanCode) => void;
}

const ROUTE_TABS: { id: PublicRouteId; label: string }[] = [
  { id: "pricing", label: "Pricing" },
  { id: "refund-policy", label: "Refund Policy" },
  { id: "privacy", label: "Privacy" },
  { id: "terms", label: "Terms" },
  { id: "contact", label: "Contact" },
];

export function PublicCompliancePages({
  route,
  plans,
  isAuthenticated,
  isProActive,
  proUntil,
  checkoutBusyCode,
  checkoutNotice,
  onNavigateRoute,
  onBackToApp,
  onBuyPlan,
}: PublicCompliancePagesProps) {
  const { isDark, toggleTheme } = useTheme();
  const monthlyPlan = plans.find((p) => p.code === "pro_30d") ?? {
    code: "pro_30d",
    name: "ArthaDesk Pro (30 Days)",
    amount_paise: 14900,
    currency: "INR",
    duration_days: 30,
    active: true,
  };
  const yearlyPlan = plans.find((p) => p.code === "pro_365d") ?? {
    code: "pro_365d",
    name: "ArthaDesk Pro (1 Year)",
    amount_paise: 99900,
    currency: "INR",
    duration_days: 365,
    active: true,
  };

  return (
    <div className="min-h-screen bg-[#F7F9FB] text-[#111827] transition-colors duration-200 dark:bg-[#0D1117] dark:text-slate-100">
      {/* Sticky Compliance Header */}
      <header className="safe-top-pad sticky top-0 z-30 border-b border-[#E5E7EB] bg-white/95 backdrop-blur-md dark:border-white/[0.08] dark:bg-[#151B23]/95">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBackToApp}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#F7F9FB] px-2.5 py-1.5 text-xs font-medium text-[#111827] transition hover:border-[#00B386]/50 dark:border-white/[0.1] dark:bg-[#0D1117] dark:text-slate-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to ArthaDesk</span>
            </button>
          </div>

          <nav className="hidden items-center gap-1 sm:flex">
            {ROUTE_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onNavigateRoute(tab.id)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  route === tab.id
                    ? "bg-[#00B386]/15 font-semibold text-[#00B386]"
                    : "text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F7F9FB] text-[#6B7280] transition hover:text-[#111827] dark:border-white/[0.1] dark:bg-[#0D1117] dark:text-slate-300 dark:hover:text-white"
          >
            {isDark ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Mobile route switcher */}
        <div className="flex items-center gap-1 overflow-x-auto border-t border-[#E5E7EB] px-4 py-2 no-scrollbar dark:border-white/[0.08] sm:hidden">
          {ROUTE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onNavigateRoute(tab.id)}
              className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium ${
                route === tab.id
                  ? "bg-[#00B386]/15 font-semibold text-[#00B386]"
                  : "text-[#6B7280] dark:text-[#8B949E]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        {route === "pricing" && (
          <div className="space-y-8">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#00B386]/30 bg-[#00B386]/10 px-3 py-1 text-xs font-semibold text-[#00B386]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Prepaid Pro Pass · Zero Auto-Debit</span>
              </div>
              <h1 className="font-display text-3xl font-bold tracking-tight text-[#111827] dark:text-white sm:text-4xl">
                Simple Prepaid Plans for Trade Journaling
              </h1>
              <p className="max-w-2xl text-sm text-[#6B7280] dark:text-[#8B949E]">
                One-time prepaid passes paid in INR via Razorpay (UPI, cards, or
                netbanking). No recurring mandates or automatic renewals.
              </p>
            </div>

            {isAuthenticated && isProActive && proUntil && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#00B386]/35 bg-[#00B386]/10 px-4 py-3 text-xs">
                <div className="flex items-center gap-2 font-medium text-[#00B386]">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>
                    ArthaDesk Pro Active until{" "}
                    <strong className="font-num">
                      {formatDateIN(proUntil.slice(0, 10))}
                    </strong>
                    . Purchasing again extends from your expiry date.
                  </span>
                </div>
              </div>
            )}

            {checkoutNotice && (
              <div
                className={`rounded-xl border px-4 py-3 text-xs font-medium ${
                  checkoutNotice.type === "ok"
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : checkoutNotice.type === "pending"
                    ? "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                    : "border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                }`}
              >
                {checkoutNotice.text}
              </div>
            )}

            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              {/* Free Tier */}
              <div className="flex flex-col justify-between rounded-2xl border border-[#E5E7EB] bg-white p-6 dark:border-white/[0.08] dark:bg-[#151B23]">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#6B7280] dark:text-[#8B949E]">
                    Free Tier
                  </span>
                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="font-num text-3xl font-bold text-[#111827] dark:text-white">
                      ₹0
                    </span>
                    <span className="text-xs text-[#6B7280] dark:text-[#8B949E]">
                      forever
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[#6B7280] dark:text-[#8B949E]">
                    Core multi-broker journaling & Demo Preview exploration.
                  </p>
                  <ul className="mt-5 space-y-2.5 text-xs text-[#374151] dark:text-slate-300">
                    {[
                      "1 Primary broker ledger + manual + Log Trade",
                      "Basic CSV/Excel (SheetJS) statement import",
                      "Latest 30 days or 50 recent entries (older entries archived safely)",
                      "Day-wise P&L calendar, Equity Curve & Monthly P&L",
                      "3/day ArthaChat Quant preview & Demo Preview mode",
                    ].map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#00B386]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={onBackToApp}
                  className="mt-6 w-full rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] px-4 py-2.5 text-xs font-semibold text-[#111827] transition hover:border-[#00B386]/50 dark:border-white/[0.1] dark:bg-[#0D1117] dark:text-white"
                >
                  Open Free Desk
                </button>
              </div>

              {/* Pro 30 Days */}
              <div className="flex flex-col justify-between rounded-2xl border border-[#E5E7EB] bg-white p-6 dark:border-white/[0.08] dark:bg-[#151B23]">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#00B386]">
                    Prepaid Pass · 30 Days
                  </span>
                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="font-num text-3xl font-bold text-[#111827] dark:text-white">
                      ₹{Math.round(monthlyPlan.amount_paise / 100)}
                    </span>
                    <span className="text-xs text-[#6B7280] dark:text-[#8B949E]">
                      / {monthlyPlan.duration_days} days · no auto-debit
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[#6B7280] dark:text-[#8B949E]">
                    Full analytics, OCR import, AI audit & cryptographic journal
                    tools.
                  </p>
                  <ul className="mt-5 space-y-2.5 text-xs text-[#374151] dark:text-slate-300">
                    {[
                      "Multi-broker accounts (Groww, Upstox, Angel One, Zerodha) & custom fee profiles",
                      "OCR Screenshot Sync (Tesseract) & Voice-to-Log trade entry",
                      "Unlimited trading history + Deep Analytics (Mistakes, Strategy, Expiry)",
                      "Unlimited Cloud AI ArthaChat, Strategy Vault & Bulk Import",
                      "Polygon Amoy Merkle proofs & CA ITR-3 CSV/PDF exports",
                    ].map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#00B386]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={checkoutBusyCode !== null}
                  onClick={() => onBuyPlan(monthlyPlan.code)}
                  className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#00B386] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#009e77] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  <span>
                    {checkoutBusyCode === monthlyPlan.code
                      ? "Opening Razorpay..."
                      : isProActive
                      ? "Extend +30 Days (₹149)"
                      : "Buy 30-Day Pro Pass (₹149)"}
                  </span>
                </button>
              </div>

              {/* Pro 1 Year */}
              <div className="relative flex flex-col justify-between rounded-2xl border-2 border-[#00B386] bg-white p-6 shadow-lg shadow-[#00B386]/10 dark:bg-[#151B23]">
                <span className="absolute -top-3 right-5 rounded-full bg-[#00B386] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                  Save 44%
                </span>
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#00B386]">
                    Prepaid Pass · 1 Year
                  </span>
                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="font-num text-3xl font-bold text-[#111827] dark:text-white">
                      ₹{Math.round(yearlyPlan.amount_paise / 100)}
                    </span>
                    <span className="text-xs text-[#6B7280] dark:text-[#8B949E]">
                      / {yearlyPlan.duration_days} days · no auto-debit
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[#6B7280] dark:text-[#8B949E]">
                    Full FY journaling, tax prep & analytics pass (~₹83/month).
                  </p>
                  <ul className="mt-5 space-y-2.5 text-xs text-[#374151] dark:text-slate-300">
                    {[
                      "Everything in 30-Day Pro Pass for a full year",
                      "Full financial year ITR-3 F&O turnover breakdown",
                      "Zero-PII verifiable journal batches across 365 days",
                      "Synced across Web & ArthaDesk Android APK",
                      "Prepaid pass — manual renewal only when you choose",
                    ].map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#00B386]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={checkoutBusyCode !== null}
                  onClick={() => onBuyPlan(yearlyPlan.code)}
                  className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#00B386] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#009e77] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  <span>
                    {checkoutBusyCode === yearlyPlan.code
                      ? "Opening Razorpay..."
                      : isProActive
                      ? "Extend +1 Year (₹999)"
                      : "Buy 1-Year Pro Pass (₹999)"}
                  </span>
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-[#E5E7EB] bg-white px-4 py-3 text-xs text-[#6B7280] dark:border-white/[0.08] dark:bg-[#151B23] dark:text-[#8B949E]">
              <strong className="text-[#111827] dark:text-slate-200">
                Non-Advisory Software Notice:
              </strong>{" "}
              ArthaDesk provides post-trade journaling, tax estimation, behavioral
              pattern analysis, and record-integrity tools strictly for personal
              bookkeeping and analytics. ArthaDesk does not provide stock tips,
              buy/sell signals, price forecasts, or SEBI-regulated investment advice.
            </div>
          </div>
        )}

        {route === "refund-policy" && (
          <article className="space-y-5 rounded-2xl border border-[#E5E7EB] bg-white p-6 text-sm leading-relaxed text-[#374151] dark:border-white/[0.08] dark:bg-[#151B23] dark:text-slate-300 sm:p-8">
            <h1 className="font-display text-2xl font-bold text-[#111827] dark:text-white">
              Cancellation &amp; Refund Policy
            </h1>
            <p className="text-xs text-[#6B7280] dark:text-[#8B949E]">
              Last updated: December 2026 · Applies to ArthaDesk Pro Prepaid Passes
            </p>
            <section className="space-y-2">
              <h2 className="font-display text-base font-semibold text-[#111827] dark:text-white">
                1. Prepaid Passes (No Auto-Renewal / Cancellation Needed)
              </h2>
              <p className="text-xs">
                ArthaDesk Pro Passes (₹149 for 30 days and ₹999 for 1 year) are
                strictly one-time prepaid passes. There are no recurring
                subscriptions, UPI autopay mandates, or automatic card debits, so
                you never need to cancel to avoid future charges.
              </p>
            </section>
            <section className="space-y-2">
              <h2 className="font-display text-base font-semibold text-[#111827] dark:text-white">
                2. Digital Activation &amp; Refund Eligibility
              </h2>
              <p className="text-xs">
                Because digital software tools activate immediately upon order
                confirmation, completed prepaid passes are generally non-refundable
                once activated. However, full refunds are issued in the following
                cases:
              </p>
              <ul className="list-disc space-y-1 pl-5 text-xs">
                <li>
                  Duplicate debit or multiple charges for the same Pro Pass period.
                </li>
                <li>
                  Payment debited from your bank/UPI without Pro Pass activation
                  within 24 hours.
                </li>
                <li>
                  Verified technical defect preventing core journaling access that
                  cannot be resolved within 72 hours.
                </li>
              </ul>
            </section>
            <section className="space-y-2">
              <h2 className="font-display text-base font-semibold text-[#111827] dark:text-white">
                3. How to Request a Refund &amp; Timeline
              </h2>
              <p className="text-xs">
                Email{" "}
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="font-semibold text-[#00B386] hover:underline"
                >
                  {SUPPORT_EMAIL}
                </a>{" "}
                within 7 days of the transaction with your registered email and
                Razorpay Order/Payment ID. Approved refunds are processed back to the
                original payment method within{" "}
                <strong>5–7 business days</strong>.
              </p>
            </section>
          </article>
        )}

        {route === "contact" && (
          <article className="space-y-6 rounded-2xl border border-[#E5E7EB] bg-white p-6 text-sm leading-relaxed text-[#374151] dark:border-white/[0.08] dark:bg-[#151B23] dark:text-slate-300 sm:p-8">
            <h1 className="font-display text-2xl font-bold text-[#111827] dark:text-white">
              Contact &amp; Support
            </h1>
            <p className="text-xs text-[#6B7280] dark:text-[#8B949E]">
              Questions about your Pro Pass, Razorpay payment verification, data
              exports, or bug reports? Reach out directly below.
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] p-4 dark:border-white/[0.08] dark:bg-[#0D1117]">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#111827] dark:text-white">
                  <Mail className="h-4 w-4 text-[#00B386]" />
                  <span>Support Email</span>
                </div>
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="mt-2 block font-num text-sm font-semibold text-[#00B386] hover:underline"
                >
                  {SUPPORT_EMAIL}
                </a>
                <p className="mt-1 text-xs text-[#6B7280] dark:text-[#8B949E]">
                  Typical response time: 24–48 business hours (Mon–Sat, IST).
                </p>
              </div>
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] p-4 dark:border-white/[0.08] dark:bg-[#0D1117]">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#111827] dark:text-white">
                  <Github className="h-4 w-4 text-[#00B386]" />
                  <span>Application Details</span>
                </div>
                <p className="mt-2 text-xs font-medium text-[#111827] dark:text-slate-200">
                  ArthaDesk — Multi-Broker Trade Journal &amp; Capital Analytics
                </p>
                <p className="mt-1 text-xs text-[#6B7280] dark:text-[#8B949E]">
                  Maintained by Ankit Pareek · India (`INR`)
                </p>
              </div>
            </div>
          </article>
        )}

        {route === "privacy" && (
          <article className="space-y-5 rounded-2xl border border-[#E5E7EB] bg-white p-6 text-sm leading-relaxed text-[#374151] dark:border-white/[0.08] dark:bg-[#151B23] dark:text-slate-300 sm:p-8">
            <h1 className="font-display text-2xl font-bold text-[#111827] dark:text-white">
              Privacy Policy
            </h1>
            <p className="text-xs text-[#6B7280] dark:text-[#8B949E]">
              ArthaDesk respects your trading data privacy and follows DPDP-aligned
              minimization principles.
            </p>
            <section className="space-y-2 text-xs">
              <h2 className="font-display text-base font-semibold text-[#111827] dark:text-white">
                1. Data Collected &amp; Isolation
              </h2>
              <p>
                When signed in, your trades, capital entries, and strategy notes are
                stored inside Supabase PostgreSQL isolated via Row Level Security
                (`auth.uid() = user_id`). ArthaDesk never asks for or stores broker
                login passwords or Demat credentials.
              </p>
            </section>
            <section className="space-y-2 text-xs">
              <h2 className="font-display text-base font-semibold text-[#111827] dark:text-white">
                2. Payments &amp; Cryptographic Proofs
              </h2>
              <p>
                Payments are processed securely via Razorpay; ArthaDesk stores only
                Razorpay order/payment reference IDs and pass expiry timestamps —
                never card numbers, CVVs, or UPI PINs. Optional Polygon proof
                batches anchor only salted SHA-256 Merkle roots with zero personal or
                broker identifiers on-chain.
              </p>
            </section>
            <section className="space-y-2 text-xs">
              <h2 className="font-display text-base font-semibold text-[#111827] dark:text-white">
                3. Account Deletion &amp; Data Requests
              </h2>
              <p>
                You can reset or export your ledger JSON anytime from your desk, or
                email{" "}
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="font-semibold text-[#00B386] hover:underline"
                >
                  {SUPPORT_EMAIL}
                </a>{" "}
                for permanent account deletion.
              </p>
            </section>
          </article>
        )}

        {route === "terms" && (
          <article className="space-y-5 rounded-2xl border border-[#E5E7EB] bg-white p-6 text-sm leading-relaxed text-[#374151] dark:border-white/[0.08] dark:bg-[#151B23] dark:text-slate-300 sm:p-8">
            <h1 className="font-display text-2xl font-bold text-[#111827] dark:text-white">
              Terms of Service
            </h1>
            <p className="text-xs text-[#6B7280] dark:text-[#8B949E]">
              By using ArthaDesk web or Android applications, you agree to the
              terms below.
            </p>
            <section className="space-y-2 text-xs">
              <h2 className="font-display text-base font-semibold text-[#111827] dark:text-white">
                1. Non-Advisory Software Tool Only
              </h2>
              <p>
                ArthaDesk is solely a personal trade journaling, P&amp;L analytics,
                tax calculation, and post-trade behavioral reflection utility. It is
                not registered with SEBI as an Investment Adviser or Research Analyst
                and provides zero buy/sell calls, tips, or price predictions.
              </p>
            </section>
            <section className="space-y-2 text-xs">
              <h2 className="font-display text-base font-semibold text-[#111827] dark:text-white">
                2. Prepaid Pro Passes
              </h2>
              <p>
                Pro Passes unlock software convenience features for a fixed prepaid
                window (30 days or 365 days) without auto-renewal. Extending an active
                pass adds the new duration to your existing expiry timestamp.
              </p>
            </section>
            <section className="space-y-2 text-xs">
              <h2 className="font-display text-base font-semibold text-[#111827] dark:text-white">
                3. Accuracy &amp; Statutory Filings
              </h2>
              <p>
                Brokerage and tax estimates are computed from standard rules or your
                custom fee profiles for journal tracking. Always verify final ITR
                filings against your official broker Tax P&amp;L statements and with a
                qualified Chartered Accountant.
              </p>
            </section>
          </article>
        )}
      </main>

      <footer className="border-t border-[#E5E7EB] bg-white py-6 text-xs text-[#6B7280] dark:border-white/[0.08] dark:bg-[#151B23]/70 dark:text-[#8B949E]">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 sm:px-6">
          <span>ArthaDesk · Non-advisory trade journaling &amp; analytics</span>
          <div className="flex flex-wrap items-center gap-4">
            {ROUTE_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => onNavigateRoute(tab.id)}
                className={`transition hover:text-[#00B386] ${
                  route === tab.id ? "font-semibold text-[#00B386]" : ""
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
