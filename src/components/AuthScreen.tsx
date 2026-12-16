import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  TrendingUp,
} from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";

const AUTH_TIMEOUT_MS = 15000;

function getSubpathRedirectUrl(): string {
  return new URL(import.meta.env.BASE_URL || "/", window.location.origin).toString();
}

function withAuthTimeout<T>(
  promise: Promise<T>,
  label: string,
  timeoutMs = AUTH_TIMEOUT_MS,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(
        new Error(
          `${label} timed out after ${Math.round(timeoutMs / 1000)}s. Please check your internet connection or Supabase configuration and try again.`,
        ),
      );
    }, timeoutMs);

    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function readOAuthUrlError(): string | null {
  const searchParams = new URLSearchParams(window.location.search);
  const rawHash = window.location.hash.startsWith("#")
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashQuery = rawHash.includes("?")
    ? rawHash.slice(rawHash.indexOf("?") + 1)
    : rawHash;
  const hashParams = new URLSearchParams(hashQuery);

  const error = searchParams.get("error") || hashParams.get("error");
  const errorCode =
    searchParams.get("error_code") || hashParams.get("error_code");
  const errorDescription =
    searchParams.get("error_description") || hashParams.get("error_description");

  if (!error && !errorCode && !errorDescription) {
    return null;
  }

  const normalizedDesc = (errorDescription || "").replace(/\+/g, " ").trim();
  const codeOrError = (errorCode || error || "").trim();

  if (
    codeOrError === "bad_oauth_state" ||
    normalizedDesc.toLowerCase().includes("oauth state")
  ) {
    return "Google sign-in session expired or cookies were blocked by your browser — disable Shields/ad-blockers and click Continue with Google again.";
  }

  if (normalizedDesc && codeOrError) {
    return `${normalizedDesc} (${codeOrError})`;
  }
  return normalizedDesc || `Authentication failed (${codeOrError}).`;
}

interface AuthScreenProps {
  onEnterDemo: () => void;
  onBackToLanding?: () => void;
  hasActiveDemoSession?: boolean;
}

type AuthMode = "signin" | "signup" | "forgot";

const PREVIEW_DAYS = [
  { d: "01", pnl: "+8.2k", pos: true },
  { d: "02", pnl: "+3.8k", pos: true },
  { d: "03", pnl: "-3.3k", pos: false },
  { d: "04", pnl: "+13.9k", pos: true },
  { d: "07", pnl: "-2.0k", pos: false },
  { d: "08", pnl: "+6.6k", pos: true },
  { d: "09", pnl: "+8.0k", pos: true },
  { d: "10", pnl: "+10.9k", pos: true },
  { d: "11", pnl: "-2.5k", pos: false },
  { d: "14", pnl: "+5.7k", pos: true },
  { d: "15", pnl: "+9.5k", pos: true },
  { d: "25", pnl: "Holiday", holiday: true },
];

