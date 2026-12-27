import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Github,
  Moon,
  Sun,
  Terminal,
} from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import type { PublicRouteId } from "../components/PublicCompliancePages";
import type { BrokerFilter, BrokerName } from "../types/trading";
import { formatINR } from "../utils/formatters";

interface LandingPageProps {
  onLaunchDashboard: () => void;
  onEnterGuestDemo: () => void;
  onOpenPublicRoute?: (route: PublicRouteId) => void;
}

interface PreviewDay {
  day: number;
  weekdayIdx: number; // 0=Mon..6=Sun
  entries: Partial<
    Record<BrokerName, { pnl: number; note: string; deposit?: number }>
  >;
  holiday?: string;
}

const PREVIEW_DECEMBER_DAYS: PreviewDay[] = [
  { day: 1, weekdayIdx: 1, entries: { Groww: { pnl: 8194.8, note: "NIFTY 25500 CE trend" } } },
  { day: 2, weekdayIdx: 2, entries: { Upstox: { pnl: 3758.0, note: "INFY 1920 CE breakout" } } },
  { day: 3, weekdayIdx: 3, entries: { Groww: { pnl: -3274.8, note: "BANKNIFTY fakeout SL" } } },
  {
    day: 4,
    weekdayIdx: 4,
    entries: {
      Groww: { pnl: 13910.6, note: "SENSEX expiry 80-pt move" },
      Zerodha: { pnl: 0, note: "Swing margin top-up", deposit: 25000 },
    },
  },
  { day: 5, weekdayIdx: 5, entries: {} },
  { day: 6, weekdayIdx: 6, entries: {} },
  { day: 7, weekdayIdx: 0, entries: { "Angel One": { pnl: -2046.5, note: "SBIN intraday stop" } } },
  { day: 8, weekdayIdx: 1, entries: { Groww: { pnl: 6563.8, note: "VWAP rejection PE scalp" } } },
  { day: 9, weekdayIdx: 2, entries: { Zerodha: { pnl: 8011.0, note: "ICICIBANK swing target" } } },
  { day: 10, weekdayIdx: 3, entries: { Groww: { pnl: 10858.5, note: "Weekly expiry gamma move" } } },
  { day: 11, weekdayIdx: 4, entries: { Upstox: { pnl: -2538.0, note: "Straddle adjustment loss" } } },
  { day: 12, weekdayIdx: 5, entries: {} },
  { day: 13, weekdayIdx: 6, entries: {} },
  { day: 14, weekdayIdx: 0, entries: { Groww: { pnl: 5727.7, note: "Opening range breakout" } } },
  {
    day: 15,
    weekdayIdx: 1,
    entries: {
      Groww: { pnl: 7255.4, note: "NIFTY short-covering rally" },
      "Angel One": { pnl: 2201.8, note: "TCS intraday bounce" },
    },
  },
  { day: 16, weekdayIdx: 2, entries: {} },
  { day: 17, weekdayIdx: 3, entries: {} },
  { day: 18, weekdayIdx: 4, entries: {} },
  { day: 19, weekdayIdx: 5, entries: {} },
  { day: 20, weekdayIdx: 6, entries: {} },
  { day: 21, weekdayIdx: 0, entries: {} },
  { day: 22, weekdayIdx: 1, entries: {} },
  { day: 23, weekdayIdx: 2, entries: {} },
  { day: 24, weekdayIdx: 3, entries: {} },
  { day: 25, weekdayIdx: 4, entries: {}, holiday: "Christmas (NSE Closed)" },
  { day: 26, weekdayIdx: 5, entries: {} },
  { day: 27, weekdayIdx: 6, entries: {} },
];

interface Star {
  x: number;
  y: number;
  r: number;
  alpha: number;
  twinkleSpeed: number;
  phase: number;
  vx: number;
  vy: number;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
  life: number;
  maxLife: number;
}

