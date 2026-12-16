import { useEffect, useMemo, useRef, useState } from "react";
import { Download, EyeOff, Share2, ShieldCheck, X } from "lucide-react";
import type {
  BrokerFilter,
  BrokerName,
  EnrichedLedgerEntry,
} from "../types/trading";
import {
  BROKER_THEMES,
  formatDateIN,
  formatINR,
  formatPct,
  getTodayIST,
} from "../utils/formatters";
import {
  formatWeekRangeLabel,
  getISOWeekNumber,
  getMondayOfDateISO,
  getWeekEndISO,
} from "../utils/timeframeBoards";

export type ShareCardScope = "OVERALL" | "TODAY" | "MONTH" | "WEEK" | "DAY";

interface SharePnlCardModalProps {
  isOpen: boolean;
  onClose: () => void;
  enrichedEntries: EnrichedLedgerEntry[];
  activeFilter: BrokerFilter;
  calYear: number;
  calMonth: number;
  weekStartISO?: string;
  focusDate?: string | null;
  initialScope?: ShareCardScope;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function SharePnlCardModal({
  isOpen,
  onClose,
  enrichedEntries,
  activeFilter,
  calYear,
  calMonth,
  weekStartISO,
  focusDate,
  initialScope = "MONTH",
}: SharePnlCardModalProps) {
  const [scope, setScope] = useState<ShareCardScope>(initialScope);
  const [privacyMode, setPrivacyMode] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (isOpen) setScope(initialScope);
  }, [isOpen, initialScope]);

  const todayIST = getTodayIST();
  const targetDayISO = focusDate || todayIST;
  const activeWeekStart = weekStartISO ?? getMondayOfDateISO(todayIST);
  const activeWeekEnd = getWeekEndISO(activeWeekStart);
  const weekRangeLabel = formatWeekRangeLabel(activeWeekStart);
  const weekNum = getISOWeekNumber(activeWeekStart);
  const monthPrefix = `${calYear}-${String(calMonth + 1).padStart(2, "0")}`;
  const monthLabel = useMemo(() => {
    return new Date(Date.UTC(calYear, calMonth, 1)).toLocaleDateString(
      "en-IN",
      { month: "long", year: "numeric", timeZone: "UTC" },
    );
  }, [calYear, calMonth]);

  const stats = useMemo(() => {
    const trades = enrichedEntries.filter((e) => {
      if (e.entry_type !== "TRADE") return false;
      if (activeFilter !== "ALL" && e.broker_name !== activeFilter) return false;
      if (scope === "OVERALL") return true;
      if (scope === "DAY") return e.entry_date === targetDayISO;
      if (scope === "TODAY") return e.entry_date === todayIST;
      if (scope === "WEEK") {
        return e.entry_date >= activeWeekStart && e.entry_date <= activeWeekEnd;
      }
      return e.entry_date.startsWith(monthPrefix);
    });

    let netWon = 0;
    let marginSum = 0;
    let wins = 0;
    const brokerSet = new Set<BrokerName>();
    const stratMap = new Map<string, number>();

    for (const t of trades) {
      netWon += t.net_amount;
      marginSum += t.margin_used ?? 0;
      if (t.net_amount > 0) wins += 1;
      brokerSet.add(t.broker_name);
      if (t.strategy?.trim()) {
        const key = t.strategy.trim();
        stratMap.set(key, (stratMap.get(key) ?? 0) + t.net_amount);
      }
    }

    const totalTrades = trades.length;
    const winRatePct = totalTrades > 0 ? (wins / totalTrades) * 100 : 0;
    const roiPct = marginSum > 0 ? (netWon / marginSum) * 100 : 0;

    let bestStrategy = "—";
    let bestStratVal = -Infinity;
    for (const [k, v] of stratMap.entries()) {
      if (v > bestStratVal) {
        bestStratVal = v;
        bestStrategy = k;
      }
    }

    const brokerNames: BrokerName[] =
      brokerSet.size > 0
        ? Array.from(brokerSet)
        : activeFilter === "ALL"
          ? ["Groww"]
          : [activeFilter];

    return {
      totalTrades,
      wins,
      losses: totalTrades - wins,
      winRatePct,
      netWon: Number(netWon.toFixed(2)),
      roiPct: Number(roiPct.toFixed(2)),
      bestStrategy,
      brokerNames,
      periodTitle:
        scope === "OVERALL"
          ? "All-Time Trading Record"
          : scope === "DAY"
            ? formatDateIN(targetDayISO)
            : scope === "TODAY"
              ? `Today · ${formatDateIN(todayIST)}`
              : scope === "WEEK"
                ? `Week ${weekNum} · ${weekRangeLabel}`
                : monthLabel,
    };
  }, [
    enrichedEntries,
    activeFilter,
    scope,
    targetDayISO,
    todayIST,
    activeWeekStart,
    activeWeekEnd,
    weekNum,
    weekRangeLabel,
    monthPrefix,
    monthLabel,
  ]);

  // Render crisp 1200x675 canvas card whenever stats or privacyMode changes
  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const W = 1200;
    const H = 675;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const isPositive = stats.netWon >= 0;
    const accent = isPositive ? "#00D09C" : "#EF4444";

    // Background obsidian gradient
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    bgGrad.addColorStop(0, "#05070B");
    bgGrad.addColorStop(0.55, "#0B1018");
    bgGrad.addColorStop(1, "#06090F");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle radial corner glow
    const glowGrad = ctx.createRadialGradient(960, 120, 20, 960, 120, 520);
    glowGrad.addColorStop(
      0,
      isPositive ? "rgba(0, 208, 156, 0.16)" : "rgba(239, 68, 68, 0.16)",
    );
    glowGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glowGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle technical grid
    ctx.strokeStyle = "rgba(148, 163, 184, 0.05)";
    ctx.lineWidth = 1;
    for (let x = 60; x < W; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 60; y < H; y += 60) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Outer card border
    drawRoundedRect(ctx, 28, 28, W - 56, H - 56, 26);
    ctx.strokeStyle = isPositive
      ? "rgba(0, 208, 156, 0.35)"
      : "rgba(239, 68, 68, 0.35)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // Header: Brand Wordmark + Verified Pill
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "700 30px 'Space Grotesk', system-ui, sans-serif";
    ctx.fillText("ARTHA", 72, 96);
    const arthaWidth = ctx.measureText("ARTHA").width;
    ctx.fillStyle = "#94A3B8";
    ctx.font = "400 30px 'Space Grotesk', system-ui, sans-serif";
    ctx.fillText("DESK", 72 + arthaWidth, 96);

    // Verified Badge Top-Right
    const badgeText = privacyMode ? "PRIVACY MODE · VERIFIED" : "VERIFIED P&L LEDGER";
    ctx.font = "700 15px 'JetBrains Mono', monospace";
    const badgeW = ctx.measureText(badgeText).width + 36;
    drawRoundedRect(ctx, W - 72 - badgeW, 66, badgeW, 38, 19);
    ctx.fillStyle = "rgba(0, 208, 156, 0.12)";
    ctx.fill();
    ctx.strokeStyle = "rgba(0, 208, 156, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#00D09C";
    ctx.fillText(badgeText, W - 72 - badgeW + 18, 90);

    // Period & Broker Pills
    ctx.fillStyle = "#94A3B8";
    ctx.font = "500 22px 'Space Grotesk', system-ui, sans-serif";
    ctx.fillText(stats.periodTitle, 72, 146);

    let pillX = 72;
    const pillY = 172;
    for (const broker of stats.brokerNames) {
      const theme = BROKER_THEMES[broker];
      ctx.font = "600 15px 'Inter', system-ui, sans-serif";
      const bw = ctx.measureText(broker).width + 38;
      drawRoundedRect(ctx, pillX, pillY, bw, 32, 16);
      ctx.fillStyle = "rgba(255, 255, 255, 0.05)";
      ctx.fill();
      ctx.strokeStyle = theme.hex;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pillX + 16, pillY + 16, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = theme.hex;
      ctx.fill();

      ctx.fillStyle = "#E2E8F0";
      ctx.fillText(broker, pillX + 27, pillY + 21);
      pillX += bw + 10;
    }

    // Hero Metric Section
    ctx.fillStyle = "#94A3B8";
    ctx.font = "600 16px 'Inter', system-ui, sans-serif";
    ctx.fillText(
      privacyMode
        ? "RETURN ON DEPLOYED MARGIN (ROI %)"
        : "NET REALIZED P&L (AFTER BROKERAGE & TAXES)",
      72,
      268,
    );

    const heroValue = privacyMode
      ? formatPct(stats.roiPct)
      : formatINR(stats.netWon, { showSign: true });
    ctx.fillStyle = accent;
    ctx.font = "700 84px 'JetBrains Mono', monospace";
    ctx.fillText(heroValue, 72, 356);

    if (privacyMode) {
      ctx.fillStyle = "#64748B";
      ctx.font = "500 18px 'JetBrains Mono', monospace";
      ctx.fillText("₹ Capital & Rupee P&L Hidden for Privacy", 72, 396);
    } else {
      ctx.fillStyle = "#94A3B8";
      ctx.font = "500 18px 'JetBrains Mono', monospace";
      ctx.fillText(
        `Return on Margin: ${formatPct(stats.roiPct)}  ·  ${stats.wins}W / ${stats.losses}L`,
        72,
        396,
      );
    }

    // 4 Stat Tiles Row
    const tiles = [
      {
        label: "WIN RATE %",
        value: `${stats.winRatePct.toFixed(1)}%`,
        sub: `${stats.wins}W · ${stats.losses}L`,
        color: stats.winRatePct >= 50 ? "#00D09C" : "#F59E0B",
      },
      {
        label: "TOTAL TRADES",
        value: String(stats.totalTrades),
        sub: activeFilter === "ALL" ? "All Brokers" : activeFilter,
        color: "#F8FAFC",
      },
      {
        label: "RETURN ON MARGIN",
        value: formatPct(stats.roiPct),
        sub: "After Govt Taxes",
        color: stats.roiPct >= 0 ? "#00D09C" : "#EF4444",
      },
      {
        label: "BEST STRATEGY",
        value:
          stats.bestStrategy.length > 16
            ? `${stats.bestStrategy.slice(0, 15)}…`
            : stats.bestStrategy,
        sub: "Top Net Performer",
        color: "#818CF8",
      },
    ];

    const tileGap = 18;
    const tileW = (W - 144 - tileGap * 3) / 4;
    const tileY = 448;
    const tileH = 128;

    tiles.forEach((tile, i) => {
      const tx = 72 + i * (tileW + tileGap);
      drawRoundedRect(ctx, tx, tileY, tileW, tileH, 16);
      ctx.fillStyle = "rgba(255, 255, 255, 0.035)";
      ctx.fill();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = "#64748B";
      ctx.font = "600 13px 'Inter', system-ui, sans-serif";
      ctx.fillText(tile.label, tx + 20, tileY + 32);

      ctx.fillStyle = tile.color;
      ctx.font = "700 28px 'JetBrains Mono', monospace";
      ctx.fillText(tile.value, tx + 20, tileY + 74);

      ctx.fillStyle = "#94A3B8";
      ctx.font = "400 14px 'Inter', system-ui, sans-serif";
      ctx.fillText(tile.sub, tx + 20, tileY + 105);
    });

    // Footer Watermark
    ctx.fillStyle = "#475569";
    ctx.font = "500 14px 'JetBrains Mono', monospace";
    ctx.fillText(
      "ArthaDesk · Indian F&O & Equity Multi-Broker Ledger",
      72,
      622,
    );
    ctx.fillStyle = "#64748B";
    const rightFoot = "ankitpareek4955.github.io/ArthaDesk";
    const rfW = ctx.measureText(rightFoot).width;
    ctx.fillText(rightFoot, W - 72 - rfW, 622);
  }, [isOpen, stats, privacyMode, activeFilter]);

  if (!isOpen) return null;

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `arthadesk-pnl-${scope.toLowerCase()}-${
      scope === "TODAY" ? todayIST : monthPrefix
    }.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4">
      <div className="flex max-h-[88vh] w-[calc(100vw-24px)] max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#1C212C] dark:bg-[#0B0E14] sm:w-full">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-[#1A1F29] sm:px-5 sm:py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#00D09C]">
              <Share2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Verified P&amp;L Card Generator
              </h2>
              <p className="text-[11px] text-slate-500">
                Crisp HTML5 Canvas PNG export with optional Privacy Mode
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-500 hover:text-slate-900 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-400 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          {/* Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1C212C] dark:bg-[#10131A]">
            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 dark:border-[#222835] dark:bg-[#0B0E14]">
              <button
                type="button"
                onClick={() => setScope("OVERALL")}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  scope === "OVERALL"
                    ? "bg-emerald-600 text-white dark:bg-[#00D09C] dark:text-[#06120E]"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                All-Time
              </button>
              <button
                type="button"
                onClick={() => setScope("MONTH")}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  scope === "MONTH"
                    ? "bg-emerald-600 text-white dark:bg-[#00D09C] dark:text-[#06120E]"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                {monthLabel}
              </button>
              <button
                type="button"
                onClick={() => setScope("WEEK")}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  scope === "WEEK"
                    ? "bg-emerald-600 text-white dark:bg-[#00D09C] dark:text-[#06120E]"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                Week {weekNum}
              </button>
              <button
                type="button"
                onClick={() => setScope("TODAY")}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  scope === "TODAY"
                    ? "bg-emerald-600 text-white dark:bg-[#00D09C] dark:text-[#06120E]"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                Today
              </button>
              {focusDate && (
                <button
                  type="button"
                  onClick={() => setScope("DAY")}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                    scope === "DAY"
                      ? "bg-emerald-600 text-white dark:bg-[#00D09C] dark:text-[#06120E]"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  }`}
                >
                  {formatDateIN(focusDate)}
                </button>
              )}
            </div>

            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-[#222835] dark:bg-[#0B0E14] dark:text-slate-200">
              <EyeOff className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
              <span>Privacy Mode (Hide ₹ Amounts, Show ROI % &amp; Win Rate)</span>
              <input
                type="checkbox"
                checked={privacyMode}
                onChange={(e) => setPrivacyMode(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 dark:border-slate-600 dark:bg-[#090B0F]"
              />
            </label>
          </div>

          {/* Crisp Canvas Preview */}
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-[#05070B] shadow-inner dark:border-[#1E2534]">
            <canvas ref={canvasRef} className="block h-auto w-full" />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-[#00D09C]" />
              Rendered at 1200×675 PNG directly in your browser
            </span>
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 dark:bg-[#00D09C] dark:text-[#06120E] dark:hover:bg-[#19DFAD]"
            >
              <Download className="h-4 w-4" />
              Download Verified PNG
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
