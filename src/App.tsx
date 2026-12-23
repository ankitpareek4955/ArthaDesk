import { useEffect, useMemo, useRef, useState } from "react";
import { App as CapApp } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import {
  AlertCircle,
  AlertOctagon,
  ArrowDownUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Info,
  Plus,
  ShieldAlert,
  X,
  Zap,
} from "lucide-react";
import { AnalyticsCharts } from "./components/AnalyticsCharts";
import { ArthaChat } from "./components/ArthaChat";
import { AuthScreen } from "./components/AuthScreen";
import { BrokerMatrix } from "./components/BrokerMatrix";
import { BrokerWorkspace } from "./components/BrokerWorkspace";
import { DayDetailDrawer, type DrawerTab } from "./components/DayDetailDrawer";
import {
  HeaderBar,
  type LayoutMode,
  type WorkspaceView,
} from "./components/HeaderBar";
import { ImportBackupModal } from "./components/ImportBackupModal";
import { KpiSummaryStrip } from "./components/KpiSummaryStrip";
import { LedgerTable } from "./components/LedgerTable";
import { LotRiskCalcModal } from "./components/LotRiskCalcModal";
import { MonthlyBoardStrip } from "./components/MonthlyBoardStrip";
import {
  ProfileDashboardModal,
  type ProfileDashboardTab,
} from "./components/ProfileDashboardModal";
import {
  ProofVerifyBadge,
  PublicProofVerificationCard,
} from "./components/ProofVerifyBadge";
import { RiskRulesModal } from "./components/RiskRulesModal";
import {
  SharePnlCardModal,
  type ShareCardScope,
} from "./components/SharePnlCardModal";
import { SyncBrokersModal } from "./components/SyncGrowwModal";
import { TaxCaReportModal } from "./components/TaxCaReportModal";
import { TradingCalendar } from "./components/TradingCalendar";
import { WeeklyBoardPanel } from "./components/WeeklyBoardPanel";
import {
  useTradeLedger,
  type NewEntryInput,
  type WorkspaceMode,
} from "./hooks/useTradeLedger";
import { useBotStrategies } from "./hooks/useBotStrategies";
import { supabase } from "./lib/supabaseClient";
import { isNativeApp } from "./utils/nativePlatform";
import { LandingPage } from "./pages/LandingPage";
import {
  BROKER_ORDER,
  type BoardTimeframe,
  type BrokerFilter,
  type BrokerName,
  type EnrichedLedgerEntry,
  type RiskRulesConfig,
} from "./types/trading";
import { formatINR, getTodayIST } from "./utils/formatters";
import {
  buildDailyCellMap,
  buildEquityCurve,
  buildExpiryVsNormalPerformance,
  buildMistakeCostBreakdown,
  buildMonthlyPnl,
  buildSegmentContribution,
  buildStrategyPerformance,
  computeKpiSummary,
  enrichLedgerEntries,
} from "./utils/ledgerAnalytics";
import {
  addDaysISO,
  buildMonthlyBoardSummary,
  buildWeeklyBoardSummary,
  computeScopedBoardStats,
  formatWeekRangeLabel,
  getMondayOfDateISO,
  getMonthRangeInfo,
} from "./utils/timeframeBoards";

const DEMO_GATE_KEY = "tradeledger_in_entered_demo";
const BOARD_TIMEFRAME_KEY = "arthadesk_board_timeframe";
const LAYOUT_MODE_KEY = "arthadesk_layout_mode";
const DEFAULT_RISK_RULES: RiskRulesConfig = {
  enabled: true,
  maxDailyLoss: 1500,
  maxTradesPerDay: 3,
};

function loadRiskRulesForUser(userId?: string | null): RiskRulesConfig {
  try {
    const key = `arthadesk_risk_rules_${userId || "guest"}`;
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<RiskRulesConfig>;
      return {
        enabled: parsed.enabled !== false,
        maxDailyLoss: Math.max(0, Number(parsed.maxDailyLoss ?? 1500)),
        maxTradesPerDay: Math.max(0, Number(parsed.maxTradesPerDay ?? 3)),
      };
    }
  } catch {
    // Ignore storage issues
  }
  return DEFAULT_RISK_RULES;
}

type EntryStage = "LANDING" | "AUTH" | "DASHBOARD";

