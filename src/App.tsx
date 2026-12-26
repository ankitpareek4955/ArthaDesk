import { useEffect, useMemo, useRef, useState } from "react";
import { App as CapApp } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { SplashScreen } from "@capacitor/splash-screen";
import {
  AlertCircle,
  AlertOctagon,
  ArrowDownUp,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Info,
  Lock,
  Plus,
  RefreshCw,
  ShieldAlert,
  WifiOff,
  X,
  Zap,
} from "lucide-react";
import { AnalyticsCharts } from "./components/AnalyticsCharts";
import {
  AppSplashLoader,
  DashboardSkeleton,
} from "./components/AppSplashLoader";
import { ArthaChat } from "./components/ArthaChat";
import { AuthScreen } from "./components/AuthScreen";
import { BrokerMatrix } from "./components/BrokerMatrix";
import { BrokerWorkspace } from "./components/BrokerWorkspace";
import { CommandPaletteModal } from "./components/CommandPaletteModal";
import { DayDetailDrawer, type DrawerTab } from "./components/DayDetailDrawer";
import { DeskSidebarCards } from "./components/DeskSidebarCards";
import { FeeProfileModal } from "./components/FeeProfileModal";
import { SectionErrorBoundary } from "./components/SectionErrorBoundary";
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
import { ProLockBadge } from "./components/ProLockBadge";
import { ProUpgradeModal } from "./components/ProUpgradeModal";
import {
  PublicCompliancePages,
  type PublicRouteId,
} from "./components/PublicCompliancePages";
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
import { useEntitlement } from "./hooks/useEntitlement";
import {
  useTradeLedger,
  type NewEntryInput,
  type WorkspaceMode,
} from "./hooks/useTradeLedger";
import { useBotStrategies } from "./hooks/useBotStrategies";
import { useTheme } from "./context/ThemeContext";
import { supabase } from "./lib/supabaseClient";
import { isNativeApp } from "./utils/nativePlatform";
import { LandingPage } from "./pages/LandingPage";
import {
  BROKER_ORDER,
  type BoardTimeframe,
  type BrokerFeeProfile,
  type BrokerFilter,
  type BrokerName,
  type EnrichedLedgerEntry,
  type RiskRulesConfig,
} from "./types/trading";
import {
  buildDefaultFeeProfileMap,
  fetchSupabaseFeeProfiles,
  loadLocalFeeProfiles,
  saveSupabaseFeeProfile,
} from "./utils/feeProfiles";
import { formatDateIN, formatINR, getTodayIST } from "./utils/formatters";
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

const PUBLIC_ROUTE_SET = new Set<PublicRouteId>([
  "pricing",
  "refund-policy",
  "contact",
  "privacy",
  "terms",
]);