function StarfieldCanvas({ visible }: { visible: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!visible) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let stars: Star[] = [];
    let shootingStars: ShootingStar[] = [];
    let nextShootAt = performance.now() + 2800;

    const initStars = () => {
      const count = Math.min(
        140,
        Math.max(70, Math.floor((width * height) / 14000)),
      );
      stars = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() < 0.78 ? 1 : 1.7,
        alpha: 0.25 + Math.random() * 0.55,
        twinkleSpeed: 0.0008 + Math.random() * 0.0018,
        phase: Math.random() * Math.PI * 2,
        vx: (Math.random() - 0.5) * 0.03,
        vy: -0.02 - Math.random() * 0.05,
      }));
    };

    const handleResize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initStars();
    };

    handleResize();
    window.addEventListener("resize", handleResize);

    const render = (now: number) => {
      ctx.clearRect(0, 0, width, height);

      const grad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.2,
        20,
        width * 0.5,
        height * 0.35,
        Math.max(width, height) * 0.7,
      );
      grad.addColorStop(0, "rgba(16, 185, 129, 0.045)");
      grad.addColorStop(0.5, "rgba(15, 23, 42, 0.02)");
      grad.addColorStop(1, "rgba(3, 5, 8, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      for (const s of stars) {
        s.x += s.vx;
        s.y += s.vy;
        if (s.y < -4) s.y = height + 4;
        if (s.x < -4) s.x = width + 4;
        if (s.x > width + 4) s.x = -4;

        const twinkle =
          0.55 + 0.45 * Math.sin(now * s.twinkleSpeed + s.phase);
        ctx.fillStyle = `rgba(226, 232, 240, ${(s.alpha * twinkle).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (now >= nextShootAt) {
        shootingStars.push({
          x: width * (0.15 + Math.random() * 0.65),
          y: height * (0.05 + Math.random() * 0.28),
          vx: 5.5 + Math.random() * 2.5,
          vy: 2.2 + Math.random() * 1.4,
          len: 55 + Math.random() * 35,
          life: 0,
          maxLife: 44,
        });
        nextShootAt = now + 4500 + Math.random() * 4500;
      }

      shootingStars = shootingStars.filter((st) => st.life < st.maxLife);
      for (const st of shootingStars) {
        st.x += st.vx;
        st.y += st.vy;
        st.life += 1;

        const progress = st.life / st.maxLife;
        const opacity = Math.sin(progress * Math.PI) * 0.55;
        const norm = Math.hypot(st.vx, st.vy);
        const tailX = st.x - (st.vx / norm) * st.len;
        const tailY = st.y - (st.vy / norm) * st.len;

        const lineGrad = ctx.createLinearGradient(tailX, tailY, st.x, st.y);
        lineGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
        lineGrad.addColorStop(1, `rgba(226, 232, 240, ${opacity.toFixed(3)})`);

        ctx.strokeStyle = lineGrad;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(st.x, st.y);
        ctx.stroke();
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleResize);
    };
  }, [visible]);

  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none fixed inset-0 z-0 transition-opacity duration-500 ${
        visible ? "opacity-100" : "opacity-0"
      }`}
      aria-hidden="true"
    />
  );
}