export function App() {
  const {
    user,
    isDemoMode,
    workspaceMode,
    setWorkspaceMode,
    authLoading,
    passwordRecoveryMode,
    clearPasswordRecovery,
    dataLoading,
    brokers,
    primaryBroker,
    entries,
    statusBanner,
    clearBanner,
    addEntry,
    updateEntry,
    deleteEntry,
    toggleHoliday,
    bulkImportEntries,
    updateBrokerMargin,
    syncBrokerBalance,
    saveBrokerSnapshot,
    restoreBackupJSON,
    resetDemoData,
    signOut,
  } = useTradeLedger();

  const botVault = useBotStrategies(user, user ? workspaceMode : "DEMO");

  const [enteredDemo, setEnteredDemo] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(DEMO_GATE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [entryStage, setEntryStage] = useState<EntryStage>(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const rawHash = window.location.hash.startsWith("#")
        ? window.location.hash.slice(1)
        : window.location.hash;
      const hashParams = new URLSearchParams(
        rawHash.includes("?") ? rawHash.slice(rawHash.indexOf("?") + 1) : rawHash,
      );
      if (
        searchParams.has("error") ||
        searchParams.has("error_code") ||
        searchParams.has("error_description") ||
        hashParams.has("error") ||
        hashParams.has("error_code") ||
        hashParams.has("error_description")
      ) {
        return "AUTH";
      }
      return sessionStorage.getItem(DEMO_GATE_KEY) === "1"
        ? "DASHBOARD"
        : "LANDING";
    } catch {
      return "LANDING";
    }
  });

  const todayIST = getTodayIST();
  const [initYear, initMonth] = todayIST.split("-").map(Number);

  const [activeFilter, setActiveFilter] = useState<BrokerFilter>("ALL");
  const [selectedBroker, setSelectedBroker] = useState<BrokerName>("Groww");
  const [activeView, setActiveView] = useState<WorkspaceView>("OVERVIEW");
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(() => {
    try {
      const saved = localStorage.getItem(LAYOUT_MODE_KEY);
      if (saved === "single" || saved === "tabs") return saved;
    } catch {
      // Ignore storage errors
    }
    return "single";
  });
  const [selectedBrokerSubset, setSelectedBrokerSubset] = useState<
    BrokerName[]
  >(() => [...BROKER_ORDER]);
  const [calYear, setCalYear] = useState<number>(initYear);
  const [calMonth, setCalMonth] = useState<number>(initMonth - 1);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerDate, setDrawerDate] = useState<string>(todayIST);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("TRADE");
  const [drawerBrokerOverride, setDrawerBrokerOverride] =
    useState<BrokerName | null>(null);
  const [editingEntry, setEditingEntry] =
    useState<EnrichedLedgerEntry | null>(null);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [syncInitialBroker, setSyncInitialBroker] =
    useState<BrokerName>("Groww");
  const [riskRulesModalOpen, setRiskRulesModalOpen] = useState(false);
  const [lotCalcModalOpen, setLotCalcModalOpen] = useState(false);
  const [taxReportModalOpen, setTaxReportModalOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileModalTab, setProfileModalTab] =
    useState<ProfileDashboardTab>("OVERVIEW");
  const [shareCardOpen, setShareCardOpen] = useState(false);
  const [shareCardScope, setShareCardScope] =
    useState<ShareCardScope>("MONTH");
  const [shareFocusDate, setShareFocusDate] = useState<string | null>(null);
  const [verifyProofId, setVerifyProofId] = useState<string | null>(() => {
    try {
      const id = new URLSearchParams(window.location.search).get("verify");
      return id && id.trim() ? id.trim() : null;
    } catch {
      return null;
    }
  });

  const handleDismissVerify = () => {
    setVerifyProofId(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("verify");
      window.history.replaceState(
        {},
        document.title,
        `${url.pathname}${url.search}${url.hash}`,
      );
    } catch {
      // Ignore history errors
    }
  };

  const nativeUiStateRef = useRef({
    verifyProofId: null as string | null,
    shareCardOpen: false,
    taxReportModalOpen: false,
    profileModalOpen: false,
    lotCalcModalOpen: false,
    riskRulesModalOpen: false,
    syncModalOpen: false,
    importModalOpen: false,
    drawerOpen: false,
    entryStage: "LANDING" as EntryStage,
  });

  nativeUiStateRef.current = {
    verifyProofId,
    shareCardOpen,
    taxReportModalOpen,
    profileModalOpen,
    lotCalcModalOpen,
    riskRulesModalOpen,
    syncModalOpen,
    importModalOpen,
    drawerOpen,
    entryStage,
  };

  useEffect(() => {
    if (!isNativeApp()) return;

    const urlHandlePromise = CapApp.addListener(
      "appUrlOpen",
      async ({ url }) => {
        if (!url) return;
        try {
          const parsed = new URL(url);
          const verifyId = parsed.searchParams.get("verify")?.trim();
          if (verifyId) {
            setVerifyProofId(verifyId);
          }

          if (url.startsWith("com.arthadesk.app://auth-callback") && supabase) {
            const code = parsed.searchParams.get("code");
            const rawHash = parsed.hash.startsWith("#")
              ? parsed.hash.slice(1)
              : parsed.hash;
            const hashParams = new URLSearchParams(
              rawHash.includes("?")
                ? rawHash.slice(rawHash.indexOf("?") + 1)
                : rawHash,
            );
            const accessToken = hashParams.get("access_token");
            const refreshToken = hashParams.get("refresh_token");

            if (code) {
              await supabase.auth.exchangeCodeForSession(code);
              setWorkspaceMode("REAL");
              setEntryStage("DASHBOARD");
            } else if (accessToken && refreshToken) {
              await supabase.auth.setSession({
                access_token: accessToken,
                refresh_token: refreshToken,
              });
              setWorkspaceMode("REAL");
              setEntryStage("DASHBOARD");
            }
            await Browser.close().catch(() => undefined);
          }
        } catch {
          // Ignore malformed deep links
        }
      },
    );

    const backHandlePromise = CapApp.addListener(
      "backButton",
      ({ canGoBack }) => {
        const ui = nativeUiStateRef.current;
        if (ui.verifyProofId) {
          handleDismissVerify();
          return;
        }
        if (ui.shareCardOpen) {
          setShareCardOpen(false);
          return;
        }
        if (ui.taxReportModalOpen) {
          setTaxReportModalOpen(false);
          return;
        }
        if (ui.profileModalOpen) {
          setProfileModalOpen(false);
          return;
        }
        if (ui.lotCalcModalOpen) {
          setLotCalcModalOpen(false);
          return;
        }
        if (ui.riskRulesModalOpen) {
          setRiskRulesModalOpen(false);
          return;
        }
        if (ui.syncModalOpen) {
          setSyncModalOpen(false);
          return;
        }
        if (ui.importModalOpen) {
          setImportModalOpen(false);
          return;
        }
        if (ui.drawerOpen) {
          setDrawerOpen(false);
          setEditingEntry(null);
          return;
        }

        const backEvt = new CustomEvent("arthadesk:android-back", {
          cancelable: true,
        });
        window.dispatchEvent(backEvt);
        if (backEvt.defaultPrevented) {
          return;
        }

        if (canGoBack) {
          window.history.back();
          return;
        }
        if (ui.entryStage === "AUTH") {
          setEntryStage("LANDING");
          return;
        }
        void CapApp.exitApp();
      },
    );

    return () => {
      void urlHandlePromise.then((h) => h.remove());
      void backHandlePromise.then((h) => h.remove());
    };
  }, [setWorkspaceMode]);

  const [timeframe, setTimeframe] = useState<BoardTimeframe>(() => {
    try {
      const saved = sessionStorage.getItem(BOARD_TIMEFRAME_KEY);
      if (saved === "overall" || saved === "monthly" || saved === "weekly") {
        return saved;
      }
    } catch {
      // Ignore storage limits
    }
    return "overall";
  });

  const [weekStartISO, setWeekStartISO] = useState<string>(() =>
    getMondayOfDateISO(todayIST),
  );

  const handleTimeframeChange = (next: BoardTimeframe) => {
    setTimeframe(next);
    try {
      sessionStorage.setItem(BOARD_TIMEFRAME_KEY, next);
    } catch {
      // Ignore storage limits
    }
  };

  const handleStepMonth = (delta: number) => {
    const dt = new Date(Date.UTC(calYear, calMonth + delta, 1));
    setCalYear(dt.getUTCFullYear());
    setCalMonth(dt.getUTCMonth());
  };

  const handleResetToCurrentMonth = () => {
    const [y, m] = getTodayIST().split("-").map(Number);
    setCalYear(y);
    setCalMonth(m - 1);
  };

  const handleOpenShareCard = (
    scope: ShareCardScope = "MONTH",
    dateIso?: string,
  ) => {
    setShareFocusDate(dateIso ?? null);
    setShareCardScope(scope);
    setShareCardOpen(true);
  };
  const [riskRules, setRiskRules] = useState<RiskRulesConfig>(() =>
    loadRiskRulesForUser(null),
  );

  useEffect(() => {
    setRiskRules(loadRiskRulesForUser(user?.id));
  }, [user?.id]);

  const handleSaveRiskRules = (next: RiskRulesConfig) => {
    setRiskRules(next);
    try {
      const key = `arthadesk_risk_rules_${user?.id || "guest"}`;
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Ignore storage issues
    }
  };

  const handleOpenSyncBroker = (broker: BrokerName = "Groww") => {
    setSyncInitialBroker(broker);
    setSyncModalOpen(true);
  };

  const effectiveMode: WorkspaceMode = user ? workspaceMode : "DEMO";

  const handleLayoutModeChange = (next: LayoutMode) => {
    setLayoutMode(next);
    try {
      localStorage.setItem(LAYOUT_MODE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  };

  const handleToggleSubsetBroker = (broker: BrokerName) => {
    setSelectedBrokerSubset((prev) => {
      if (prev.includes(broker)) {
        if (prev.length <= 1) return prev;
        const next = prev.filter((item) => item !== broker);
        if (activeFilter === broker) {
          setActiveFilter("ALL");
          if (layoutMode === "tabs" && activeView === "BROKER") {
            setActiveView("OVERVIEW");
          }
        }
        if (selectedBroker === broker) {
          setSelectedBroker(next[0]);
        }
        return next;
      }
      return BROKER_ORDER.filter((b) => prev.includes(b) || b === broker);
    });
  };

  const handleResetSubsetAll = () => {
    setSelectedBrokerSubset([...BROKER_ORDER]);
  };

  const allowedBrokerSet = useMemo(
    () => new Set<BrokerName>(selectedBrokerSubset),
    [selectedBrokerSubset],
  );

  const visibleBrokers = useMemo(
    () => brokers.filter((b) => allowedBrokerSet.has(b.broker_name)),
    [brokers, allowedBrokerSet],
  );

  const visibleBrokerIds = useMemo(
    () => new Set(visibleBrokers.map((b) => b.id)),
    [visibleBrokers],
  );

  const visibleEntries = useMemo(
    () => entries.filter((e) => visibleBrokerIds.has(e.broker_id)),
    [entries, visibleBrokerIds],
  );

  const visiblePrimaryBroker = useMemo(
    () => visibleBrokers.find((b) => b.is_primary) ?? visibleBrokers[0],
    [visibleBrokers],
  );

  const enrichedEntries = useMemo(
    () => enrichLedgerEntries(visibleBrokers, visibleEntries),
    [visibleBrokers, visibleEntries],
  );

  const scopedProofEntries = useMemo(
    () =>
      activeFilter === "ALL"
        ? enrichedEntries
        : enrichedEntries.filter((e) => e.broker_name === activeFilter),
    [enrichedEntries, activeFilter],
  );

  const {
    kpi,
    brokerStats,
    periodCapitalFlow,
    periodBadgeLabel,
  } = useMemo(
    () =>
      computeScopedBoardStats({
        brokers: visibleBrokers,
        entries: visibleEntries,
        activeFilter,
        timeframe,
        calYear,
        calMonth,
        weekStartISO,
      }),
    [
      visibleBrokers,
      visibleEntries,
      activeFilter,
      timeframe,
      calYear,
      calMonth,
      weekStartISO,
    ],
  );

  const accountOverallKpi = useMemo(
    () => computeKpiSummary(brokers, entries, "ALL"),
    [brokers, entries],
  );

  const dailyMap = useMemo(
    () => buildDailyCellMap(enrichedEntries, activeFilter),
    [enrichedEntries, activeFilter],
  );

  const monthlyBoardSummary = useMemo(
    () =>
      buildMonthlyBoardSummary(enrichedEntries, activeFilter, calYear, calMonth),
    [enrichedEntries, activeFilter, calYear, calMonth],
  );

  const weeklyBoardSummary = useMemo(
    () =>
      buildWeeklyBoardSummary(
        enrichedEntries,
        dailyMap,
        activeFilter,
        weekStartISO,
      ),
    [enrichedEntries, dailyMap, activeFilter, weekStartISO],
  );

  const monthRangeInfo = useMemo(
    () => getMonthRangeInfo(calYear, calMonth),
    [calYear, calMonth],
  );

  const equityCurve = useMemo(
    () => buildEquityCurve(visibleBrokers, enrichedEntries),
    [visibleBrokers, enrichedEntries],
  );

  const monthlyPnl = useMemo(
    () => buildMonthlyPnl(enrichedEntries, activeFilter),
    [enrichedEntries, activeFilter],
  );

  const segmentBreakdown = useMemo(
    () => buildSegmentContribution(enrichedEntries, activeFilter),
    [enrichedEntries, activeFilter],
  );

  const strategyPerformance = useMemo(
    () => buildStrategyPerformance(enrichedEntries, activeFilter),
    [enrichedEntries, activeFilter],
  );

  const mistakeCosts = useMemo(
    () => buildMistakeCostBreakdown(enrichedEntries, activeFilter),
    [enrichedEntries, activeFilter],
  );

  const expiryComparison = useMemo(
    () => buildExpiryVsNormalPerformance(enrichedEntries, activeFilter),
    [enrichedEntries, activeFilter],
  );

  // Daily Loss Limit & Overtrading Kill-Switch Evaluation (on My Real Desk)
  const isRealDeskActive = workspaceMode === "REAL" && Boolean(user);
  const todayKillStats = useMemo(() => {
    if (!isRealDeskActive) {
      return { todayNetPnl: 0, todayTradeCount: 0 };
    }
    let net = 0;
    let count = 0;
    for (const e of visibleEntries) {
      if (e.entry_type === "TRADE" && e.entry_date === todayIST) {
        net += e.net_amount;
        count += 1;
      }
    }
    return {
      todayNetPnl: Number(net.toFixed(2)),
      todayTradeCount: count,
    };
  }, [isRealDeskActive, visibleEntries, todayIST]);

  const killSwitchStatus = useMemo(() => {
    const reasons: string[] = [];
    if (isRealDeskActive && riskRules.enabled) {
      if (
        riskRules.maxDailyLoss > 0 &&
        todayKillStats.todayNetPnl <= -riskRules.maxDailyLoss
      ) {
        reasons.push(
          `Today's net loss (${formatINR(todayKillStats.todayNetPnl)}) breached Max Daily Loss (-${formatINR(riskRules.maxDailyLoss)})`,
        );
      }
      if (
        riskRules.maxTradesPerDay > 0 &&
        todayKillStats.todayTradeCount > riskRules.maxTradesPerDay
      ) {
        reasons.push(
          `Logged ${todayKillStats.todayTradeCount} trades today (Max Limit: ${riskRules.maxTradesPerDay})`,
        );
      }
    }
    return {
      active: reasons.length > 0,
      reasons,
    };
  }, [isRealDeskActive, riskRules, todayKillStats]);

  const handleEnterDemo = () => {
    try {
      sessionStorage.setItem(DEMO_GATE_KEY, "1");
    } catch {
      // Ignore storage errors
    }
    setEnteredDemo(true);
    setWorkspaceMode("DEMO");
    setEntryStage("DASHBOARD");
  };

  const handleLaunchDashboard = () => {
    if (user) {
      setWorkspaceMode("REAL");
      setEntryStage("DASHBOARD");
    } else {
      setEntryStage("AUTH");
    }
  };

  const handleWorkspaceModeChange = (mode: WorkspaceMode) => {
    setDrawerOpen(false);
    setSyncModalOpen(false);
    if (mode === "REAL") {
      if (!user) {
        setEntryStage("AUTH");
        return;
      }
      setWorkspaceMode("REAL");
    } else {
      setWorkspaceMode("DEMO");
    }
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#030508] font-num text-xs text-slate-400">
        Initializing ArthaDesk...
      </div>
    );
  }

  // Password recovery link flow (Set New Password)
  if (passwordRecoveryMode) {
    return (
      <AuthScreen
        initialMode="recovery"
        onPasswordResetComplete={() => {
          clearPasswordRecovery();
          if (user) {
            setWorkspaceMode("REAL");
            setEntryStage("DASHBOARD");
          } else {
            setEntryStage("AUTH");
          }
        }}
        onEnterDemo={() => {
          clearPasswordRecovery();
          handleEnterDemo();
        }}
        onBackToLanding={() => {
          clearPasswordRecovery();
          setEntryStage("LANDING");
        }}
        hasActiveDemoSession={enteredDemo}
      />
    );
  }

  // Landing screen when user hasn't entered Dashboard/Auth (unless returning via logo)
  if (!user && entryStage === "LANDING") {
    return (
      <>
        {verifyProofId && (
          <PublicProofVerificationCard
            proofId={verifyProofId}
            onDismiss={handleDismissVerify}
          />
        )}
        <LandingPage
          onLaunchDashboard={handleLaunchDashboard}
          onEnterGuestDemo={handleEnterDemo}
        />
      </>
    );
  }

  // Full-page Login / Sign-up screen
  if (!user && entryStage === "AUTH") {
    return (
      <>
        {verifyProofId && (
          <PublicProofVerificationCard
            proofId={verifyProofId}
            onDismiss={handleDismissVerify}
          />
        )}
        <AuthScreen
          onEnterDemo={handleEnterDemo}
          onBackToLanding={() => setEntryStage("LANDING")}
          hasActiveDemoSession={enteredDemo}
        />
      </>
    );
  }

  // Also allow authenticated users to visit LandingPage if they explicitly clicked brand logo
  if (user && entryStage === "LANDING") {
    return (
      <>
        {verifyProofId && (
          <PublicProofVerificationCard
            proofId={verifyProofId}
            onDismiss={handleDismissVerify}
          />
        )}
        <LandingPage
          onLaunchDashboard={() => {
            setWorkspaceMode("REAL");
            setEntryStage("DASHBOARD");
          }}
          onEnterGuestDemo={() => {
            setWorkspaceMode("DEMO");
            setEntryStage("DASHBOARD");
          }}
        />
      </>
    );
  }

  const handleSelectBrokerWorkspace = (broker: BrokerName) => {
    setSelectedBroker(broker);
    setActiveFilter(broker);
    handleLayoutModeChange("tabs");
    setActiveView("BROKER");
  };

  const handleGlobalFilterChange = (filter: BrokerFilter) => {
    setActiveFilter(filter);
    if (filter !== "ALL") {
      setSelectedBroker(filter);
    } else if (layoutMode === "tabs" && activeView === "BROKER") {
      setActiveView("OVERVIEW");
    }
  };

  const handleViewChange = (view: WorkspaceView) => {
    if (view === "OVERVIEW") {
      setActiveFilter("ALL");
      setActiveView("OVERVIEW");
      return;
    }
    if (view === "BROKER") {
      setActiveFilter(selectedBroker);
      setActiveView("BROKER");
      return;
    }
    if (activeView === "BROKER") {
      setActiveFilter("ALL");
    }
    setActiveView(view);
  };

  const handleOpenDayDrawer = (isoDate: string) => {
    setEditingEntry(null);
    setDrawerBrokerOverride(activeView === "BROKER" ? selectedBroker : null);
    setDrawerDate(isoDate);
    setDrawerTab("TRADE");
    setDrawerOpen(true);
  };

  const handleOpenQuickTrade = (brokerOverride?: BrokerName) => {
    setEditingEntry(null);
    setDrawerBrokerOverride(
      brokerOverride ?? (activeView === "BROKER" ? selectedBroker : null),
    );
    setDrawerDate(todayIST);
    setDrawerTab("TRADE");
    setDrawerOpen(true);
  };

  const handleOpenCapitalModal = (brokerOverride?: BrokerName) => {
    setEditingEntry(null);
    setDrawerBrokerOverride(
      brokerOverride ?? (activeView === "BROKER" ? selectedBroker : null),
    );
    setDrawerDate(todayIST);
    setDrawerTab("CAPITAL");
    setDrawerOpen(true);
  };

  const handleEditEntry = (entry: EnrichedLedgerEntry) => {
    setEditingEntry(entry);
    setDrawerBrokerOverride(null);
    setDrawerDate(entry.entry_date);
    setDrawerOpen(true);
  };

  const handleSaveEntry = async (input: NewEntryInput, editId?: string) => {
    if (editId) {
      await updateEntry(editId, input);
    } else {
      await addEntry(input);
    }
  };

  return (
    <>
      {verifyProofId && (
        <PublicProofVerificationCard
          proofId={verifyProofId}
          onDismiss={handleDismissVerify}
        />
      )}
      <div className="min-h-screen overflow-x-clip bg-[#f8fafc] bg-light-dot-grid text-[#0f172a] transition-colors duration-200 dark:bg-[#080d16] dark:bg-none dark:text-slate-100">
        <HeaderBar
        layoutMode={layoutMode}
        onLayoutModeChange={handleLayoutModeChange}
        activeView={activeView}
        onViewChange={handleViewChange}
        activeFilter={activeFilter}
        onFilterChange={handleGlobalFilterChange}
        selectedBrokerSubset={selectedBrokerSubset}
        onToggleSubsetBroker={handleToggleSubsetBroker}
        onResetSubsetAll={handleResetSubsetAll}
        selectedBroker={selectedBroker}
        brokerStats={brokerStats}
        onSelectBrokerWorkspace={handleSelectBrokerWorkspace}
        user={user}
        isDemoMode={isDemoMode}
        workspaceMode={effectiveMode}
        onWorkspaceModeChange={handleWorkspaceModeChange}
        onOpenSyncGroww={() =>
          handleOpenSyncBroker(
            layoutMode === "tabs" && activeView === "BROKER"
              ? selectedBroker
              : activeFilter !== "ALL"
              ? activeFilter
              : selectedBrokerSubset[0] ?? "Groww",
          )
        }
        onOpenQuickTrade={() => handleOpenQuickTrade()}
        onOpenCapitalModal={() => handleOpenCapitalModal()}
        onOpenImportModal={() => setImportModalOpen(true)}
        onOpenAuthScreen={() => setEntryStage("AUTH")}
        onBackToLanding={() => setEntryStage("LANDING")}
        onSignOut={async () => {
          await signOut();
          setEntryStage("LANDING");
        }}
        onOpenLotCalc={() => setLotCalcModalOpen(true)}
        onOpenRiskRules={() => setRiskRulesModalOpen(true)}
        onOpenProfileDashboard={(tab) => {
          setProfileModalTab(tab);
          setProfileModalOpen(true);
        }}
        profileSummary={{
          netPnl: accountOverallKpi.netTradingPnl,
          tradeCount: accountOverallKpi.tradeCount,
          balance: accountOverallKpi.currentTotalBalance,
        }}
        isKillSwitchActive={killSwitchStatus.active}
      />

      <main className="mx-auto w-full max-w-[1600px] space-y-4 sm:space-y-6 px-3.5 py-3.5 pb-24 sm:px-4 sm:py-6 sm:pb-16 lg:px-6">
        {killSwitchStatus.active && (
          <div className="flex flex-col justify-between gap-3 rounded-2xl border-2 border-rose-500/80 bg-rose-50 px-5 py-4 text-rose-900 shadow-lg shadow-rose-600/10 dark:border-rose-500/70 dark:bg-rose-950/70 dark:text-rose-100 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-600 text-white">
                <AlertOctagon className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-display text-xs font-bold uppercase tracking-wider text-red-700 dark:text-red-300 sm:text-sm">
                  KILL-SWITCH ACTIVE — STOP TRADING FOR TODAY
                </h2>
                <p className="mt-0.5 text-xs text-red-800 dark:text-red-200">
                  {killSwitchStatus.reasons.join(" · ")}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRiskRulesModalOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-red-400/70 bg-white/80 px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-white dark:border-red-500/50 dark:bg-red-900/50 dark:text-red-100 dark:hover:bg-red-900 sm:self-auto"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              Review Risk Rules
            </button>
          </div>
        )}
        {statusBanner && (
          <div
            className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 text-xs leading-snug sm:gap-3 sm:px-4 sm:py-2.5 ${
              statusBanner.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#86F2D4]"
                : statusBanner.type === "error"
                ? "border-red-200 bg-red-50 text-red-800 dark:border-red-500/35 dark:bg-red-500/10 dark:text-red-200"
                : "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/35 dark:bg-indigo-500/10 dark:text-indigo-200"
            }`}
          >
            <div className="flex items-center gap-2">
              {statusBanner.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-[#00D09C]" />
              ) : statusBanner.type === "error" ? (
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              ) : (
                <Info className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              )}
              <span>{statusBanner.message}</span>
            </div>
            <button
              onClick={clearBanner}
              className="rounded p-1 opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {dataLoading && (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600 shadow-sm dark:border-[#1C212C] dark:bg-[#10131A] dark:text-slate-400 dark:shadow-none">
            Syncing ledger with Supabase...
          </div>
        )}

        {/* Demo Preview Banner */}
        {(workspaceMode === "DEMO" || !user) && (
          <div className="flex flex-col justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs dark:border-amber-500/25 dark:bg-amber-500/[0.06] sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-200">
              <Eye className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                <strong>Demo Preview</strong> — Sample multi-broker dataset (isolated from your real Supabase account).
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleWorkspaceModeChange("REAL")}
              className="self-start font-semibold text-amber-900 underline-offset-2 hover:underline dark:text-amber-300 sm:self-auto"
            >
              {user ? "Switch to My Real Desk →" : "Sign In for My Real Desk →"}
            </button>
          </div>
        )}

        {/* Clean Actionable Empty State on My Real Desk when trades === 0 */}
        {workspaceMode === "REAL" &&
          Boolean(user) &&
          !dataLoading &&
          !(layoutMode === "tabs" && activeView === "BROKER") &&
          visibleEntries.filter((e) => e.entry_type === "TRADE").length === 0 && (
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm dark:border-emerald-500/35 dark:bg-[#0f172a]/90 dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] lg:flex-row lg:items-center">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Welcome to Your Real Trading Desk
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Your broker accounts ({selectedBrokerSubset.join(", ")}) are ready at ₹0.00. Sync a broker report, log a trade, or record starting capital to begin.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleOpenSyncBroker(selectedBrokerSubset[0] ?? "Groww")
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>Sync Brokers</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenQuickTrade()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-100 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Log Trade</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenCapitalModal()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-200 dark:border-slate-600/70 dark:bg-slate-800/90 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  <ArrowDownUp className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
                  <span>Add Initial Capital (Deposit/Out)</span>
                </button>
              </div>
            </div>
          )}

        {/* SINGLE BOARD MODE (DEFAULT) */}
        {layoutMode === "single" && (
          <>
            {/* 1. Full KPI Command Strip */}
            <section id="section-overview" className="scroll-mt-32 space-y-4">
              <div className="flex flex-col justify-between gap-2 lg:flex-row lg:items-center">
                <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-start">
                  <span className="font-display text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Command Board ·{" "}
                    {activeFilter === "ALL"
                      ? selectedBrokerSubset.length === BROKER_ORDER.length
                        ? "All Brokers Combined"
                        : `Selected (${selectedBrokerSubset.join(", ")})`
                      : activeFilter}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleWorkspaceModeChange(
                        effectiveMode === "REAL" ? "DEMO" : "REAL",
                      )
                    }
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium transition md:hidden ${
                      effectiveMode === "REAL"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300"
                        : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300"
                    }`}
                    title="Tap to switch workspace"
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        effectiveMode === "REAL"
                          ? "bg-emerald-500 dark:bg-emerald-400"
                          : "bg-amber-500 dark:bg-amber-400"
                      }`}
                    />
                    <span>
                      {effectiveMode === "REAL" ? "Real Desk" : "Demo"}
                    </span>
                  </button>
                </div>

                {/* Timeframe Board Switcher (Overall | Monthly | Weekly) + Inline Period Navigator */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700/80 dark:bg-slate-900">
                    {(
                      [
                        { id: "overall", label: "Overall" },
                        { id: "monthly", label: "Monthly" },
                        { id: "weekly", label: "Weekly" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleTimeframeChange(opt.id)}
                        className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                          timeframe === opt.id
                            ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-emerald-300"
                            : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {timeframe === "monthly" && (
                    <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700/80 dark:bg-slate-900">
                      <button
                        type="button"
                        onClick={() => handleStepMonth(-1)}
                        className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                        aria-label="Previous Month"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <span className="font-num tabular-nums min-w-[110px] text-center font-semibold text-slate-800 dark:text-slate-200">
                        {monthRangeInfo.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleStepMonth(1)}
                        className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                        aria-label="Next Month"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={handleResetToCurrentMonth}
                        className="ml-0.5 rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-200 dark:border-slate-600/70 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                      >
                        This Month
                      </button>
                    </div>
                  )}

                  {timeframe === "weekly" && (
                    <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700/80 dark:bg-slate-900">
                      <button
                        type="button"
                        onClick={() =>
                          setWeekStartISO((prev) => addDaysISO(prev, -7))
                        }
                        className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                        aria-label="Previous Week"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <span className="font-num tabular-nums min-w-[138px] text-center font-semibold text-slate-800 dark:text-slate-200">
                        {formatWeekRangeLabel(weekStartISO)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setWeekStartISO((prev) => addDaysISO(prev, 7))
                        }
                        className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                        aria-label="Next Week"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setWeekStartISO(getMondayOfDateISO(getTodayIST()))
                        }
                        className="ml-0.5 rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-200 dark:border-slate-600/70 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                      >
                        This Week
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <KpiSummaryStrip
                kpi={kpi}
                brokerStats={brokerStats}
                activeFilter={activeFilter}
                timeframe={timeframe}
                periodBadgeLabel={periodBadgeLabel}
                periodCapitalFlow={periodCapitalFlow}
              />
            </section>

            {/* 2. Broker Cards Grid + Monthly/Weekly Boards */}
            <div id="section-brokers" className="scroll-mt-32 space-y-4">
              <BrokerMatrix
                stats={brokerStats}
                activeFilter={activeFilter}
                onToggleBrokerFilter={(b) =>
                  handleGlobalFilterChange(activeFilter === b ? "ALL" : b)
                }
                onOpenBrokerFocus={handleSelectBrokerWorkspace}
                onUpdateMargin={updateBrokerMargin}
                onSyncBroker={handleOpenSyncBroker}
                periodBadgeLabel={periodBadgeLabel}
              />

              {timeframe === "monthly" && (
                <MonthlyBoardStrip
                  summary={monthlyBoardSummary}
                  onSelectWeek={(ws) => {
                    setWeekStartISO(ws);
                    handleTimeframeChange("weekly");
                  }}
                />
              )}

              {timeframe === "weekly" && (
                <WeeklyBoardPanel
                  summary={weeklyBoardSummary}
                  onSelectDay={handleOpenDayDrawer}
                />
              )}
            </div>

            {/* 3. Interactive Visual Analytics Row (Equity Curve 8 cols + Monthly P&L 4 cols) */}
            <div id="section-charts" className="scroll-mt-32">
              <AnalyticsCharts
                equityCurve={equityCurve}
                monthlyPnl={monthlyPnl}
                segmentBreakdown={segmentBreakdown}
                strategyPerformance={strategyPerformance}
                mistakeCosts={mistakeCosts}
                expiryComparison={expiryComparison}
                brokerStats={brokerStats}
                activeFilter={activeFilter}
                layoutSection="CHARTS_ONLY"
              />
            </div>

            {/* 4. Full Monthly Trading Calendar */}
            <div id="section-calendar" className="scroll-mt-32">
              <TradingCalendar
                year={calYear}
                month={calMonth}
                onMonthChange={(y, m) => {
                  setCalYear(y);
                  setCalMonth(m);
                }}
                dailyMap={dailyMap}
                activeFilter={activeFilter}
                selectedDate={drawerOpen ? drawerDate : null}
                onSelectDate={handleOpenDayDrawer}
                onSharePnlCard={() => handleOpenShareCard("MONTH")}
              />
            </div>

            {/* 5. Deep Performance & Discipline Breakdown */}
            <div id="section-analytics" className="scroll-mt-32">
              <AnalyticsCharts
                equityCurve={equityCurve}
                monthlyPnl={monthlyPnl}
                segmentBreakdown={segmentBreakdown}
                strategyPerformance={strategyPerformance}
                mistakeCosts={mistakeCosts}
                expiryComparison={expiryComparison}
                brokerStats={brokerStats}
                activeFilter={activeFilter}
                layoutSection="DEEP_ONLY"
              />
            </div>

            {/* 6. AI/ML & Blockchain Integrity Row */}
            <div id="section-ml-proof" className="scroll-mt-32">
              <ProofVerifyBadge
                entries={scopedProofEntries}
                riskRules={riskRules}
                todayIST={todayIST}
                periodLabel={`${periodBadgeLabel} · ${activeFilter === "ALL" ? "All Brokers" : activeFilter}`}
                isRealDeskActive={isRealDeskActive}
                supabase={supabase}
                userId={user?.id}
              />
            </div>

            {/* 7. Full Interactive Running Balance Ledger */}
            <div id="section-ledger" className="scroll-mt-32">
              <LedgerTable
                enrichedEntries={enrichedEntries}
                activeFilter={activeFilter}
                availableBrokers={selectedBrokerSubset}
                onEditEntry={handleEditEntry}
                onDeleteEntry={deleteEntry}
                onOpenTaxReport={() => setTaxReportModalOpen(true)}
              />
            </div>
          </>
        )}

        {/* MULTI-TAB MODE */}
        {layoutMode === "tabs" && activeView === "OVERVIEW" && (
          <>
            <div className="space-y-4">
              <div className="flex flex-col justify-between gap-2.5 lg:flex-row lg:items-center">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Desk Overview ·{" "}
                    {activeFilter === "ALL"
                      ? selectedBrokerSubset.length === BROKER_ORDER.length
                        ? "All Brokers Combined"
                        : `Selected (${selectedBrokerSubset.join(", ")})`
                      : activeFilter}
                  </span>
                </div>

                {/* Timeframe Board Switcher (Overall | Monthly | Weekly) + Inline Period Navigator */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700/80 dark:bg-slate-900">
                    {(
                      [
                        { id: "overall", label: "Overall" },
                        { id: "monthly", label: "Monthly" },
                        { id: "weekly", label: "Weekly" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleTimeframeChange(opt.id)}
                        className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                          timeframe === opt.id
                            ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-emerald-300"
                            : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {timeframe === "monthly" && (
                    <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700/80 dark:bg-slate-900">
                      <button
                        type="button"
                        onClick={() => handleStepMonth(-1)}
                        className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                        aria-label="Previous Month"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <span className="font-num tabular-nums min-w-[110px] text-center font-semibold text-slate-800 dark:text-slate-200">
                        {monthRangeInfo.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleStepMonth(1)}
                        className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                        aria-label="Next Month"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={handleResetToCurrentMonth}
                        className="ml-0.5 rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-200 dark:border-slate-600/70 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                      >
                        This Month
                      </button>
                    </div>
                  )}

                  {timeframe === "weekly" && (
                    <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700/80 dark:bg-slate-900">
                      <button
                        type="button"
                        onClick={() =>
                          setWeekStartISO((prev) => addDaysISO(prev, -7))
                        }
                        className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                        aria-label="Previous Week"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <span className="font-num tabular-nums min-w-[138px] text-center font-semibold text-slate-800 dark:text-slate-200">
                        {formatWeekRangeLabel(weekStartISO)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setWeekStartISO((prev) => addDaysISO(prev, 7))
                        }
                        className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                        aria-label="Next Week"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setWeekStartISO(getMondayOfDateISO(getTodayIST()))
                        }
                        className="ml-0.5 rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-200 dark:border-slate-600/70 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                      >
                        This Week
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <KpiSummaryStrip
                kpi={kpi}
                brokerStats={brokerStats}
                activeFilter={activeFilter}
                timeframe={timeframe}
                periodBadgeLabel={periodBadgeLabel}
                periodCapitalFlow={periodCapitalFlow}
              />
            </div>

            <BrokerMatrix
              stats={brokerStats}
              activeFilter={activeFilter}
              onToggleBrokerFilter={(b) =>
                handleGlobalFilterChange(activeFilter === b ? "ALL" : b)
              }
              onOpenBrokerFocus={handleSelectBrokerWorkspace}
              onUpdateMargin={updateBrokerMargin}
              onSyncBroker={handleOpenSyncBroker}
              periodBadgeLabel={periodBadgeLabel}
            />

            {timeframe === "monthly" && (
              <MonthlyBoardStrip
                summary={monthlyBoardSummary}
                onSelectWeek={(ws) => {
                  setWeekStartISO(ws);
                  handleTimeframeChange("weekly");
                }}
              />
            )}

            {timeframe === "weekly" && (
              <WeeklyBoardPanel
                summary={weeklyBoardSummary}
                onSelectDay={handleOpenDayDrawer}
              />
            )}

            <AnalyticsCharts
              equityCurve={equityCurve}
              monthlyPnl={monthlyPnl}
              segmentBreakdown={segmentBreakdown}
              strategyPerformance={strategyPerformance}
              mistakeCosts={mistakeCosts}
              expiryComparison={expiryComparison}
              brokerStats={brokerStats}
              activeFilter={activeFilter}
              layoutSection="CHARTS_ONLY"
            />
          </>
        )}

        {layoutMode === "tabs" && activeView === "BROKER" && brokerStats.length > 0 && (
          <BrokerWorkspace
            brokerName={selectedBroker}
            brokerStat={
              brokerStats.find((s) => s.broker.broker_name === selectedBroker) ??
              brokerStats[0]
            }
            kpi={kpi}
            periodCapitalFlow={periodCapitalFlow}
            timeframe={timeframe}
            periodBadgeLabel={periodBadgeLabel}
            entries={scopedProofEntries}
            dailyMap={dailyMap}
            calYear={calYear}
            calMonth={calMonth}
            onMonthChange={(y, m) => {
              setCalYear(y);
              setCalMonth(m);
            }}
            selectedDate={drawerOpen ? drawerDate : null}
            onSelectDate={handleOpenDayDrawer}
            equityCurve={equityCurve}
            monthlyPnl={monthlyPnl}
            segmentBreakdown={segmentBreakdown}
            strategyPerformance={strategyPerformance}
            mistakeCosts={mistakeCosts}
            expiryComparison={expiryComparison}
            riskRules={riskRules}
            todayIST={todayIST}
            isRealDeskActive={isRealDeskActive}
            supabase={supabase}
            userId={user?.id}
            onBackToOverview={() => handleViewChange("OVERVIEW")}
            onUpdateMargin={updateBrokerMargin}
            onSyncBroker={handleOpenSyncBroker}
            onLogTrade={(b) => handleOpenQuickTrade(b)}
            onDepositOut={(b) => handleOpenCapitalModal(b)}
            onEditEntry={handleEditEntry}
            onDeleteEntry={deleteEntry}
            onOpenTaxReport={() => setTaxReportModalOpen(true)}
            onSharePnlCard={() => handleOpenShareCard("MONTH")}
          />
        )}

        {layoutMode === "tabs" && activeView === "CALENDAR" && (
          <TradingCalendar
            year={calYear}
            month={calMonth}
            onMonthChange={(y, m) => {
              setCalYear(y);
              setCalMonth(m);
            }}
            dailyMap={dailyMap}
            activeFilter={activeFilter}
            availableBrokers={selectedBrokerSubset}
            onBrokerFilterChange={handleGlobalFilterChange}
            selectedDate={drawerOpen ? drawerDate : null}
            onSelectDate={handleOpenDayDrawer}
            onSharePnlCard={() => handleOpenShareCard("MONTH")}
          />
        )}

        {layoutMode === "tabs" && activeView === "ANALYTICS" && (
          <>
            <AnalyticsCharts
              equityCurve={equityCurve}
              monthlyPnl={monthlyPnl}
              segmentBreakdown={segmentBreakdown}
              strategyPerformance={strategyPerformance}
              mistakeCosts={mistakeCosts}
              expiryComparison={expiryComparison}
              brokerStats={brokerStats}
              activeFilter={activeFilter}
              layoutSection="DEEP_ONLY"
              onBrokerFilterChange={handleGlobalFilterChange}
            />
            <ProofVerifyBadge
              entries={scopedProofEntries}
              riskRules={riskRules}
              todayIST={todayIST}
              periodLabel={`${periodBadgeLabel} · ${activeFilter === "ALL" ? "All Brokers" : activeFilter}`}
              isRealDeskActive={isRealDeskActive}
              supabase={supabase}
              userId={user?.id}
            />
          </>
        )}

        {layoutMode === "tabs" && activeView === "LEDGER" && (
          <LedgerTable
            enrichedEntries={enrichedEntries}
            activeFilter={activeFilter}
            availableBrokers={selectedBrokerSubset}
            onEditEntry={handleEditEntry}
            onDeleteEntry={deleteEntry}
            onOpenTaxReport={() => setTaxReportModalOpen(true)}
          />
        )}
      </main>

      <DayDetailDrawer
        isOpen={drawerOpen}
        date={drawerDate}
        initialTab={drawerTab}
        editingEntry={editingEntry}
        brokers={visibleBrokers}
        primaryBrokerId={
          visiblePrimaryBroker?.id ?? visibleBrokers[0]?.id ?? primaryBroker?.id ?? ""
        }
        defaultBrokerId={
          drawerBrokerOverride
            ? visibleBrokers.find((b) => b.broker_name === drawerBrokerOverride)?.id
            : undefined
        }
        daySummary={dailyMap.get(drawerDate)}
        vaultStrategies={botVault.activeStrategyNames}
        onClose={() => {
          setDrawerOpen(false);
          setEditingEntry(null);
        }}
        onDateChange={setDrawerDate}
        onSaveEntry={handleSaveEntry}
        onDeleteEntry={deleteEntry}
        onToggleHoliday={toggleHoliday}
        onShareDay={(isoDate) => handleOpenShareCard("DAY", isoDate)}
      />

      <ImportBackupModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        brokers={visibleBrokers}
        entries={visibleEntries}
        enrichedEntries={enrichedEntries}
        isDemoMode={isDemoMode}
        onBulkImport={bulkImportEntries}
        onRestoreBackup={restoreBackupJSON}
        onResetDemo={resetDemoData}
        onOpenTaxReport={() => setTaxReportModalOpen(true)}
      />

      <SyncBrokersModal
        isOpen={syncModalOpen}
        onClose={() => setSyncModalOpen(false)}
        brokers={visibleBrokers}
        brokerStats={brokerStats}
        initialBroker={syncInitialBroker}
        entries={visibleEntries}
        workspaceMode={effectiveMode}
        vaultStrategies={botVault.activeStrategyNames}
        onBulkImport={bulkImportEntries}
        onSaveSnapshot={saveBrokerSnapshot}
        onSaveScreenshotTrade={addEntry}
        onSyncBrokerBalance={syncBrokerBalance}
      />

      <RiskRulesModal
        isOpen={riskRulesModalOpen}
        onClose={() => setRiskRulesModalOpen(false)}
        rules={riskRules}
        onSaveRules={handleSaveRiskRules}
        todayNetPnl={todayKillStats.todayNetPnl}
        todayTradeCount={todayKillStats.todayTradeCount}
        isKillSwitchActive={killSwitchStatus.active}
        breachReasons={killSwitchStatus.reasons}
      />

      <LotRiskCalcModal
        isOpen={lotCalcModalOpen}
        onClose={() => setLotCalcModalOpen(false)}
        defaultCapital={
          kpi.tradingCapital > 0
            ? kpi.tradingCapital
            : kpi.currentTotalBalance > 0
            ? kpi.currentTotalBalance
            : 100000
        }
      />

      <TaxCaReportModal
        isOpen={taxReportModalOpen}
        onClose={() => setTaxReportModalOpen(false)}
        enrichedEntries={enrichedEntries}
        availableBrokers={selectedBrokerSubset}
        userEmail={user?.email}
      />

      <SharePnlCardModal
        isOpen={shareCardOpen}
        onClose={() => setShareCardOpen(false)}
        enrichedEntries={enrichedEntries}
        activeFilter={activeFilter}
        calYear={calYear}
        calMonth={calMonth}
        weekStartISO={weekStartISO}
        focusDate={shareFocusDate}
        initialScope={shareCardScope}
      />

      <ProfileDashboardModal
        isOpen={profileModalOpen}
        initialTab={profileModalTab}
        onClose={() => setProfileModalOpen(false)}
        user={user}
        supabase={supabase}
        workspaceMode={effectiveMode}
        layoutMode={layoutMode}
        brokers={brokers}
        entries={entries}
        riskRules={riskRules}
        isKillSwitchActive={killSwitchStatus.active}
        onWorkspaceModeChange={handleWorkspaceModeChange}
        onLayoutModeChange={handleLayoutModeChange}
        onOpenBrokerFocus={handleSelectBrokerWorkspace}
        onSyncBroker={handleOpenSyncBroker}
        onLogTrade={(b) => handleOpenQuickTrade(b)}
        onOpenRiskRules={() => setRiskRulesModalOpen(true)}
        onOpenTaxReport={() => setTaxReportModalOpen(true)}
        onOpenImportModal={() => setImportModalOpen(true)}
        onSignOut={async () => {
          await signOut();
          setEntryStage("LANDING");
        }}
      />

      <ArthaChat
        workspaceMode={effectiveMode}
        isDemoMode={isDemoMode}
        enrichedEntries={enrichedEntries}
        brokers={visibleBrokers}
        todayIST={todayIST}
        strategies={botVault.strategies}
        rules={botVault.rules}
        storageBackend={botVault.storageBackend}
        onAddStrategy={botVault.addStrategy}
        onUpdateStrategy={botVault.updateStrategy}
        onToggleStrategyActive={botVault.toggleStrategyActive}
        onDeleteStrategy={botVault.deleteStrategy}
        onSeedStarter16={botVault.seedStarter16}
        onBulkImportStrategies={botVault.bulkImportStrategies}
        onAddRule={botVault.addRule}
        onUpdateRule={botVault.updateRule}
        onDeleteRule={botVault.deleteRule}
        onResetDefaultRules={botVault.resetDefaultRules}
      />
      </div>
    </>
  );
}

export default App;