export function AuthScreen({
  onEnterDemo,
  onBackToLanding,
  hasActiveDemoSession = false,
}: AuthScreenProps) {
  const { isDark, toggleTheme } = useTheme();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const oauthErr = readOAuthUrlError();
    if (oauthErr) {
      setError(oauthErr);
      setNotice("");
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      setError(
        "Supabase configuration missing in this build (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY). Check your deployment secrets or use Demo Workspace below.",
      );
      return;
    }

    setLoading(true);
    setError("");
    setNotice("");

    try {
      const redirectTo = getSubpathRedirectUrl();
      if (mode === "signin") {
        const { error: err } = await withAuthTimeout(
          supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          }),
          "Sign-in",
        );
        if (err) throw err;
      } else if (mode === "signup") {
        const { data, error: err } = await withAuthTimeout(
          supabase.auth.signUp({
            email: email.trim(),
            password,
            options: {
              emailRedirectTo: redirectTo,
            },
          }),
          "Account creation",
        );
        if (err) throw err;
        if (data.session) {
          setNotice("Account ready! Entering My Real Desk...");
        } else if (data.user) {
          setNotice(
            "Account created. Please check your email inbox and click the confirmation link before signing in.",
          );
        }
      } else {
        const { error: err } = await withAuthTimeout(
          supabase.auth.resetPasswordForEmail(email.trim(), {
            redirectTo,
          }),
          "Password reset",
        );
        if (err) throw err;
        setNotice("Password reset link sent to your email address.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      setError(
        "Supabase configuration missing in this build (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY). Google OAuth cannot start without deployment secrets.",
      );
      return;
    }
    setLoading(true);
    setError("");
    setNotice("");
    try {
      const redirectTo = getSubpathRedirectUrl();
      const { error: err } = await withAuthTimeout(
        supabase.auth.signInWithOAuth({
          provider: "google",
          options: {
            redirectTo,
          },
        }),
        "Google sign-in",
      );
      if (err) throw err;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090B0F] text-[#E6E9EF] lg:grid lg:grid-cols-12">
      {/* Left Desk Showcase */}
      <div className="relative hidden flex-col justify-between overflow-hidden border-r border-[#1C212C] bg-[#090B0F] bg-terminal-grid p-10 lg:col-span-7 lg:flex xl:p-14">
        {/* Subtle emerald ambient glow */}
        <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-[#00D09C]/10 blur-[120px]" />
        <div className="pointer-events-none absolute -bottom-32 right-0 h-80 w-80 rounded-full bg-indigo-500/8 blur-[120px]" />

        {/* Brand Header */}
        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#00D09C]/35 bg-[#00D09C]/10 text-[#00D09C]">
              <TrendingUp className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-semibold tracking-tight text-white">
                  TradeLedger <span className="text-[#00D09C]">IN</span>
                </span>
                <span className="rounded border border-[#262C3A] bg-[#131720] px-1.5 py-0.5 font-num text-[10px] font-medium text-slate-400">
                  NSE · BSE
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Multi-Broker Capital &amp; F&amp;O Journal
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-[#1E2430] bg-[#10131A] px-3 py-1 text-[11px] text-slate-400">
            <span className="h-1.5 w-1.5 rounded-full bg-[#00D09C]" />
            <span>Groww · Upstox · Angel One · Zerodha</span>
          </div>
        </div>

        {/* Center Terminal Preview */}
        <div className="relative z-10 my-auto max-w-xl space-y-6 py-8">
          <div className="space-y-3">
            <h1 className="text-3xl font-semibold leading-tight tracking-tight text-white xl:text-4xl">
              Track every rupee across brokers without{" "}
              <span className="text-[#00D09C]">capital distortion</span>.
            </h1>
            <p className="text-sm leading-relaxed text-slate-400">
              Separate deposits and payouts from realized trading P&amp;L. Built
              around Groww as your primary F&amp;O desk, unified with Upstox,
              Angel One, and Zerodha.
            </p>
          </div>

          {/* Authentic Mini Terminal Snapshot */}
          <div className="rounded-2xl border border-[#1E2430] bg-[#10131A]/95 p-5 shadow-2xl shadow-black/60">
            <div className="flex items-center justify-between border-b border-[#1C212C] pb-3.5">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  Combined Desk Equity
                </p>
                <p className="font-num mt-0.5 text-2xl font-semibold text-white">
                  ₹7,41,850.00
                </p>
              </div>
              <div className="text-right">
                <span className="inline-flex items-center rounded-md bg-[#00D09C]/12 px-2 py-0.5 font-num text-xs font-semibold text-[#00D09C]">
                  +14.13% ROI
                </span>
                <p className="mt-1 font-num text-[11px] text-slate-400">
                  Net P&amp;L: +₹91,850.00
                </p>
              </div>
            </div>

            {/* Broker Strip */}
            <div className="mt-3.5 grid grid-cols-4 gap-2 text-[11px]">
              <div className="rounded-lg border border-[#00D09C]/25 bg-[#00D09C]/5 p-2">
                <div className="flex items-center gap-1.5 text-[#00D09C]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#00D09C]" />
                  <span className="font-medium">Groww ★</span>
                </div>
                <p className="font-num mt-1 font-semibold text-white">
                  ₹3.44L
                </p>
              </div>
              <div className="rounded-lg border border-[#1E2430] bg-[#141821] p-2">
                <div className="flex items-center gap-1.5 text-purple-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-purple-400" />
                  <span className="font-medium">Upstox</span>
                </div>
                <p className="font-num mt-1 font-semibold text-white">
                  ₹1.28L
                </p>
              </div>
              <div className="rounded-lg border border-[#1E2430] bg-[#141821] p-2">
                <div className="flex items-center gap-1.5 text-orange-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
                  <span className="font-medium">Angel One</span>
                </div>
                <p className="font-num mt-1 font-semibold text-white">
                  ₹88.8k
                </p>
              </div>
              <div className="rounded-lg border border-[#1E2430] bg-[#141821] p-2">
                <div className="flex items-center gap-1.5 text-[#6BA5EB]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#387ED1]" />
                  <span className="font-medium">Zerodha</span>
                </div>
                <p className="font-num mt-1 font-semibold text-white">
                  ₹1.81L
                </p>
              </div>
            </div>

            {/* Mini Calendar Heatmap */}
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between text-[11px] text-slate-500">
                <span>Day-Wise P&amp;L Heatmap</span>
                <span className="font-num text-slate-400">75.0% Win Days</span>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {PREVIEW_DAYS.map((item) => (
                  <div
                    key={item.d}
                    className={`rounded-md border px-2 py-1.5 ${
                      item.holiday
                        ? "border-amber-500/30 bg-amber-500/10"
                        : item.pos
                        ? "border-[#00D09C]/30 bg-[#00D09C]/10"
                        : "border-red-500/30 bg-red-500/10"
                    }`}
                  >
                    <p className="font-num text-[10px] text-slate-400">
                      {item.d}
                    </p>
                    <p
                      className={`font-num truncate text-[11px] font-semibold ${
                        item.holiday
                          ? "text-amber-300"
                          : item.pos
                          ? "text-[#00D09C]"
                          : "text-red-400"
                      }`}
                    >
                      {item.pnl}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Security Line */}
        <div className="relative z-10 flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#00D09C]" />
            <span>
              PostgreSQL Row Level Security · Broker tokens stay in Edge Secrets
            </span>
          </div>
          <span className="font-num">INR ₹ · en-IN</span>
        </div>
      </div>

      {/* Right Auth Panel */}
      <div className="relative flex min-h-screen flex-col justify-center bg-[#F8FAFC] px-6 py-10 text-[#0F172A] transition-colors duration-200 dark:bg-[#0D1017] dark:text-[#E6E9EF] sm:px-12 lg:col-span-5 xl:px-16">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
          className="absolute right-6 top-6 flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:text-slate-900 dark:border-[#242A37] dark:bg-[#131720] dark:text-slate-300 dark:hover:text-white"
        >
          {isDark ? (
            <Sun className="h-4 w-4 text-amber-300" />
          ) : (
            <Moon className="h-4 w-4 text-slate-700" />
          )}
        </button>

        <div className="mx-auto w-full max-w-md space-y-6">
          {/* Mobile Brand */}
          <div className="flex items-center gap-2.5 lg:hidden">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#00D09C]">
              <TrendingUp className="h-4 w-4" />
            </div>
            <span className="font-display text-base text-slate-900 dark:text-white">
              <strong className="font-bold">ARTHA</strong>
              <span className="font-light">DESK</span>
            </span>
          </div>

          {/* Heading */}
          <div>
            {onBackToLanding && (
              <button
                type="button"
                onClick={onBackToLanding}
                className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              >
                <span>← Back to ArthaDesk</span>
              </button>
            )}
            <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {mode === "signin"
                ? "Sign in to your desk"
                : mode === "signup"
                ? "Create your trading desk"
                : "Reset your password"}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {mode === "signin"
                ? "Access your multi-broker ledger and synced Groww positions."
                : mode === "signup"
                ? "Auto-seeds Groww (Primary), Upstox, Angel One & Zerodha."
                : "We will email you a secure password recovery link."}
            </p>
          </div>

          {/* Sign In / Sign Up Tabs */}
          {mode !== "forgot" && (
            <div className="grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-[#1E2430] dark:bg-[#090B0F]">
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setError("");
                  setNotice("");
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === "signin"
                    ? "bg-white text-slate-900 shadow-sm dark:bg-[#181D27] dark:text-white"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setError("");
                  setNotice("");
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition ${
                  mode === "signup"
                    ? "bg-white text-slate-900 shadow-sm dark:bg-[#181D27] dark:text-white"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {/* Alerts */}
          {error && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-500/35 dark:bg-red-500/10 dark:text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {notice && (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#6EE7C8]">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {/* Google OAuth Button */}
          {mode !== "forgot" && (
            <>
              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleLogin}
                className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60 dark:border-[#242A37] dark:bg-[#141821] dark:text-white dark:shadow-none dark:hover:border-[#343C4F] dark:hover:bg-[#191E2A]"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>

              <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
                <div className="h-px flex-1 bg-slate-200 dark:bg-[#1E2430]" />
                <span>or email</span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-[#1E2430]" />
              </div>
            </>
          )}

          {/* Email / Password Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400 dark:text-slate-500" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@domain.com"
                  className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder-slate-400 transition focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600 dark:focus:border-[#00D09C]/60"
                />
              </div>
            </div>

            {mode !== "forgot" && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Password
                  </label>
                  {mode === "signin" && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode("forgot");
                        setError("");
                        setNotice("");
                      }}
                      className="text-xs text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-[#00D09C]"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400 dark:text-slate-500" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder-slate-400 transition focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600 dark:focus:border-[#00D09C]/60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-2.5 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60 dark:bg-[#00D09C] dark:text-[#06120E] dark:hover:bg-[#19DFAD]"
            >
              <span>
                {loading
                  ? "Please wait..."
                  : mode === "signin"
                  ? "Sign In"
                  : mode === "signup"
                  ? "Create Account"
                  : "Send Reset Link"}
              </span>
              {!loading && <ArrowRight className="h-4 w-4" />}
            </button>

            {mode === "forgot" && (
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setError("");
                  setNotice("");
                }}
                className="w-full text-center text-xs font-medium text-slate-400 hover:text-white"
              >
                ← Back to Sign In
              </button>
            )}
          </form>

          {/* Guest Demo Mode Divider & CTA */}
          <div className="space-y-3 border-t border-slate-200 pt-5 dark:border-[#1C212C]">
            <button
              type="button"
              onClick={onEnterDemo}
              className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-left shadow-sm transition hover:border-emerald-400 hover:bg-slate-50 dark:border-[#242A37] dark:bg-[#131720] dark:shadow-none dark:hover:border-[#00D09C]/40 dark:hover:bg-[#161B26]"
            >
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  {hasActiveDemoSession
                    ? "Return to Demo Workspace"
                    : "Explore Demo Workspace (No Login)"}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Pre-loaded Groww, Upstox, Angel One &amp; Zerodha ledger in LocalStorage
                </p>
              </div>
              <ArrowRight className="h-4 w-4 shrink-0 text-emerald-600 dark:text-[#00D09C]" />
            </button>

            {!isSupabaseConfigured && (
              <p className="text-[11px] leading-relaxed text-slate-500">
                Cloud Auth is offline because <code className="text-slate-400">VITE_SUPABASE_URL</code> is not set in <code className="text-slate-400">.env</code>. Demo Workspace works offline with full functionality.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