function parsePublicRouteFromLocation(): PublicRouteId | null {
  try {
    const rawHash = window.location.hash.replace(/^#\/?/, "").trim();
    const hashFirst = rawHash.split("?")[0]?.toLowerCase() as PublicRouteId;
    if (PUBLIC_ROUTE_SET.has(hashFirst)) return hashFirst;

    const baseUrl = import.meta.env.BASE_URL || "/";
    let path = window.location.pathname || "/";
    if (baseUrl.startsWith("/") && baseUrl !== "/" && path.startsWith(baseUrl)) {
      path = path.slice(baseUrl.length);
    }
    const cleanSlug = path.replace(/^\/+|\/+$/g, "").toLowerCase() as PublicRouteId;
    if (PUBLIC_ROUTE_SET.has(cleanSlug)) return cleanSlug;
  } catch {
    // Ignore URL parsing issues
  }
  return null;
}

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
    isOnline,
    offlineQueueCount,
    syncOfflineQueueNow,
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
    resetAllDeskData,
    signOut,
  } = useTradeLedger();

  const botVault = useBotStrategies(user, user ? workspaceMode : "DEMO");
  const {
    plans: billingPlans,
    orders: paymentOrders,
    proUntil,
    isProActive,
    daysRemaining,
    refreshEntitlement,
    schedulePendingRefresh,
  } = useEntitlement(user);
  const { isDark, toggleTheme } = useTheme();
  const [coldSplashDone, setColdSplashDone] = useState(false);
  const [oauthProcessing, setOauthProcessing] = useState(false);
  const [publicRoute, setPublicRoute] = useState<PublicRouteId | null>(() =>
    parsePublicRouteFromLocation(),
  );
  const [authNoticeMessage, setAuthNoticeMessage] = useState<string | null>(
    null,
  );
  const [checkoutNotice, setCheckoutNotice] = useState<{
    type: "ok" | "pending" | "err";
    text: string;
  } | null>(null);
  const [proModalOpen, setProModalOpen] = useState(false);
  const [proModalFeature, setProModalFeature] = useState<string | undefined>(
    undefined,
  );
  const [proModalDescription, setProModalDescription] = useState<
    string | undefined
  >(undefined);
  const [upgradeSuccessToast, setUpgradeSuccessToast] = useState<string | null>(
    null,
  );
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [feeProfileModalOpen, setFeeProfileModalOpen] = useState(false);
  const [feeProfiles, setFeeProfiles] = useState<
    Record<BrokerName, BrokerFeeProfile>
  >(() => buildDefaultFeeProfileMap());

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
  const [syncInitialTab, setSyncInitialTab] = useState<
    "REPORT" | "SCREENSHOT" | "SNAPSHOT"
  >("REPORT");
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
    commandPaletteOpen: false,
    feeProfileModalOpen: false,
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
    commandPaletteOpen,
    feeProfileModalOpen,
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
    if (isNativeApp()) {
      void SplashScreen.hide({ fadeOutDuration: 250 }).catch(() => undefined);
    }
    const timer = window.setTimeout(() => setColdSplashDone(true), 700);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPublicRoute(parsePublicRouteFromLocation());
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("hashchange", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("hashchange", onPopState);
    };
  }, []);

  const navigatePublicRoute = (route: PublicRouteId | null) => {
    setPublicRoute(route);
    try {
      const base = import.meta.env.BASE_URL || "/";
      if (
        (window.location.protocol === "http:" ||
          window.location.protocol === "https:") &&
        base.startsWith("/")
      ) {
        const nextUrl = route ? `${base}${route}` : base;
        window.history.pushState({}, document.title, nextUrl);
      } else {
        window.location.hash = route ? `#/${route}` : "";
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      // Ignore navigation history restrictions
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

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
            setOauthProcessing(true);
            try {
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
            } finally {
              setOauthProcessing(false);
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
        if (ui.commandPaletteOpen) {
          setCommandPaletteOpen(false);
          return;
        }
        if (ui.feeProfileModalOpen) {
          setFeeProfileModalOpen(false);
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
    if (!hasProAccess && delta < 0) {
      const targetMonthEndISO = new Date(
        Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0),
      )
        .toISOString()
        .slice(0, 10);
      if (targetMonthEndISO < addDaysISO(todayIST, -30)) {
        openBillingPaywall(
          "Unlock Full History & Analytics",
          "Free accounts include the latest 30 days. Upgrade to ArthaDesk Pro Pass to explore older monthly boards.",
        );
        return;
      }
    }
    setCalYear(dt.getUTCFullYear());
    setCalMonth(dt.getUTCMonth());
  };

  const handleStepWeek = (deltaWeeks: number) => {
    const nextStart = addDaysISO(weekStartISO, deltaWeeks * 7);
    if (!hasProAccess && deltaWeeks < 0) {
      const nextEnd = addDaysISO(nextStart, 6);
      if (nextEnd < addDaysISO(todayIST, -30)) {
        openBillingPaywall(
          "Unlock Full History & Analytics",
          "Free accounts include the latest 30 days. Upgrade to ArthaDesk Pro Pass to explore older weekly boards.",
        );
        return;
      }
    }
    setWeekStartISO(nextStart);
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
    setFeeProfiles(loadLocalFeeProfiles(user?.id));
    if (user?.id && supabase) {
      void fetchSupabaseFeeProfiles(supabase, user.id).then((loaded) =>
        setFeeProfiles(loaded),
      );
    }
  }, [user?.id]);

  const handleSaveFeeProfile = async (profile: BrokerFeeProfile) => {
    setFeeProfiles((prev) => ({ ...prev, [profile.broker_name]: profile }));
    await saveSupabaseFeeProfile(supabase, user?.id, profile);
  };

  const handleSaveRiskRules = (next: RiskRulesConfig) => {
    setRiskRules(next);
    try {
      const key = `arthadesk_risk_rules_${user?.id || "guest"}`;
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Ignore storage issues
    }
  };

  const handleOpenSyncBroker = (
    broker: BrokerName = "Groww",
    tab: "REPORT" | "SCREENSHOT" | "SNAPSHOT" = "REPORT",
  ) => {
    if (!hasProAccess) {
      openBillingPaywall(
        tab === "SCREENSHOT"
          ? "Unlock OCR Screenshot Sync"
          : "Unlock Broker Sync & Auto-Import",
        "Automated statement import (.xlsx/.csv), Screenshot OCR, and 10-Second Snapshot Sync across Groww, Upstox, Angel One, and Zerodha require ArthaDesk Pro Pass.",
      );
      return;
    }
    setSyncInitialBroker(broker);
    setSyncInitialTab(tab);
    setSyncModalOpen(true);
  };

  const effectiveMode: WorkspaceMode = user ? workspaceMode : "DEMO";
  const hasProAccess = isDemoMode || effectiveMode === "DEMO" || isProActive;
  const freeWindowCutoffISO = addDaysISO(todayIST, -30);
  const prevMonthLocked =
    !hasProAccess &&
    new Date(Date.UTC(calYear, calMonth, 0)).toISOString().slice(0, 10) <
      freeWindowCutoffISO;
  const prevWeekLocked =
    !hasProAccess && addDaysISO(weekStartISO, -1) < freeWindowCutoffISO;

  const openBillingPaywall = (
    triggerFeature?: string,
    triggerDescription?: string,
  ) => {
    setProModalFeature(triggerFeature);
    setProModalDescription(triggerDescription);
    setProModalOpen(true);
  };

  const handleUpgradeSuccess = (
    nextProUntil: string,
    unlockedFeature?: string,
  ) => {
    setProModalOpen(false);
    const untilLabel = formatDateIN(nextProUntil.slice(0, 10));
    setCheckoutNotice({
      type: "ok",
      text: `ArthaDesk Pro Pass activated until ${untilLabel}.`,
    });
    setUpgradeSuccessToast(
      `ArthaDesk Pro Pass activated until ${untilLabel}. All Pro tools are now unlocked.`,
    );
    window.setTimeout(() => setUpgradeSuccessToast(null), 7000);
    void refreshEntitlement();
    if (unlockedFeature === "Unlock CA Tax Report") {
      setTaxReportModalOpen(true);
    } else if (unlockedFeature === "Unlock Broker Fee Profiles") {
      setFeeProfileModalOpen(true);
    }
  };

  useEffect(() => {
    if (hasProAccess) return;
    const primaryName = primaryBroker?.broker_name ?? "Groww";
    if (activeFilter !== "ALL" && activeFilter !== primaryName) {
      setActiveFilter("ALL");
    }
    if (activeView === "BROKER" && selectedBroker !== primaryName) {
      setSelectedBroker(primaryName);
      setActiveView("OVERVIEW");
    }
  }, [hasProAccess, primaryBroker?.broker_name, activeFilter, activeView, selectedBroker]);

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

  const splashVisible = !coldSplashDone || authLoading || oauthProcessing;
  const splashMessage = oauthProcessing
    ? "Signing you in..."
    : authLoading
    ? "Syncing your desk..."
    : "Loading ArthaDesk...";

  if (authLoading) {
    return <AppSplashLoader visible message={splashMessage} />;
  }

  // Password recovery link flow (Set New Password)
  if (passwordRecoveryMode) {
    return (
      <>
        <AppSplashLoader visible={splashVisible} message={splashMessage} />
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
      </>
    );
  }

  // Public KYC / Pricing / Policy Pages (accessible logged out, in Demo, or signed in)
  if (publicRoute) {
    return (
      <>
        <AppSplashLoader visible={splashVisible} message={splashMessage} />
        <PublicCompliancePages
          route={publicRoute}
          plans={billingPlans}
          isAuthenticated={Boolean(user)}
          isProActive={isProActive}
          proUntil={proUntil}
          checkoutBusyCode={null}
          checkoutNotice={checkoutNotice}
          onNavigateRoute={(next) => navigatePublicRoute(next)}
          onBackToApp={() => navigatePublicRoute(null)}
          onBuyPlan={() => openBillingPaywall("Upgrade to ArthaDesk Pro")}
        />
        <ProUpgradeModal
          open={proModalOpen}
          onClose={() => setProModalOpen(false)}
          triggerFeature={proModalFeature}
          triggerDescription={proModalDescription}
          user={user}
          supabase={supabase}
          plans={billingPlans}
          isProActive={isProActive}
          proUntil={proUntil}
          onSuccess={handleUpgradeSuccess}
          onPending={(msg) => {
            setCheckoutNotice({ type: "pending", text: msg });
            schedulePendingRefresh();
          }}
          onRequireSignIn={(msg) => {
            setPublicRoute(null);
            if (msg) setAuthNoticeMessage(msg);
            setEntryStage("AUTH");
          }}
        />
      </>
    );
  }

  // Landing screen when user hasn't entered Dashboard/Auth (unless returning via logo)
  if (!user && entryStage === "LANDING") {
    return (
      <>
        <AppSplashLoader visible={splashVisible} message={splashMessage} />
        {verifyProofId && (
          <PublicProofVerificationCard
            proofId={verifyProofId}
            onDismiss={handleDismissVerify}
          />
        )}
        <LandingPage
          onLaunchDashboard={handleLaunchDashboard}
          onEnterGuestDemo={handleEnterDemo}
          onOpenPublicRoute={(route) => navigatePublicRoute(route)}
        />
      </>
    );
  }

  // Full-page Login / Sign-up screen
  if (!user && entryStage === "AUTH") {
    return (
      <>
        <AppSplashLoader visible={splashVisible} message={splashMessage} />
        {verifyProofId && (
          <PublicProofVerificationCard
            proofId={verifyProofId}
            onDismiss={handleDismissVerify}
          />
        )}
        <AuthScreen
          onEnterDemo={handleEnterDemo}
          onBackToLanding={() => {
            setAuthNoticeMessage(null);
            setEntryStage("LANDING");
          }}
          hasActiveDemoSession={enteredDemo}
          noticeMessage={authNoticeMessage}
        />
      </>
    );
  }

  // Also allow authenticated users to visit LandingPage if they explicitly clicked brand logo
  if (user && entryStage === "LANDING") {
    return (
      <>
        <AppSplashLoader visible={splashVisible} message={splashMessage} />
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
          onOpenPublicRoute={(route) => navigatePublicRoute(route)}
        />
      </>
    );
  }

  const handleSelectBrokerWorkspace = (broker: BrokerName) => {
    const primaryName = primaryBroker?.broker_name ?? "Groww";
    if (!hasProAccess && broker !== primaryName) {
      openBillingPaywall("Unlock Multi-Broker Desk");
      return;
    }
    setSelectedBroker(broker);
    setActiveFilter(broker);
    handleLayoutModeChange("tabs");
    setActiveView("BROKER");
  };

  const handleGlobalFilterChange = (filter: BrokerFilter) => {
    const primaryName = primaryBroker?.broker_name ?? "Groww";
    if (!hasProAccess && filter !== "ALL" && filter !== primaryName) {
      openBillingPaywall("Unlock Multi-Broker Desk");
      return;
    }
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
      <AppSplashLoader visible={splashVisible} message={splashMessage} />
      {verifyProofId && (
        <PublicProofVerificationCard
          proofId={verifyProofId}
          onDismiss={handleDismissVerify}
        />
      )}
      <div className="min-h-screen overflow-x-clip bg-[#F7F9FB] text-[#111827] transition-colors duration-200 dark:bg-[#0D1117] dark:text-slate-100">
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
        onOpenTaxReport={() => setTaxReportModalOpen(true)}
        onOpenFeeProfiles={() => setFeeProfileModalOpen(true)}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onOpenProfileDashboard={(tab) => {
          setProfileModalTab(tab);
          setProfileModalOpen(true);
        }}
        isProActive={hasProAccess}
        onOpenBilling={openBillingPaywall}
        profileSummary={{
          netPnl: accountOverallKpi.netTradingPnl,
          tradeCount: accountOverallKpi.tradeCount,
          balance: accountOverallKpi.currentTotalBalance,
        }}
        tickerStats={{
          netTradingPnl: kpi.netTradingPnl,
          winRatePct: kpi.winRatePct,
        }}
        isKillSwitchActive={killSwitchStatus.active}
      />

      <main className="mx-auto w-full max-w-7xl space-y-6 px-3.5 py-4 pb-24 sm:px-6 sm:py-6 md:pb-16 lg:px-8">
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
        {(!isOnline || offlineQueueCount > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300/80 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200">
            <div className="flex items-center gap-2">
              <WifiOff className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                {!isOnline
                  ? `Offline mode — manual trade logs are queued locally (${offlineQueueCount} pending) and will sync automatically when back online.`
                  : `${offlineQueueCount} offline queued trade(s) ready to sync to Supabase.`}
              </span>
            </div>
            {isOnline && offlineQueueCount > 0 && (
              <button
                type="button"
                onClick={() => void syncOfflineQueueNow()}
                className="inline-flex items-center gap-1 rounded-full bg-amber-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-amber-500"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Sync Queue Now</span>
              </button>
            )}
          </div>
        )}
        {upgradeSuccessToast && (
          <div className="flex items-center justify-between gap-2.5 rounded-xl border border-[#00B386]/40 bg-[#00B386]/10 px-4 py-2.5 text-xs font-medium text-[#008f6b] dark:text-[#6EE7C8]">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#00B386]" />
              <span>{upgradeSuccessToast}</span>
            </div>
            <button
              type="button"
              onClick={() => setUpgradeSuccessToast(null)}
              className="rounded p-1 opacity-75 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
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

        {dataLoading ? (
          <DashboardSkeleton />
        ) : (
        <>
        {/* Demo Preview Banner */}
        {(workspaceMode === "DEMO" || !user) && (
          <div className="flex flex-col justify-between gap-2 rounded-2xl border border-amber-200/90 bg-amber-50/70 px-4 py-2.5 text-xs dark:border-amber-500/25 dark:bg-amber-500/[0.06] sm:flex-row sm:items-center">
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
          !(layoutMode === "tabs" && activeView === "BROKER") &&
          visibleEntries.filter((e) => e.entry_type === "TRADE").length === 0 && (
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#00B386]/30 bg-white p-5 transition-colors dark:border-[#00B386]/30 dark:bg-[#151B23] lg:flex-row lg:items-center">
              <div>
                <h2 className="font-display text-base font-semibold text-[#111827] dark:text-white">
                  Welcome to Your Real Trading Desk
                </h2>
                <p className="mt-1 text-xs text-[#6B7280] dark:text-[#8B949E]">
                  Your broker accounts ({selectedBrokerSubset.join(", ")}) are ready at ₹0.00. Sync a broker report, log a trade, or record starting capital to begin.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleOpenSyncBroker(selectedBrokerSubset[0] ?? "Groww")
                  }
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#00B386] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#009e77] active:scale-[0.98]"
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>Sync Brokers</span>
                  {!hasProAccess && <ProLockBadge compact />}
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenQuickTrade()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-[#F7F9FB] px-4 py-2 text-xs font-semibold text-[#111827] transition hover:border-slate-300 dark:border-white/[0.1] dark:bg-[#0D1117] dark:text-slate-100"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Log Trade</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenCapitalModal()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-semibold text-[#111827] transition hover:bg-[#F7F9FB] dark:border-white/[0.1] dark:bg-[#151B23] dark:text-slate-100"
                >
                  <ArrowDownUp className="h-3.5 w-3.5 text-indigo-500" />
                  <span>Add Capital</span>
                </button>
              </div>
            </div>
          )}

        {/* SINGLE BOARD MODE (DEFAULT) — Groww-inspired 2-Column Top Grid */}
        {layoutMode === "single" && (
          <>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.75fr)_minmax(300px,1fr)] lg:gap-8">
              {/* Left Column (~65%): Overview KPIs + Broker Performance + Charts */}
              <div className="min-w-0 space-y-6">
                <section id="section-overview" className="scroll-mt-36 space-y-4">
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-start">
                      <h2 className="font-display text-sm font-semibold tracking-tight text-[#111827] dark:text-white">
                        Overview ·{" "}
                        <span className="font-normal text-[#6B7280] dark:text-[#8B949E]">
                          {activeFilter === "ALL"
                            ? selectedBrokerSubset.length === BROKER_ORDER.length
                              ? "All Brokers"
                              : `Selected (${selectedBrokerSubset.join(", ")})`
                            : activeFilter}
                        </span>
                      </h2>
                      <button
                        type="button"
                        onClick={() =>
                          handleWorkspaceModeChange(
                            effectiveMode === "REAL" ? "DEMO" : "REAL",
                          )
                        }
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition md:hidden ${
                          effectiveMode === "REAL"
                            ? "border-[#00B386]/35 bg-[#00B386]/10 text-[#00B386]"
                            : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            effectiveMode === "REAL" ? "bg-[#00B386]" : "bg-amber-500"
                          }`}
                        />
                        <span>{effectiveMode === "REAL" ? "Real Desk" : "Demo"}</span>
                      </button>
                    </div>

                    {/* Timeframe Switcher (Overall | Monthly | Weekly) */}
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex items-center rounded-full border border-[#E5E7EB] bg-white p-0.5 dark:border-white/[0.08] dark:bg-[#151B23]">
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
                            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                              timeframe === opt.id
                                ? "bg-[#00B386]/10 font-semibold text-[#00B386]"
                                : "text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-slate-100"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      {timeframe === "monthly" && (
                        <div className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-2.5 py-1 text-xs dark:border-white/[0.08] dark:bg-[#151B23]">
                          <button
                            type="button"
                            onClick={() => handleStepMonth(-1)}
                            className={`rounded p-0.5 transition ${
                              prevMonthLocked
                                ? "text-amber-600 hover:text-amber-700 dark:text-amber-400"
                                : "text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-white"
                            }`}
                            aria-label="Previous Month"
                            title={
                              prevMonthLocked
                                ? "Older months require ArthaDesk Pro Pass"
                                : "Previous Month"
                            }
                          >
                            {prevMonthLocked ? (
                              <Lock className="h-3 w-3" />
                            ) : (
                              <ChevronLeft className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <span className="font-num tabular-nums min-w-[104px] text-center font-semibold text-[#111827] dark:text-slate-200">
                            {monthRangeInfo.label}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleStepMonth(1)}
                            className="rounded p-0.5 text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-white"
                            aria-label="Next Month"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={handleResetToCurrentMonth}
                            className="ml-0.5 rounded-full bg-[#F7F9FB] px-2 py-0.5 text-[10px] font-medium text-[#6B7280] hover:text-[#111827] dark:bg-[#0D1117] dark:text-[#8B949E] dark:hover:text-white"
                          >
                            Now
                          </button>
                        </div>
                      )}

                      {timeframe === "weekly" && (
                        <div className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-2.5 py-1 text-xs dark:border-white/[0.08] dark:bg-[#151B23]">
                          <button
                            type="button"
                            onClick={() => handleStepWeek(-1)}
                            className={`rounded p-0.5 transition ${
                              prevWeekLocked
                                ? "text-amber-600 hover:text-amber-700 dark:text-amber-400"
                                : "text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-white"
                            }`}
                            aria-label="Previous Week"
                            title={
                              prevWeekLocked
                                ? "Older weeks require ArthaDesk Pro Pass"
                                : "Previous Week"
                            }
                          >
                            {prevWeekLocked ? (
                              <Lock className="h-3 w-3" />
                            ) : (
                              <ChevronLeft className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <span className="font-num tabular-nums min-w-[132px] text-center font-semibold text-[#111827] dark:text-slate-200">
                            {formatWeekRangeLabel(weekStartISO)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleStepWeek(1)}
                            className="rounded p-0.5 text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-white"
                            aria-label="Next Week"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setWeekStartISO(getMondayOfDateISO(getTodayIST()))
                            }
                            className="ml-0.5 rounded-full bg-[#F7F9FB] px-2 py-0.5 text-[10px] font-medium text-[#6B7280] hover:text-[#111827] dark:bg-[#0D1117] dark:text-[#8B949E] dark:hover:text-white"
                          >
                            Now
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <KpiSummaryStrip
                    columns={2}
                    kpi={kpi}
                    brokerStats={brokerStats}
                    activeFilter={activeFilter}
                    timeframe={timeframe}
                    periodBadgeLabel={periodBadgeLabel}
                    periodCapitalFlow={periodCapitalFlow}
                    onFocusBrokers={() =>
                      document
                        .getElementById("section-brokers")
                        ?.scrollIntoView({ behavior: "smooth", block: "start" })
                    }
                    onOpenRecords={() => {
                      setProfileModalTab("RECORDS");
                      setProfileModalOpen(true);
                    }}
                    onFocusAnalytics={() =>
                      document
                        .getElementById("section-analytics")
                        ?.scrollIntoView({ behavior: "smooth", block: "start" })
                    }
                  />
                </section>

                <div id="section-brokers" className="scroll-mt-36 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-semibold tracking-tight text-[#111827] dark:text-white">
                      Broker Performance
                    </h2>
                    <span className="text-[11px] font-medium text-[#6B7280] dark:text-[#8B949E]">
                      Tap a card to filter
                    </span>
                  </div>

                  <BrokerMatrix
                    compactGrid
                    stats={brokerStats}
                    activeFilter={activeFilter}
                    onToggleBrokerFilter={(b) =>
                      handleGlobalFilterChange(activeFilter === b ? "ALL" : b)
                    }
                    onOpenBrokerFocus={handleSelectBrokerWorkspace}
                    onUpdateMargin={updateBrokerMargin}
                    onSyncBroker={handleOpenSyncBroker}
                    periodBadgeLabel={periodBadgeLabel}
                    isProActive={hasProAccess}
                    onRequirePro={openBillingPaywall}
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

                <div id="section-charts" className="scroll-mt-36">
                  <SectionErrorBoundary title="Charts & Equity Curve">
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
                  </SectionErrorBoundary>
                </div>
              </div>

              {/* Right Column (~35%): Your Desk Status + Tools & Features */}
              <aside className="min-w-0 lg:sticky lg:top-40 lg:self-start">
                <DeskSidebarCards
                  kpi={kpi}
                  activeFilter={activeFilter}
                  periodBadgeLabel={periodBadgeLabel}
                  todayNetPnl={todayKillStats.todayNetPnl}
                  todayTradeCount={todayKillStats.todayTradeCount}
                  riskRules={riskRules}
                  isKillSwitchActive={killSwitchStatus.active}
                  onOpenQuickTrade={() => handleOpenQuickTrade()}
                  onOpenSyncReport={() =>
                    handleOpenSyncBroker(
                      activeFilter !== "ALL"
                        ? activeFilter
                        : selectedBrokerSubset[0] ?? "Groww",
                      "REPORT",
                    )
                  }
                  onOpenSyncOcr={() =>
                    handleOpenSyncBroker(
                      activeFilter !== "ALL"
                        ? activeFilter
                        : selectedBrokerSubset[0] ?? "Groww",
                      "SCREENSHOT",
                    )
                  }
                  onOpenCapital={() => handleOpenCapitalModal()}
                  onOpenLotCalc={() => setLotCalcModalOpen(true)}
                  onOpenTaxReport={() => setTaxReportModalOpen(true)}
                  onOpenShareCard={() => handleOpenShareCard("MONTH")}
                  onOpenRiskRules={() => setRiskRulesModalOpen(true)}
                  onOpenFeeProfiles={() => setFeeProfileModalOpen(true)}
                  onJumpToMlProof={() => {
                    document
                      .getElementById("section-ml-proof")
                      ?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                  isProActive={hasProAccess}
                  onRequirePro={openBillingPaywall}
                />
              </aside>
            </div>

            {/* Full Monthly Trading Calendar */}
            <div id="section-calendar" className="scroll-mt-36">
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

            {/* Deep Performance & Discipline Breakdown */}
            <div id="section-analytics" className="scroll-mt-36">
              <SectionErrorBoundary title="Performance Analytics">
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
                  isProActive={hasProAccess}
                  onRequirePro={openBillingPaywall}
                />
              </SectionErrorBoundary>
            </div>

            {/* AI/ML & Blockchain Integrity Row */}
            <div id="section-ml-proof" className="scroll-mt-36">
              <SectionErrorBoundary title="Behavioral ML & Polygon Proof">
                <ProofVerifyBadge
                  entries={scopedProofEntries}
                  riskRules={riskRules}
                  todayIST={todayIST}
                  periodLabel={`${periodBadgeLabel} · ${activeFilter === "ALL" ? "All Brokers" : activeFilter}`}
                  isRealDeskActive={isRealDeskActive}
                  supabase={supabase}
                  userId={user?.id}
                  isProActive={hasProAccess}
                  onRequirePro={openBillingPaywall}
                />
              </SectionErrorBoundary>
            </div>

            {/* Full Interactive Running Balance Ledger */}
            <div id="section-ledger" className="scroll-mt-36">
              <LedgerTable
                enrichedEntries={enrichedEntries}
                activeFilter={activeFilter}
                availableBrokers={selectedBrokerSubset}
                onEditEntry={handleEditEntry}
                onDeleteEntry={deleteEntry}
                onOpenTaxReport={() => setTaxReportModalOpen(true)}
                isProActive={hasProAccess}
                onRequirePro={openBillingPaywall}
              />
            </div>
          </>
        )}

        {/* MULTI-TAB MODE */}
        {layoutMode === "tabs" && activeView === "OVERVIEW" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.75fr)_minmax(300px,1fr)] lg:gap-8">
            <div className="min-w-0 space-y-6">
              <div className="space-y-4">
                <div className="flex flex-col justify-between gap-2.5 sm:flex-row sm:items-center">
                  <h2 className="font-display text-sm font-semibold tracking-tight text-[#111827] dark:text-white">
                    Desk Overview ·{" "}
                    <span className="font-normal text-[#6B7280] dark:text-[#8B949E]">
                      {activeFilter === "ALL"
                        ? selectedBrokerSubset.length === BROKER_ORDER.length
                          ? "All Brokers"
                          : `Selected (${selectedBrokerSubset.join(", ")})`
                        : activeFilter}
                    </span>
                  </h2>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center rounded-full border border-[#E5E7EB] bg-white p-0.5 dark:border-white/[0.08] dark:bg-[#151B23]">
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
                          className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                            timeframe === opt.id
                              ? "bg-[#00B386]/10 font-semibold text-[#00B386]"
                              : "text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-slate-100"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {timeframe === "monthly" && (
                      <div className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-2.5 py-1 text-xs dark:border-white/[0.08] dark:bg-[#151B23]">
                        <button
                          type="button"
                          onClick={() => handleStepMonth(-1)}
                          className={`rounded p-0.5 transition ${
                            prevMonthLocked
                              ? "text-amber-600 hover:text-amber-700 dark:text-amber-400"
                              : "text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-white"
                          }`}
                          aria-label="Previous Month"
                          title={
                            prevMonthLocked
                              ? "Older months require ArthaDesk Pro Pass"
                              : "Previous Month"
                          }
                        >
                          {prevMonthLocked ? (
                            <Lock className="h-3 w-3" />
                          ) : (
                            <ChevronLeft className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <span className="font-num tabular-nums min-w-[104px] text-center font-semibold text-[#111827] dark:text-slate-200">
                          {monthRangeInfo.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleStepMonth(1)}
                          className="rounded p-0.5 text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-white"
                          aria-label="Next Month"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={handleResetToCurrentMonth}
                          className="ml-0.5 rounded-full bg-[#F7F9FB] px-2 py-0.5 text-[10px] font-medium text-[#6B7280] hover:text-[#111827] dark:bg-[#0D1117] dark:text-[#8B949E] dark:hover:text-white"
                        >
                          Now
                        </button>
                      </div>
                    )}

                    {timeframe === "weekly" && (
                      <div className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-2.5 py-1 text-xs dark:border-white/[0.08] dark:bg-[#151B23]">
                        <button
                          type="button"
                          onClick={() => handleStepWeek(-1)}
                          className={`rounded p-0.5 transition ${
                            prevWeekLocked
                              ? "text-amber-600 hover:text-amber-700 dark:text-amber-400"
                              : "text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-white"
                          }`}
                          aria-label="Previous Week"
                          title={
                            prevWeekLocked
                              ? "Older weeks require ArthaDesk Pro Pass"
                              : "Previous Week"
                          }
                        >
                          {prevWeekLocked ? (
                            <Lock className="h-3 w-3" />
                          ) : (
                            <ChevronLeft className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <span className="font-num tabular-nums min-w-[132px] text-center font-semibold text-[#111827] dark:text-slate-200">
                          {formatWeekRangeLabel(weekStartISO)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleStepWeek(1)}
                          className="rounded p-0.5 text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-white"
                          aria-label="Next Week"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setWeekStartISO(getMondayOfDateISO(getTodayIST()))
                          }
                          className="ml-0.5 rounded-full bg-[#F7F9FB] px-2 py-0.5 text-[10px] font-medium text-[#6B7280] hover:text-[#111827] dark:bg-[#0D1117] dark:text-[#8B949E] dark:hover:text-white"
                        >
                          Now
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <KpiSummaryStrip
                  columns={2}
                  kpi={kpi}
                  brokerStats={brokerStats}
                  activeFilter={activeFilter}
                  timeframe={timeframe}
                  periodBadgeLabel={periodBadgeLabel}
                  periodCapitalFlow={periodCapitalFlow}
                  onFocusBrokers={() => handleViewChange("OVERVIEW")}
                  onOpenRecords={() => {
                    setProfileModalTab("RECORDS");
                    setProfileModalOpen(true);
                  }}
                  onFocusAnalytics={() => handleViewChange("ANALYTICS")}
                />
              </div>

              <BrokerMatrix
                compactGrid
                stats={brokerStats}
                activeFilter={activeFilter}
                onToggleBrokerFilter={(b) =>
                  handleGlobalFilterChange(activeFilter === b ? "ALL" : b)
                }
                onOpenBrokerFocus={handleSelectBrokerWorkspace}
                onUpdateMargin={updateBrokerMargin}
                onSyncBroker={handleOpenSyncBroker}
                periodBadgeLabel={periodBadgeLabel}
                isProActive={hasProAccess}
                onRequirePro={openBillingPaywall}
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

              <SectionErrorBoundary title="Charts & Equity Curve">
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
              </SectionErrorBoundary>
            </div>

            <aside className="min-w-0 lg:sticky lg:top-40 lg:self-start">
              <DeskSidebarCards
                kpi={kpi}
                activeFilter={activeFilter}
                periodBadgeLabel={periodBadgeLabel}
                todayNetPnl={todayKillStats.todayNetPnl}
                todayTradeCount={todayKillStats.todayTradeCount}
                riskRules={riskRules}
                isKillSwitchActive={killSwitchStatus.active}
                onOpenQuickTrade={() => handleOpenQuickTrade()}
                onOpenSyncReport={() =>
                  handleOpenSyncBroker(
                    activeFilter !== "ALL"
                      ? activeFilter
                      : selectedBrokerSubset[0] ?? "Groww",
                    "REPORT",
                  )
                }
                onOpenSyncOcr={() =>
                  handleOpenSyncBroker(
                    activeFilter !== "ALL"
                      ? activeFilter
                      : selectedBrokerSubset[0] ?? "Groww",
                    "SCREENSHOT",
                  )
                }
                onOpenCapital={() => handleOpenCapitalModal()}
                onOpenLotCalc={() => setLotCalcModalOpen(true)}
                onOpenTaxReport={() => setTaxReportModalOpen(true)}
                onOpenShareCard={() => handleOpenShareCard("MONTH")}
                onOpenRiskRules={() => setRiskRulesModalOpen(true)}
                onOpenFeeProfiles={() => setFeeProfileModalOpen(true)}
                onJumpToMlProof={() => handleViewChange("ANALYTICS")}
                isProActive={hasProAccess}
                onRequirePro={openBillingPaywall}
              />
            </aside>
          </div>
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
            isProActive={hasProAccess}
            onRequirePro={openBillingPaywall}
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
            <SectionErrorBoundary title="Performance Analytics">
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
                isProActive={hasProAccess}
                onRequirePro={openBillingPaywall}
              />
            </SectionErrorBoundary>
            <SectionErrorBoundary title="Behavioral ML & Polygon Proof">
              <ProofVerifyBadge
                entries={scopedProofEntries}
                riskRules={riskRules}
                todayIST={todayIST}
                periodLabel={`${periodBadgeLabel} · ${activeFilter === "ALL" ? "All Brokers" : activeFilter}`}
                isRealDeskActive={isRealDeskActive}
                supabase={supabase}
                userId={user?.id}
                isProActive={hasProAccess}
                onRequirePro={openBillingPaywall}
              />
            </SectionErrorBoundary>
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
            isProActive={hasProAccess}
            onRequirePro={openBillingPaywall}
          />
        )}
        </>
        )}
      </main>

      <footer className="border-t border-[#E5E7EB] bg-white/70 py-5 pb-24 text-xs text-[#6B7280] dark:border-white/[0.08] dark:bg-[#151B23]/40 dark:text-[#8B949E] md:pb-6">
        <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-3 px-3.5 sm:flex-row sm:px-6 lg:px-8">
          <span>
            ArthaDesk · Non-advisory trade journaling &amp; behavioral analytics
          </span>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => navigatePublicRoute("pricing")}
              className="transition hover:text-[#00B386]"
            >
              Pricing
            </button>
            <button
              type="button"
              onClick={() => navigatePublicRoute("refund-policy")}
              className="transition hover:text-[#00B386]"
            >
              Refund Policy
            </button>
            <button
              type="button"
              onClick={() => navigatePublicRoute("privacy")}
              className="transition hover:text-[#00B386]"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => navigatePublicRoute("terms")}
              className="transition hover:text-[#00B386]"
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => navigatePublicRoute("contact")}
              className="transition hover:text-[#00B386]"
            >
              Contact
            </button>
          </div>
        </div>
      </footer>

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
        feeProfiles={feeProfiles}
        isProActive={hasProAccess}
        onRequirePro={openBillingPaywall}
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

      <SectionErrorBoundary
        title="Import & Backup"
        onRetry={() => setImportModalOpen(false)}
      >
        <ImportBackupModal
          isOpen={importModalOpen}
          onClose={() => setImportModalOpen(false)}
          brokers={visibleBrokers}
          entries={visibleEntries}
          enrichedEntries={enrichedEntries}
          isDemoMode={isDemoMode}
          isProActive={hasProAccess}
          onRequirePro={openBillingPaywall}
          onBulkImport={bulkImportEntries}
          onRestoreBackup={restoreBackupJSON}
          onResetDemo={resetDemoData}
          onResetAllDeskData={resetAllDeskData}
          onOpenTaxReport={() => setTaxReportModalOpen(true)}
          feeProfiles={feeProfiles}
          riskRules={riskRules}
        />
      </SectionErrorBoundary>

      <SectionErrorBoundary
        title="Multi-Broker Sync & OCR"
        onRetry={() => setSyncModalOpen(false)}
      >
        <SyncBrokersModal
          isOpen={syncModalOpen}
          onClose={() => setSyncModalOpen(false)}
          brokers={visibleBrokers}
          brokerStats={brokerStats}
          initialBroker={syncInitialBroker}
          initialTab={syncInitialTab}
          entries={visibleEntries}
          workspaceMode={effectiveMode}
          vaultStrategies={botVault.activeStrategyNames}
          feeProfiles={feeProfiles}
          onBulkImport={bulkImportEntries}
          onSaveSnapshot={saveBrokerSnapshot}
          onSaveScreenshotTrade={addEntry}
          onSyncBrokerBalance={syncBrokerBalance}
          isProActive={hasProAccess}
          onRequirePro={openBillingPaywall}
        />
      </SectionErrorBoundary>

      <FeeProfileModal
        isOpen={feeProfileModalOpen}
        onClose={() => setFeeProfileModalOpen(false)}
        profiles={feeProfiles}
        onSaveProfile={handleSaveFeeProfile}
        initialBroker={activeFilter !== "ALL" ? activeFilter : "Groww"}
        isProActive={hasProAccess}
        onRequirePro={openBillingPaywall}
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
        isProActive={hasProAccess}
        onRequirePro={openBillingPaywall}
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
        billingPlans={billingPlans}
        paymentOrders={paymentOrders}
        isProActive={isProActive}
        proUntil={proUntil}
        daysRemaining={daysRemaining}
        checkoutNotice={checkoutNotice}
        onOpenUpgradeModal={openBillingPaywall}
        onRefreshBilling={() => void refreshEntitlement()}
        onOpenPublicRoute={(route) => navigatePublicRoute(route)}
        onSignOut={async () => {
          await signOut();
          setEntryStage("LANDING");
        }}
      />

      <ProUpgradeModal
        open={proModalOpen}
        onClose={() => setProModalOpen(false)}
        triggerFeature={proModalFeature}
        triggerDescription={proModalDescription}
        user={user}
        supabase={supabase}
        plans={billingPlans}
        isProActive={isProActive}
        proUntil={proUntil}
        onSuccess={handleUpgradeSuccess}
        onPending={(msg) => {
          setCheckoutNotice({ type: "pending", text: msg });
          schedulePendingRefresh();
        }}
        onRequireSignIn={(msg) => {
          if (msg) setAuthNoticeMessage(msg);
          setEntryStage("AUTH");
        }}
      />

      <CommandPaletteModal
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        entries={enrichedEntries}
        brokerStats={brokerStats}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        onOpenQuickTrade={() => handleOpenQuickTrade()}
        onOpenSync={() =>
          handleOpenSyncBroker(
            activeFilter !== "ALL"
              ? activeFilter
              : selectedBrokerSubset[0] ?? "Groww",
          )
        }
        onOpenCapital={() => handleOpenCapitalModal()}
        onOpenLotCalc={() => setLotCalcModalOpen(true)}
        onOpenRiskRules={() => setRiskRulesModalOpen(true)}
        onOpenTaxReport={() => setTaxReportModalOpen(true)}
        onFilterBroker={handleGlobalFilterChange}
        onOpenBrokerFocus={handleSelectBrokerWorkspace}
        onNavigateSection={(target, anchorId) => {
          if (layoutMode === "single") {
            document
              .getElementById(anchorId)
              ?.scrollIntoView({ behavior: "smooth", block: "start" });
          } else {
            handleViewChange(target);
          }
        }}
        onEditEntry={handleEditEntry}
      />

      <SectionErrorBoundary title="ArthaChat Coach">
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
          onRequireSignIn={() => setEntryStage("AUTH")}
          isProActive={hasProAccess}
          onRequirePro={openBillingPaywall}
        />
      </SectionErrorBoundary>
      </div>
    </>
  );
}

export default App;
