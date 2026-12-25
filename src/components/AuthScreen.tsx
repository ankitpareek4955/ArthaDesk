import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  TrendingUp,
  User as UserIcon,
  X,
} from "lucide-react";
import { Browser } from "@capacitor/browser";
import { useTheme } from "../context/ThemeContext";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";
import type { BrokerName } from "../types/trading";
import { isNativeApp } from "../utils/nativePlatform";

const AUTH_TIMEOUT_MS = 15000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const BROKER_CHOICES: {
  name: BrokerName;
  dotColor: string;
  activeBorder: string;
  activeBg: string;
  activeText: string;
}[] = [
  {
    name: "Groww",
    dotColor: "#00D09C",
    activeBorder: "border-emerald-500/70 dark:border-[#00D09C]/70",
    activeBg: "bg-emerald-50 dark:bg-[#00D09C]/15",
    activeText: "text-emerald-800 dark:text-[#6EE7C8]",
  },
  {
    name: "Upstox",
    dotColor: "#8B5CF6",
    activeBorder: "border-purple-500/70 dark:border-purple-400/70",
    activeBg: "bg-purple-50 dark:bg-purple-500/15",
    activeText: "text-purple-800 dark:text-purple-200",
  },
  {
    name: "Angel One",
    dotColor: "#F97316",
    activeBorder: "border-orange-500/70 dark:border-orange-400/70",
    activeBg: "bg-orange-50 dark:bg-orange-500/15",
    activeText: "text-orange-800 dark:text-orange-200",
  },
  {
    name: "Zerodha",
    dotColor: "#387ED1",
    activeBorder: "border-sky-500/70 dark:border-[#387ED1]/80",
    activeBg: "bg-sky-50 dark:bg-[#387ED1]/15",
    activeText: "text-sky-800 dark:text-sky-200",
  },
];