/* Custom Inline SVG Brand Marks for the 4 Indian Brokers */
function GrowwLogoMark() {
  return (
    <svg className="h-9 w-9" viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="growwCircleGrad" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5367FF" />
          <stop offset="52%" stopColor="#00D09C" />
          <stop offset="100%" stopColor="#00B386" />
        </linearGradient>
      </defs>
      <circle cx="20" cy="20" r="18" fill="url(#growwCircleGrad)" />
      <path
        d="M6.5 23.5C11 23.5 14 17.5 19 17.5C23.5 17.5 26 22.5 33.5 15.5V31.5C30 35 25.3 37 20 37C12.2 37 5.7 31.8 3.7 24.7C4.6 24 5.5 23.5 6.5 23.5Z"
        fill="#00D09C"
        fillOpacity="0.92"
      />
      <path
        d="M8.5 22.5C12.5 22.5 15.2 17 19.6 17C23.6 17 26.2 21.2 32.5 15"
        stroke="#FFFFFF"
        strokeOpacity="0.45"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function UpstoxLogoMark() {
  return (
    <svg className="h-9 w-9" viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="10" fill="#5A298B" />
      <rect
        x="2.75"
        y="2.75"
        width="34.5"
        height="34.5"
        rx="9.25"
        stroke="#A855F7"
        strokeOpacity="0.45"
        strokeWidth="1.5"
      />
      {/* Clean geometric 'up' monogram */}
      <path
        d="M11 14V21.5C11 23.7 12.6 25.2 14.8 25.2C17 25.2 18.6 23.7 18.6 21.5V14"
        stroke="#FFFFFF"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M22.2 28.5V17.5C22.2 15.5 23.8 14 25.9 14C28 14 29.6 15.5 29.6 17.6C29.6 19.7 28 21.2 25.9 21.2H22.2"
        stroke="#D8B4FE"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AngelOneLogoMark() {
  return (
    <svg className="h-9 w-9" viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <rect
        x="2"
        y="2"
        width="36"
        height="36"
        rx="10"
        fill="#1E130C"
        className="dark:fill-[#1E130C]"
      />
      <rect
        x="2.75"
        y="2.75"
        width="34.5"
        height="34.5"
        rx="9.25"
        stroke="#F97316"
        strokeOpacity="0.4"
        strokeWidth="1.5"
      />
      {/* Geometric Orange & Green Triangle/A Mark */}
      <path
        d="M20 8.5L31 30H25.2L20 19.2L14.8 30H9L20 8.5Z"
        fill="#F97316"
      />
      <path
        d="M16.2 25.2H26.5L23.9 29.8H13.8L16.2 25.2Z"
        fill="#10B981"
      />
    </svg>
  );
}

function ZerodhaLogoMark() {
  return (
    <svg className="h-9 w-9" viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="10" fill="#0F2540" />
      <rect
        x="2.75"
        y="2.75"
        width="34.5"
        height="34.5"
        rx="9.25"
        stroke="#387ED1"
        strokeOpacity="0.45"
        strokeWidth="1.5"
      />
      {/* Geometric Kite / Z Mark */}
      <path d="M12 10H29L18.5 20.5H12V10Z" fill="#387ED1" />
      <path d="M28 30H11L21.5 19.5H28V30Z" fill="#60A5FA" />
    </svg>
  );
}

export function LandingPage({
  onLaunchDashboard,
  onEnterGuestDemo,
  onOpenPublicRoute,
}: LandingPageProps) {
  const { isDark, toggleTheme } = useTheme();
  const [previewFilter, setPreviewFilter] = useState<BrokerFilter>("ALL");
  const [selectedPreviewDay, setSelectedPreviewDay] = useState<number>(4);

  const { monthTotal, winDays, lossDays, activeDayInfo } = useMemo(() => {
    let sum = 0;
    let wins = 0;
    let losses = 0;
    let selectedDetail: {
      day: number;
      net: number;
      notes: string[];
      holiday?: string;
    } = { day: selectedPreviewDay, net: 0, notes: [] };

    for (const d of PREVIEW_DECEMBER_DAYS) {
      let dayNet = 0;
      const dayNotes: string[] = [];

      for (const [bName, info] of Object.entries(d.entries)) {
        if (previewFilter !== "ALL" && bName !== previewFilter) continue;
        if (!info) continue;
        dayNet += info.pnl;
        dayNotes.push(`${bName}: ${info.note}`);
      }

      if (dayNet > 0) wins += 1;
      else if (dayNet < 0) losses += 1;
      sum += dayNet;

      if (d.day === selectedPreviewDay) {
        selectedDetail = {
          day: d.day,
          net: dayNet,
          notes: dayNotes,
          holiday: d.holiday,
        };
      }
    }

    return {
      monthTotal: sum,
      winDays: wins,
      lossDays: losses,
      activeDayInfo: selectedDetail,
    };
  }, [previewFilter, selectedPreviewDay]);

  return (
    <div
      className={`relative min-h-dvh overflow-x-clip transition-colors duration-300 ${
        isDark
          ? "bg-[#030508] text-slate-100"
          : "bg-[#F8FAFC] bg-light-dot-grid text-[#0F172A]"
      }`}
    >
      <StarfieldCanvas visible={isDark} />

      {/* Top Navigation Bar */}
      <header className="safe-top-pad sticky top-0 z-20 border-b border-slate-200 bg-white/85 backdrop-blur-md dark:border-white/10 dark:bg-[#030508]/80">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3.5 sm:h-16 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 dark:border-white/15 dark:bg-white/[0.04]">
              <Terminal className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="flex min-w-0 items-center gap-2">
              <span className="font-display truncate text-sm tracking-tight text-slate-900 dark:text-white sm:text-base">
                <strong className="font-bold">ARTHA</strong>
                <span className="font-light text-slate-600 dark:text-slate-300">
                  DESK
                </span>
              </span>
              <span className="hidden rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-num text-[10px] text-slate-600 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-400 sm:inline-block">
                NSE · BSE
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Global Sun / Moon Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-slate-300 hover:text-slate-900 active:scale-[0.96] dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:border-white/25 dark:hover:text-white sm:h-8 sm:w-8"
            >
              {isDark ? (
                <Sun className="h-4 w-4 text-amber-300" />
              ) : (
                <Moon className="h-4 w-4 text-slate-700" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onOpenPublicRoute?.("pricing")}
              className="hidden rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-emerald-500/40 hover:text-emerald-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200 dark:hover:border-emerald-400/40 dark:hover:text-emerald-300 sm:inline-flex"
            >
              Pricing
            </button>

            <a
              href="https://github.com/ankitpareek4955/ArthaDesk"
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:text-slate-950 dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:border-white/25 dark:hover:text-white sm:inline-flex"
            >
              <Github className="h-3.5 w-3.5" />
              <span>GitHub</span>
            </a>

            <button
              type="button"
              onClick={onEnterGuestDemo}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 active:scale-[0.97] dark:border-white/10 dark:bg-white/[0.03] dark:text-slate-200 dark:backdrop-blur-md dark:hover:border-white/25 dark:hover:bg-white/[0.07] sm:px-3"
            >
              <span className="sm:hidden">Demo</span>
              <span className="hidden sm:inline">Guest Demo</span>
            </button>

            <button
              type="button"
              onClick={onLaunchDashboard}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 active:scale-[0.97] dark:bg-emerald-500 dark:text-[#03120D] dark:hover:bg-emerald-400 sm:gap-1.5 sm:px-3.5"
            >
              <span className="sm:hidden">Launch</span>
              <span className="hidden sm:inline">Launch Dashboard</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6 sm:pb-20 sm:pt-20">
        {/* Centered 4-Broker Showcase Hero */}
        <section className="mx-auto max-w-3xl text-center">
          {/* Top Centerpiece: Sleek Pill Glass Broker Capsule */}
          <div className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white/90 px-5 py-4 shadow-sm backdrop-blur-md dark:rounded-full dark:border-white/10 dark:bg-white/[0.03] dark:px-8 dark:py-4 dark:shadow-[0_0_50px_-20px_rgba(16,185,129,0.25)] sm:rounded-full">
            <div className="grid grid-cols-2 items-center gap-5 sm:grid-cols-4 sm:gap-6">
              {/* Groww (Primary) */}
              <div className="group flex flex-col items-center gap-1.5 transition duration-200 hover:-translate-y-1">
                <div className="relative flex items-center justify-center rounded-2xl p-1 transition duration-200 group-hover:drop-shadow-[0_0_14px_rgba(16,185,129,0.55)]">
                  <GrowwLogoMark />
                </div>
                <div className="flex flex-col items-center gap-0.5">
                  <span className="font-display text-xs font-semibold tracking-tight text-slate-900 dark:text-white">
                    Groww
                  </span>
                  <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 font-num text-[9px] font-bold uppercase tracking-widest text-emerald-700 dark:text-emerald-300">
                    PRIMARY
                  </span>
                </div>
              </div>

              {/* Upstox */}
              <div className="group flex flex-col items-center gap-1.5 transition duration-200 hover:-translate-y-1">
                <div className="relative flex items-center justify-center rounded-2xl p-1 transition duration-200 group-hover:drop-shadow-[0_0_14px_rgba(168,85,247,0.55)]">
                  <UpstoxLogoMark />
                </div>
                <div className="flex flex-col items-center gap-0.5">
                  <span className="font-display text-xs font-semibold tracking-tight text-slate-900 dark:text-white">
                    Upstox
                  </span>
                  <span className="font-num text-[9px] uppercase tracking-widest text-slate-400 dark:text-slate-500">
                    OPTIONS
                  </span>
                </div>
              </div>

              {/* Angel One */}
              <div className="group flex flex-col items-center gap-1.5 transition duration-200 hover:-translate-y-1">
                <div className="relative flex items-center justify-center rounded-2xl p-1 transition duration-200 group-hover:drop-shadow-[0_0_14px_rgba(249,115,22,0.55)]">
                  <AngelOneLogoMark />
                </div>
                <div className="flex flex-col items-center gap-0.5">
                  <span className="font-display text-xs font-semibold tracking-tight text-slate-900 dark:text-white">
                    AngelOne
                  </span>
                  <span className="font-num text-[9px] uppercase tracking-widest text-slate-400 dark:text-slate-500">
                    SMARTAPI
                  </span>
                </div>
              </div>

              {/* Zerodha */}
              <div className="group flex flex-col items-center gap-1.5 transition duration-200 hover:-translate-y-1">
                <div className="relative flex items-center justify-center rounded-2xl p-1 transition duration-200 group-hover:drop-shadow-[0_0_14px_rgba(56,126,209,0.55)]">
                  <ZerodhaLogoMark />
                </div>
                <div className="flex flex-col items-center gap-0.5">
                  <span className="font-display text-xs font-semibold tracking-widest text-slate-900 dark:text-white">
                    ZERODHA
                  </span>
                  <span className="font-num text-[9px] uppercase tracking-widest text-slate-400 dark:text-slate-500">
                    KITE CORE
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Brand Wordmark & Value Prop */}
          <div className="mt-7 space-y-3 sm:mt-10 sm:space-y-4">
            <h1 className="font-display text-4xl tracking-[0.14em] text-slate-950 dark:text-white sm:text-6xl sm:tracking-[0.16em] md:text-7xl">
              <span className="font-bold">ARTHA</span>
              <span className="font-light text-slate-600 dark:text-slate-300">
                DESK
              </span>
            </h1>

            <p className="font-display text-base font-medium tracking-tight text-emerald-700 dark:text-emerald-400 sm:text-xl">
              The Unified F&amp;O &amp; Equity Trading Ledger
            </p>

            <p className="mx-auto max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400 sm:text-base">
              One balanced capital ledger for Groww, Upstox, Angel One, and
              Zerodha. Day-wise P&amp;L, contract notes, and NSE/BSE holidays in
              a single dashboard.
            </p>
          </div>

          {/* Dual CTA Buttons */}
          <div className="mt-6 flex flex-col items-stretch justify-center gap-2.5 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3.5">
            <button
              type="button"
              onClick={onLaunchDashboard}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-500 active:scale-[0.98] dark:bg-emerald-500 dark:text-[#03120D] dark:shadow-[0_0_32px_-8px_rgba(16,185,129,0.7)] dark:hover:bg-emerald-400"
            >
              <span>Open Real Desk</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onEnterGuestDemo}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-medium text-slate-800 shadow-sm transition hover:border-slate-400 hover:bg-slate-50 active:scale-[0.98] dark:border-white/15 dark:bg-white/[0.04] dark:text-slate-100 dark:backdrop-blur-md dark:hover:border-white/30 dark:hover:bg-white/[0.08]"
            >
              <span>Try Live Demo</span>
            </button>
          </div>
        </section>

        {/* Below the Fold: Day-Wise P&L Calendar Preview Card */}
        <section className="mx-auto mt-10 max-w-4xl sm:mt-16">
          <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-lg shadow-slate-200/60 dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none dark:backdrop-blur-md sm:p-6">
            {/* Preview Header + Broker Toggle */}
            <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 dark:border-white/10 md:flex-row md:items-center">
              <div>
                <p className="font-num text-[10px] uppercase tracking-widest text-slate-500">
                  DAY-WISE P&amp;L CALENDAR · DEC 2026
                </p>
                <div className="mt-1 flex items-baseline gap-3">
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    Realized Trading Calendar
                  </h2>
                  <span
                    className={`font-num text-sm font-semibold ${
                      monthTotal >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {formatINR(monthTotal, { showSign: true })}
                  </span>
                  <span className="font-num text-xs text-slate-500">
                    ({winDays}W / {lossDays}L)
                  </span>
                </div>
              </div>

              {/* Clickable Broker Toggle */}
              <div className="flex flex-nowrap items-center gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-slate-100 p-1 no-scrollbar dark:border-white/10 dark:bg-[#05070B]">
                {(
                  [
                    "ALL",
                    "Groww",
                    "Upstox",
                    "Angel One",
                    "Zerodha",
                  ] as BrokerFilter[]
                ).map((tab) => {
                  const active = previewFilter === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setPreviewFilter(tab)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? tab === "Groww"
                            ? "bg-emerald-600 text-white dark:bg-emerald-500/20 dark:text-emerald-300"
                            : "bg-white text-slate-900 shadow-sm dark:bg-white/10 dark:text-white"
                          : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                      }`}
                    >
                      {tab === "ALL" ? "Combined" : tab}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Weekday Header */}
            <div className="mt-3 grid grid-cols-7 gap-0.5 text-center font-num text-[10px] uppercase tracking-wider text-slate-500 sm:mt-4 sm:gap-1.5">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((w) => (
                <div key={w} className="truncate">
                  <span className="sm:hidden">{w.slice(0, 1)}</span>
                  <span className="hidden sm:inline">{w}</span>
                </div>
              ))}
            </div>

            {/* Dec 2026 Grid (Starts Tuesday -> 1 blank cell) */}
            <div className="mt-1.5 grid grid-cols-7 gap-0.5 sm:mt-2 sm:gap-1.5">
              <div className="min-h-[46px] rounded-lg bg-slate-50 dark:bg-white/[0.01] sm:min-h-[62px]" />
              {PREVIEW_DECEMBER_DAYS.map((cell) => {
                let net = 0;
                let hasTrades = false;
                let hasDeposit = false;

                for (const [bName, info] of Object.entries(cell.entries)) {
                  if (previewFilter !== "ALL" && bName !== previewFilter) {
                    continue;
                  }
                  if (!info) continue;
                  if (info.deposit) hasDeposit = true;
                  if (info.pnl !== 0) {
                    net += info.pnl;
                    hasTrades = true;
                  }
                }

                const isWeekend =
                  cell.weekdayIdx === 5 || cell.weekdayIdx === 6;
                const isHoliday = Boolean(cell.holiday);
                const isSelected = selectedPreviewDay === cell.day;

                let style =
                  "border-slate-200 bg-slate-50/70 hover:border-slate-300 dark:border-white/[0.06] dark:bg-white/[0.015] dark:hover:border-white/20";
                if (hasTrades && net > 0) {
                  style =
                    "border-emerald-300 bg-emerald-50 hover:border-emerald-400 dark:border-emerald-500/35 dark:bg-emerald-500/[0.09] dark:hover:border-emerald-400/60";
                } else if (hasTrades && net < 0) {
                  style =
                    "border-red-300 bg-red-50 hover:border-red-400 dark:border-red-500/35 dark:bg-red-500/[0.09] dark:hover:border-red-400/60";
                } else if (isHoliday) {
                  style =
                    "border-amber-300 bg-amber-50 hover:border-amber-400 dark:border-amber-500/40 dark:bg-amber-500/[0.09] dark:hover:border-amber-400/65";
                } else if (isWeekend) {
                  style =
                    "border-slate-100 bg-slate-100/50 opacity-60 dark:border-white/[0.04] dark:bg-transparent dark:opacity-50";
                }

                return (
                  <button
                    key={cell.day}
                    type="button"
                    onClick={() => setSelectedPreviewDay(cell.day)}
                    className={`flex min-h-[46px] flex-col justify-between overflow-hidden rounded-lg border p-1 text-left transition sm:min-h-[62px] sm:p-2 ${style} ${
                      isSelected
                        ? "ring-2 ring-slate-900/20 dark:ring-1 dark:ring-white/50"
                        : ""
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-num text-[11px] font-medium text-slate-700 dark:text-slate-300">
                        {cell.day}
                      </span>
                      {hasDeposit && (
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-indigo-500 dark:bg-indigo-400"
                          title="Capital Deposit"
                        />
                      )}
                    </div>

                    {hasTrades ? (
                      <span
                        className={`font-num truncate text-[11px] font-semibold ${
                          net >= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-red-600 dark:text-red-400"
                        }`}
                      >
                        {formatINR(net, { showSign: true, compact: true })}
                      </span>
                    ) : isHoliday ? (
                      <span className="truncate text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        NSE Holiday
                      </span>
                    ) : hasDeposit ? (
                      <span className="font-num truncate text-[10px] font-medium text-indigo-600 dark:text-indigo-300">
                        +25k Cap
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {/* Selected Day Inspector Strip */}
            <div className="mt-4 flex flex-col justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-white/10 dark:bg-[#05070B]/80 sm:flex-row sm:items-center">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-num font-semibold text-slate-900 dark:text-white">
                  {String(activeDayInfo.day).padStart(2, "0")} Dec 2026
                </span>
                <span className="text-slate-400 dark:text-slate-600">·</span>
                {activeDayInfo.holiday ? (
                  <span className="font-medium text-amber-700 dark:text-amber-300">
                    {activeDayInfo.holiday}
                  </span>
                ) : activeDayInfo.notes.length > 0 ? (
                  <span className="text-slate-700 dark:text-slate-300">
                    {activeDayInfo.notes.join(" · ")}
                  </span>
                ) : (
                  <span className="text-slate-500">
                    No trades logged for this filter
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3">
                {activeDayInfo.net !== 0 && (
                  <span
                    className={`font-num font-semibold ${
                      activeDayInfo.net >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {formatINR(activeDayInfo.net, { showSign: true })}
                  </span>
                )}
                <button
                  type="button"
                  onClick={onEnterGuestDemo}
                  className="inline-flex items-center gap-1 font-medium text-emerald-700 transition hover:text-emerald-600 dark:text-emerald-400 dark:hover:text-emerald-300"
                >
                  <span>Open in Demo</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Minimal Footer */}
      <footer className="relative z-10 border-t border-slate-200 bg-gradient-to-b from-transparent to-slate-100 py-8 dark:border-white/10 dark:to-[#020305]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-xs text-slate-500 sm:flex-row sm:px-6">
          <span>
            ArthaDesk · Built by{" "}
            <strong className="font-medium text-slate-800 dark:text-slate-300">
              Ankit Pareek
            </strong>
          </span>
          {onOpenPublicRoute && (
            <div className="flex flex-wrap items-center justify-center gap-4 text-slate-600 dark:text-slate-400">
              <button
                type="button"
                onClick={() => onOpenPublicRoute("pricing")}
                className="transition hover:text-emerald-600 dark:hover:text-emerald-400"
              >
                Pricing
              </button>
              <button
                type="button"
                onClick={() => onOpenPublicRoute("refund-policy")}
                className="transition hover:text-emerald-600 dark:hover:text-emerald-400"
              >
                Refund Policy
              </button>
              <button
                type="button"
                onClick={() => onOpenPublicRoute("privacy")}
                className="transition hover:text-emerald-600 dark:hover:text-emerald-400"
              >
                Privacy
              </button>
              <button
                type="button"
                onClick={() => onOpenPublicRoute("terms")}
                className="transition hover:text-emerald-600 dark:hover:text-emerald-400"
              >
                Terms
              </button>
              <button
                type="button"
                onClick={() => onOpenPublicRoute("contact")}
                className="transition hover:text-emerald-600 dark:hover:text-emerald-400"
              >
                Contact
              </button>
            </div>
          )}
          <a
            href="https://github.com/ankitpareek4955/ArthaDesk"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-slate-600 transition hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
          >
            <Github className="h-3.5 w-3.5" />
            <span>github.com/ankitpareek4955/ArthaDesk</span>
          </a>
        </div>
      </footer>
    </div>
  );
}