function getSubpathRedirectUrl(): string {
  return new URL(
    import.meta.env.BASE_URL || "/",
    window.location.origin,
  ).toString();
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

export type AuthMode = "signin" | "signup" | "forgot" | "recovery";

interface AuthScreenProps {
  onEnterDemo: () => void;
  onBackToLanding?: () => void;
  hasActiveDemoSession?: boolean;
  initialMode?: AuthMode;
  onPasswordResetComplete?: () => void;
  noticeMessage?: string | null;
}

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
  initialMode = "signin",
  onPasswordResetComplete,
  noticeMessage = null,
}: AuthScreenProps) {
  const { isDark, toggleTheme } = useTheme();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [selectedPrimaryBroker, setSelectedPrimaryBroker] =
    useState<BrokerName>("Groww");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (initialMode === "recovery") {
      setMode("recovery");
    }
  }, [initialMode]);

  useEffect(() => {
    const oauthErr = readOAuthUrlError();
    if (oauthErr) {
      setError(oauthErr);
      setNotice("");
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  const trimmedEmail = email.trim();
  const hasTypedEmail = trimmedEmail.length > 0;
  const isEmailValid = EMAIL_REGEX.test(trimmedEmail);

  const passwordChecks = useMemo(() => {
    const hasMinLen = password.length >= 8;
    const hasUpper = /[A-Z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    const passed = [hasMinLen, hasUpper, hasNumber].filter(Boolean).length;
    const strength: "Weak" | "Fair" | "Strong" =
      passed <= 1 ? "Weak" : passed === 2 ? "Fair" : "Strong";
    return {
      hasMinLen,
      hasUpper,
      hasNumber,
      passed,
      strength,
      allValid: hasMinLen && hasUpper && hasNumber,
    };
  }, [password]);

  const hasTypedConfirm = confirmPassword.length > 0;
  const passwordsMatch =
    password.length > 0 && confirmPassword === password;

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError("");
    setNotice("");
    setPassword("");
    setConfirmPassword("");
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      setError(
        "Supabase configuration missing in this build (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY). Check your deployment secrets or use Demo Workspace below.",
      );
      return;
    }

    if (mode !== "recovery" && !isEmailValid) {
      setError("Please enter a valid email address.");
      return;
    }

    if (mode === "signup") {
      if (!firstName.trim() || !lastName.trim()) {
        setError("Please enter both your First Name and Last Name.");
        return;
      }
      if (!passwordChecks.allValid) {
        setError(
          "Password must be at least 8 characters and include 1 uppercase letter and 1 number.",
        );
        return;
      }
      if (!passwordsMatch) {
        setError("Passwords do not match. Please verify both fields.");
        return;
      }
    }

    if (mode === "recovery") {
      if (!passwordChecks.allValid) {
        setError(
          "New password must be at least 8 characters and include 1 uppercase letter and 1 number.",
        );
        return;
      }
      if (!passwordsMatch) {
        setError("Passwords do not match. Please verify both fields.");
        return;
      }
    }

    setLoading(true);
    setError("");
    setNotice("");

    try {
      const redirectTo = getSubpathRedirectUrl();
      if (mode === "signin") {
        const { error: err } = await withAuthTimeout(
          supabase.auth.signInWithPassword({
            email: trimmedEmail,
            password,
          }),
          "Sign-in",
        );
        if (err) throw err;
      } else if (mode === "signup") {
        const trimmedFirst = firstName.trim();
        const trimmedLast = lastName.trim();
        const { data, error: err } = await withAuthTimeout(
          supabase.auth.signUp({
            email: trimmedEmail,
            password,
            options: {
              emailRedirectTo: redirectTo,
              data: {
                first_name: trimmedFirst,
                last_name: trimmedLast,
                full_name: `${trimmedFirst} ${trimmedLast}`.trim(),
                primary_broker: selectedPrimaryBroker,
              },
            },
          }),
          "Account creation",
        );
        if (err) throw err;
        if (data.session) {
          setNotice("Account ready! Entering My Real Desk...");
        } else if (data.user) {
          setNotice(
            `Account created with ${selectedPrimaryBroker} as Primary Broker. Check your email inbox and click the confirmation link before signing in.`,
          );
        }
      } else if (mode === "forgot") {
        const { error: err } = await withAuthTimeout(
          supabase.auth.resetPasswordForEmail(trimmedEmail, {
            redirectTo,
          }),
          "Password reset",
        );
        if (err) throw err;
        setNotice("Password reset link sent! Check your inbox to set a new password.");
      } else {
        const { error: err } = await withAuthTimeout(
          supabase.auth.updateUser({ password }),
          "Password update",
        );
        if (err) throw err;
        window.history.replaceState({}, document.title, window.location.pathname);
        setNotice("Password updated! Entering My Real Desk...");
        window.setTimeout(() => {
          onPasswordResetComplete?.();
        }, 700);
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
      if (isNativeApp()) {
        const { data, error: err } = await withAuthTimeout(
          supabase.auth.signInWithOAuth({
            provider: "google",
            options: {
              redirectTo: "com.arthadesk.app://auth-callback",
              skipBrowserRedirect: true,
            },
          }),
          "Google sign-in",
        );
        if (err) throw err;
        if (data?.url) {
          await Browser.open({
            url: data.url,
            toolbarColor: "#080D16",
          });
        }
        return;
      }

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

  const showPasswordMeter = mode === "signup" || mode === "recovery";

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
                <span className="inline-flex items-center rounded-md bg-[#00D09C]/15 px-2 py-0.5 font-num text-xs font-semibold text-[#00D09C]">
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
              PostgreSQL Row Level Security · Zero paid broker APIs needed
            </span>
          </div>
          <span className="font-num">INR ₹ · en-IN</span>
        </div>
      </div>

      {/* Right Auth Panel */}
      <div className="relative flex min-h-screen flex-col justify-center bg-[#F8FAFC] px-6 py-10 text-[#0F172A] transition-colors duration-200 dark:bg-[#0D1017] dark:text-[#E6E9EF] sm:px-10 lg:col-span-5 xl:px-14">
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

        <div className="mx-auto w-full max-w-md space-y-5">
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
                className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              >
                <span>← Back to ArthaDesk</span>
              </button>
            )}
            <div className="flex items-center gap-2">
              <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500 dark:bg-[#00D09C]" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-[#00D09C]">
                {mode === "signin"
                  ? "Welcome Back"
                  : mode === "signup"
                  ? "Fintech Onboarding"
                  : mode === "forgot"
                  ? "Account Recovery"
                  : "Security Update"}
              </span>
            </div>
            <h2 className="font-display mt-1 text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {mode === "signin"
                ? "Sign in to your desk"
                : mode === "signup"
                ? "Create your trading desk"
                : mode === "forgot"
                ? "Reset your password"
                : "Set new password"}
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {mode === "signin"
                ? "Access your multi-broker capital ledger and P&L calendar."
                : mode === "signup"
                ? `Auto-seeds all 4 brokers with ${selectedPrimaryBroker} set as Primary.`
                : mode === "forgot"
                ? "We will email you a secure password recovery link."
                : "Choose a strong new password for your ArthaDesk account."}
            </p>
          </div>

          {/* Optional Notice Banner (e.g. Purchase Pro Pass requires login) */}
          {noticeMessage && (
            <div className="flex items-start gap-2 rounded-xl border border-[#00B386]/35 bg-[#00B386]/10 px-3.5 py-2.5 text-xs font-medium text-emerald-800 dark:text-[#6EE7C8]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#00B386]" />
              <span>{noticeMessage}</span>
            </div>
          )}

          {/* Sign In / Create Account Tabs */}
          {(mode === "signin" || mode === "signup") && (
            <div className="grid grid-cols-2 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-[#1E2430] dark:bg-[#090B0F]">
              <button
                type="button"
                onClick={() => switchMode("signin")}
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
                onClick={() => switchMode("signup")}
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
          {(mode === "signin" || mode === "signup") && (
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
                <span>
                  {mode === "signup" ? "or register with email" : "or email"}
                </span>
                <div className="h-px flex-1 bg-slate-200 dark:bg-[#1E2430]" />
              </div>
            </>
          )}

          {/* Main Auth Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
            {/* Create Account: First & Last Name */}
            {mode === "signup" && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    First Name
                  </label>
                  <div className="relative">
                    <UserIcon className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400 dark:text-slate-500" />
                    <input
                      type="text"
                      required
                      autoComplete="given-name"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Ankit"
                      className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-900 placeholder-slate-400 transition focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600 dark:focus:border-[#00D09C]/60 dark:focus:ring-[#00D09C]/10"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Last Name
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="family-name"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Pareek"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 transition focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600 dark:focus:border-[#00D09C]/60 dark:focus:ring-[#00D09C]/10"
                  />
                </div>
              </div>
            )}

            {/* Email Address (all modes except Set New Password recovery) */}
            {mode !== "recovery" && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Email address
                  </label>
                  {mode === "signup" && hasTypedEmail && (
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                        isEmailValid
                          ? "text-emerald-600 dark:text-[#00D09C]"
                          : "text-red-500 dark:text-red-400"
                      }`}
                    >
                      {isEmailValid ? (
                        <>
                          <Check className="h-3 w-3" />
                          <span>Valid email</span>
                        </>
                      ) : (
                        <>
                          <X className="h-3 w-3" />
                          <span>Invalid email format</span>
                        </>
                      )}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400 dark:text-slate-500" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className={`w-full rounded-xl border bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder-slate-400 transition focus:outline-none focus:ring-2 dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600 ${
                      mode === "signup" && hasTypedEmail && !isEmailValid
                        ? "border-red-300 focus:border-red-500 focus:ring-red-500/15 dark:border-red-500/50 dark:focus:border-red-400 dark:focus:ring-red-500/10"
                        : "border-slate-200 focus:border-emerald-500 focus:ring-emerald-500/15 dark:border-[#222835] dark:focus:border-[#00D09C]/60 dark:focus:ring-[#00D09C]/10"
                    }`}
                  />
                </div>
              </div>
            )}

            {/* Create Account: Primary Broker Choice */}
            {mode === "signup" && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Primary Broker Choice
                  </label>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Marked as Primary on login
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {BROKER_CHOICES.map((broker) => {
                    const active = selectedPrimaryBroker === broker.name;
                    return (
                      <button
                        key={broker.name}
                        type="button"
                        onClick={() => setSelectedPrimaryBroker(broker.name)}
                        className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition ${
                          active
                            ? `${broker.activeBorder} ${broker.activeBg} ${broker.activeText} shadow-sm`
                            : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-[#222835] dark:bg-[#090B0F] dark:text-slate-400 dark:hover:border-[#323B4F] dark:hover:text-slate-200"
                        }`}
                      >
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: broker.dotColor }}
                        />
                        <span className="truncate">{broker.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Password / New Password */}
            {mode !== "forgot" && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {mode === "signin" ? "Password" : "New Password"}
                  </label>
                  {mode === "signin" && (
                    <button
                      type="button"
                      onClick={() => switchMode("forgot")}
                      className="text-xs text-slate-500 hover:text-emerald-600 dark:text-slate-400 dark:hover:text-[#00D09C]"
                    >
                      Forgot password?
                    </button>
                  )}
                  {showPasswordMeter && password.length > 0 && (
                    <span
                      className={`text-[11px] font-semibold ${
                        passwordChecks.strength === "Strong"
                          ? "text-emerald-600 dark:text-[#00D09C]"
                          : passwordChecks.strength === "Fair"
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-red-500 dark:text-red-400"
                      }`}
                    >
                      {passwordChecks.strength}
                    </span>
                  )}
                </div>

                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400 dark:text-slate-500" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={mode === "signin" ? 6 : 8}
                    autoComplete={
                      mode === "signin" ? "current-password" : "new-password"
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === "signin"
                        ? "Enter your password"
                        : "Minimum 8 characters"
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder-slate-400 transition focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15 dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600 dark:focus:border-[#00D09C]/60 dark:focus:ring-[#00D09C]/10"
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

                {/* Live Password Strength Bar & Inline Checklist */}
                {showPasswordMeter && (
                  <div className="mt-2 space-y-2">
                    <div className="grid grid-cols-3 gap-1.5">
                      {[1, 2, 3].map((step) => {
                        const active = passwordChecks.passed >= step;
                        const barColor =
                          passwordChecks.strength === "Strong"
                            ? "bg-emerald-500 dark:bg-[#00D09C]"
                            : passwordChecks.strength === "Fair"
                            ? "bg-amber-500"
                            : "bg-red-500";
                        return (
                          <div
                            key={step}
                            className={`h-1.5 rounded-full transition-colors ${
                              active
                                ? barColor
                                : "bg-slate-200 dark:bg-[#1E2430]"
                            }`}
                          />
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                      <span
                        className={`inline-flex items-center gap-1 ${
                          passwordChecks.hasMinLen
                            ? "text-emerald-600 dark:text-[#00D09C]"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        <Check className="h-3 w-3" />
                        <span>8+ chars</span>
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 ${
                          passwordChecks.hasUpper
                            ? "text-emerald-600 dark:text-[#00D09C]"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        <Check className="h-3 w-3" />
                        <span>1 uppercase</span>
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 ${
                          passwordChecks.hasNumber
                            ? "text-emerald-600 dark:text-[#00D09C]"
                            : "text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        <Check className="h-3 w-3" />
                        <span>1 number</span>
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Confirm Password (Create Account & Set New Password) */}
            {(mode === "signup" || mode === "recovery") && (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Confirm Password
                  </label>
                  {hasTypedConfirm && (
                    <span
                      className={`text-[11px] font-medium ${
                        passwordsMatch
                          ? "text-emerald-600 dark:text-[#00D09C]"
                          : "text-red-500 dark:text-red-400"
                      }`}
                    >
                      {passwordsMatch
                        ? "Passwords match ✓"
                        : "Passwords do not match"}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400 dark:text-slate-500" />
                  <input
                    type={showConfirmPassword ? "text" : "password"}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className={`w-full rounded-xl border bg-white py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder-slate-400 transition focus:outline-none focus:ring-2 dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-600 ${
                      hasTypedConfirm
                        ? passwordsMatch
                          ? "border-emerald-400 focus:border-emerald-500 focus:ring-emerald-500/15 dark:border-[#00D09C]/60 dark:focus:border-[#00D09C] dark:focus:ring-[#00D09C]/10"
                          : "border-red-300 focus:border-red-500 focus:ring-red-500/15 dark:border-red-500/50 dark:focus:border-red-400 dark:focus:ring-red-500/10"
                        : "border-slate-200 focus:border-emerald-500 focus:ring-emerald-500/15 dark:border-[#222835] dark:focus:border-[#00D09C]/60 dark:focus:ring-[#00D09C]/10"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    className="absolute right-3 top-2.5 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300"
                    aria-label={
                      showConfirmPassword
                        ? "Hide confirm password"
                        : "Show confirm password"
                    }
                  >
                    {showConfirmPassword ? (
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
                  ? "Create Trading Desk"
                  : mode === "forgot"
                  ? "Send Reset Link"
                  : "Update Password & Enter Desk"}
              </span>
              {!loading && <ArrowRight className="h-4 w-4" />}
            </button>

            {(mode === "forgot" || mode === "recovery") && (
              <button
                type="button"
                onClick={() => switchMode("signin")}
                className="w-full text-center text-xs font-medium text-slate-500 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              >
                ← Back to Sign In
              </button>
            )}
          </form>

          {/* Guest Demo Mode Divider & CTA */}
          <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-[#1C212C]">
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
                Cloud Auth is offline because{" "}
                <code className="text-slate-400">VITE_SUPABASE_URL</code> is not
                set in <code className="text-slate-400">.env</code>. Demo
                Workspace works offline with full functionality.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
