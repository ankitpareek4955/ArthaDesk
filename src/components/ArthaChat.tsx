import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  Check,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  FileUp,
  Layers,
  ListChecks,
  MessageSquare,
  Plus,
  RotateCcw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  MARKET_REGIMES,
  STRATEGY_CATEGORIES,
  parseBulkStrategiesText,
} from "../data/arthaChatPlaybook";
import type { WorkspaceMode } from "../hooks/useTradeLedger";
import { supabase } from "../lib/supabaseClient";
import type {
  ArthaChatLanguage,
  ArthaChatMessage,
  ArthaChatProvider,
  ArthaChatSettings,
  BotStrategy,
  BrokerAccount,
  EnrichedLedgerEntry,
  MarketRegime,
  NewBotStrategyInput,
} from "../types/trading";
import {
  clearCachedGeminiModel,
  clearCachedGroqModel,
  compileLiveDeskContext,
  fetchServerChatStatus,
  getCachedGeminiModel,
  getCachedGroqModel,
  getEffectiveApiKey,
  matchStrategyLedgerStats,
  runArthaChatTurn,
  type ServerChatStatus,
} from "../utils/arthaChatEngine";
import { formatINR } from "../utils/formatters";
import { ProGateBanner, ProLockBadge } from "./ProLockBadge";

const API_KEY_STORAGE_KEY = "arthachat_api_key";
const SETTINGS_STORAGE_KEY = "arthachat_settings_v1";
const FREE_DAILY_QUANT_LIMIT = 3;

function getFreeUsageStorageKey(todayIST: string): string {
  return `arthachat_free_daily_${todayIST}`;
}

function readFreeChatUsage(todayIST: string): number {
  try {
    const raw = localStorage.getItem(getFreeUsageStorageKey(todayIST));
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

type ArthaChatTab = "CHAT" | "VAULT" | "BULK" | "RULES";

const QUICK_PROMPTS = [
  "Audit my trades vs my rules",
  "Which strategy is most profitable?",
  "Sideways market ke liye best setup?",
  "Groww vs Upstox P&L & taxes",
  "Safe lot size for ₹2,000 risk",
] as const;

const SAMPLE_BULK_TEXT = `---
Name: 9:45 AM VWAP Rejection Short
Category: Option Buying
Regime: Trending
Instruments: NIFTY, SENSEX
Timeframe: 5m
Entry: Spot fails to reclaim VWAP on pullback after morning sell-off; buy ATM PE on 5m bearish engulfing.
SL & Target: SL above VWAP + 10 index pts; Trail 1:2 RR along 9 EMA.
Avoid: Choppy flat VWAP days with multiple cross-backs.
---
## Strategy: Closing 3:00 PM Hero-Zero Hedge
Category: Option Selling
Regime: Expiry Day
Instruments: NIFTY
Timeframe: 3m
Entry: Sell 1-step OTM strangle only after 2:55 PM when 15m range contracts < 35 pts, hedged with ₹3 wings.
SL & Target: Hard MTM stop ₹1,500 combined; Close all legs by 3:22 PM.
Avoid: Sharp trending expiry gamma breakouts.`;

interface ArthaChatProps {
  workspaceMode: WorkspaceMode;
  isDemoMode: boolean;
  enrichedEntries: EnrichedLedgerEntry[];
  brokers: BrokerAccount[];
  todayIST: string;
  strategies: BotStrategy[];
  rules: string[];
  storageBackend: "supabase" | "local";
  onAddStrategy: (input: NewBotStrategyInput) => Promise<BotStrategy>;
  onUpdateStrategy: (
    id: string,
    patch: Partial<NewBotStrategyInput>,
  ) => Promise<void>;
  onToggleStrategyActive: (id: string) => Promise<void>;
  onDeleteStrategy: (id: string) => Promise<void>;
  onSeedStarter16: () => Promise<number>;
  onBulkImportStrategies: (items: NewBotStrategyInput[]) => Promise<number>;
  onAddRule: (ruleText: string) => void;
  onUpdateRule: (index: number, nextText: string) => void;
  onDeleteRule: (index: number) => void;
  onResetDefaultRules: () => void;
  onRequireSignIn?: () => void;
  isProActive?: boolean;
  onRequirePro?: (
    triggerFeature?: string,
    triggerDescription?: string,
  ) => void;
}

function loadInitialSettings(): ArthaChatSettings {
  let apiKey = "";
  try {
    apiKey = localStorage.getItem(API_KEY_STORAGE_KEY) || "";
  } catch {
    // Ignore storage limits
  }

  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ArthaChatSettings>;
      return {
        provider: parsed.provider === "groq" ? "groq" : "gemini",
        apiKey,
        language: parsed.language === "English" ? "English" : "Hinglish",
        maxDailyLoss:
          Number.isFinite(Number(parsed.maxDailyLoss)) &&
          Number(parsed.maxDailyLoss) >= 0
            ? Number(parsed.maxDailyLoss)
            : 2000,
        maxTradesPerDay:
          Number.isFinite(Number(parsed.maxTradesPerDay)) &&
          Number(parsed.maxTradesPerDay) >= 0
            ? Number(parsed.maxTradesPerDay)
            : 4,
      };
    }
  } catch {
    // Ignore storage limits
  }

  return {
    provider: "gemini",
    apiKey,
    language: "Hinglish",
    maxDailyLoss: 2000,
    maxTradesPerDay: 4,
  };
}

function renderFormattedText(text: string) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1 text-xs leading-relaxed">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-1" />;
        const segments = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
        return (
          <p key={i} className="break-words">
            {segments.map((seg, idx) => {
              if (seg.startsWith("**") && seg.endsWith("**")) {
                return (
                  <strong
                    key={idx}
                    className="font-semibold text-slate-950 dark:text-white"
                  >
                    {seg.slice(2, -2)}
                  </strong>
                );
              }
              if (seg.startsWith("`") && seg.endsWith("`")) {
                return (
                  <code
                    key={idx}
                    className="rounded bg-slate-200/80 px-1 py-0.5 font-num text-[11px] text-emerald-800 dark:bg-[#1A2130] dark:text-[#6EE7C8]"
                  >
                    {seg.slice(1, -1)}
                  </code>
                );
              }
              return <span key={idx}>{seg}</span>;
            })}
          </p>
        );
      })}
    </div>
  );
}

const REGIME_BADGE: Record<MarketRegime, string> = {
  Trending:
    "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#00D09C]",
  Sideways:
    "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300",
  Volatile:
    "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-500/35 dark:bg-orange-500/15 dark:text-orange-300",
  "Expiry Day":
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300",
};

export function ArthaChat({
  workspaceMode,
  isDemoMode,
  enrichedEntries,
  brokers,
  todayIST,
  strategies,
  rules,
  storageBackend,
  onAddStrategy,
  onUpdateStrategy,
  onToggleStrategyActive,
  onDeleteStrategy,
  onSeedStarter16,
  onBulkImportStrategies,
  onAddRule,
  onUpdateRule,
  onDeleteRule,
  onResetDefaultRules,
  onRequireSignIn,
  isProActive = true,
  onRequirePro,
}: ArthaChatProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [freeUsedToday, setFreeUsedToday] = useState<number>(() =>
    readFreeChatUsage(todayIST),
  );
  const [cloudNotice, setCloudNotice] = useState<{
    type: "auth" | "rate";
    text: string;
  } | null>(null);

  useEffect(() => {
    setFreeUsedToday(readFreeChatUsage(todayIST));
  }, [todayIST]);

  useEffect(() => {
    const handleAndroidBack = (evt: Event) => {
      if (isOpen) {
        evt.preventDefault();
        setIsOpen(false);
      }
    };
    window.addEventListener("arthadesk:android-back", handleAndroidBack);
    return () => {
      window.removeEventListener("arthadesk:android-back", handleAndroidBack);
    };
  }, [isOpen]);
  const [launcherCompact, setLauncherCompact] = useState(false);
  const [activeTab, setActiveTab] = useState<ArthaChatTab>("CHAT");
  const [showSettings, setShowSettings] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [settings, setSettings] = useState<ArthaChatSettings>(
    loadInitialSettings,
  );
  const [activeGeminiModel, setActiveGeminiModel] = useState<string>(() =>
    getCachedGeminiModel(),
  );
  const [activeGroqModel, setActiveGroqModel] = useState<string>(() =>
    getCachedGroqModel(),
  );
  const [serverKeys, setServerKeys] = useState<ServerChatStatus>({
    hasServerGeminiKey: false,
    hasServerGroqKey: false,
  });

  // Chat state
  const [messages, setMessages] = useState<ArthaChatMessage[]>([
    {
      id: "welcome-1",
      role: "assistant",
      engineUsed: "Quant Engine",
      timestamp: "Ready",
      content:
        "Namaste! Main **ArthaChat** hoon — aapka Indian F&O & Equity trading coach. Main aapke live ledger numbers, active **Strategy Vault**, aur **Discipline Rules** ko padh kar real-time audit, regime setup recommendations, aur position sizing guidance deta hoon. Neeche quick prompts try karein!",
    },
  ]);
  const [chatInput, setChatInput] = useState("");
  const [sending, setSending] = useState(false);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  // Strategy Vault state
  const [searchQuery, setSearchQuery] = useState("");
  const [regimeFilter, setRegimeFilter] = useState<"All" | MarketRegime>("All");
  const [showStrategyForm, setShowStrategyForm] = useState(false);
  const [editingStrategyId, setEditingStrategyId] = useState<string | null>(
    null,
  );
  const [formName, setFormName] = useState("");
  const [formCategory, setFormCategory] = useState<string>(
    STRATEGY_CATEGORIES[0],
  );
  const [formRegime, setFormRegime] = useState<MarketRegime>("Trending");
  const [formInstruments, setFormInstruments] = useState("NIFTY, SENSEX");
  const [formTimeframe, setFormTimeframe] = useState("5m");
  const [formEntry, setFormEntry] = useState("");
  const [formSlTarget, setFormSlTarget] = useState("");
  const [formAvoid, setFormAvoid] = useState("");
  const [vaultBanner, setVaultBanner] = useState("");

  // Bulk Import state
  const [bulkText, setBulkText] = useState("");
  const [bulkFeedback, setBulkFeedback] = useState("");

  // Rules state
  const [newRuleInput, setNewRuleInput] = useState("");
  const [editingRuleIdx, setEditingRuleIdx] = useState<number | null>(null);
  const [editingRuleDraft, setEditingRuleDraft] = useState("");

  const persistSettings = (next: ArthaChatSettings) => {
    if (next.apiKey !== settings.apiKey) {
      clearCachedGeminiModel();
      clearCachedGroqModel();
      setActiveGeminiModel("");
      setActiveGroqModel("");
    }
    setSettings(next);
    try {
      const cleanKey = next.apiKey.trim();
      if (cleanKey) {
        localStorage.setItem(API_KEY_STORAGE_KEY, cleanKey);
      } else {
        localStorage.removeItem(API_KEY_STORAGE_KEY);
      }
      localStorage.setItem(
        SETTINGS_STORAGE_KEY,
        JSON.stringify({
          provider: next.provider,
          language: next.language,
          maxDailyLoss: next.maxDailyLoss,
          maxTradesPerDay: next.maxTradesPerDay,
        }),
      );
    } catch {
      // Ignore storage limits
    }
  };

  const handleClearApiKey = () => {
    try {
      localStorage.removeItem(API_KEY_STORAGE_KEY);
    } catch {
      // Ignore storage limits
    }
    clearCachedGeminiModel();
    clearCachedGroqModel();
    setActiveGeminiModel("");
    setActiveGroqModel("");
    setShowApiKey(false);
    setSettings((prev) => ({ ...prev, apiKey: "" }));
  };

  const hasCloudKey =
    isProActive &&
    (Boolean(getEffectiveApiKey(settings)) ||
      serverKeys.hasServerGeminiKey ||
      serverKeys.hasServerGroqKey);
  const activeDetectedModel =
    settings.provider === "groq" ? activeGroqModel : activeGeminiModel;
  const deskContextLabel = isDemoMode || workspaceMode === "DEMO" ? "Demo Desk" : "Live Desk";
  const isFreeLimitReached = !isProActive && freeUsedToday >= FREE_DAILY_QUANT_LIMIT;

  useEffect(() => {
    let active = true;
    fetchServerChatStatus().then((status) => {
      if (!active) return;
      setServerKeys(status);

      // On fresh browser/device with no saved provider preference, auto-select
      // whichever provider has an active server key configured on Vercel.
      let hasSavedPrefs = false;
      try {
        hasSavedPrefs = Boolean(localStorage.getItem(SETTINGS_STORAGE_KEY));
      } catch {
        hasSavedPrefs = false;
      }
      if (!hasSavedPrefs && status.hasServerGroqKey && !status.hasServerGeminiKey) {
        setSettings((prev) => ({ ...prev, provider: "groq" }));
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const liveDeskContext = useMemo(
    () =>
      compileLiveDeskContext({
        enrichedEntries,
        brokers,
        strategies,
        rules,
        settings,
        todayIST,
      }),
    [enrichedEntries, brokers, strategies, rules, settings, todayIST],
  );

  useEffect(() => {
    if (isOpen && activeTab === "CHAT" && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [isOpen, activeTab, messages, sending]);

  const handleSendChat = async (overrideText?: string) => {
    const raw = (overrideText ?? chatInput).trim();
    if (!raw || sending) return;

    if (!isProActive && freeUsedToday >= FREE_DAILY_QUANT_LIMIT) {
      setCloudNotice({
        type: "rate",
        text: `Free daily preview limit (${FREE_DAILY_QUANT_LIMIT}/${FREE_DAILY_QUANT_LIMIT}) reached. Upgrade to Pro for unlimited Cloud AI.`,
      });
      onRequirePro?.("Unlock Cloud AI ArthaChat");
      return;
    }

    const userMsg: ArthaChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: raw,
      timestamp: new Date().toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!overrideText) setChatInput("");
    setSending(true);
    setCloudNotice(null);

    try {
      let accessToken: string | undefined;
      if (isProActive && supabase && workspaceMode === "REAL") {
        const { data: sessionData } = await supabase.auth.getSession();
        accessToken = sessionData?.session?.access_token;
      }

      const {
        reply,
        engineUsed,
        detectedModel,
        usedProvider,
        requiresSignInForCloud,
        requiresPro,
        rateLimitMessage,
      } = await runArthaChatTurn({
        userText: raw,
        history: nextHistory,
        ctx: liveDeskContext,
        strategies,
        settings,
        accessToken,
        forceLocalQuantOnly: !isProActive,
        onSaveStrategyCommand: onAddStrategy,
        onAddRuleCommand: onAddRule,
      });

      if (!isProActive) {
        const nextCount = freeUsedToday + 1;
        setFreeUsedToday(nextCount);
        try {
          localStorage.setItem(
            getFreeUsageStorageKey(todayIST),
            String(nextCount),
          );
        } catch {
          // Ignore storage quota errors
        }
      }

      if (requiresPro && onRequirePro) {
        setCloudNotice({
          type: "rate",
          text: "Strategy Vault & Cloud AI require ArthaDesk Pro Pass.",
        });
      } else if (rateLimitMessage) {
        setCloudNotice({ type: "rate", text: rateLimitMessage });
      } else if (requiresSignInForCloud && hasCloudKey) {
        setCloudNotice({
          type: "auth",
          text: "Sign in to My Real Desk to use Cloud AI — answered locally with Quant Engine.",
        });
      }

      const activeProv = usedProvider ?? settings.provider;
      if (activeProv === "groq") {
        setActiveGroqModel(detectedModel ?? getCachedGroqModel());
      } else {
        setActiveGeminiModel(detectedModel ?? getCachedGeminiModel());
      }

      const assistantMsg: ArthaChatMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: reply,
        engineUsed,
        timestamp: new Date().toLocaleTimeString("en-IN", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          engineUsed: "Quant Engine",
          content: `Could not complete request: ${err instanceof Error ? err.message : "Unknown error"}`,
          timestamp: "Error",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  // Strategy Vault filters & form helpers
  const filteredStrategies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return strategies.filter((s) => {
      if (regimeFilter !== "All" && s.market_regime !== regimeFilter) {
        return false;
      }
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.instruments.join(" ").toLowerCase().includes(q) ||
        s.entry_rules.toLowerCase().includes(q)
      );
    });
  }, [strategies, searchQuery, regimeFilter]);

  const resetStrategyForm = () => {
    setEditingStrategyId(null);
    setFormName("");
    setFormCategory(STRATEGY_CATEGORIES[0]);
    setFormRegime("Trending");
    setFormInstruments("NIFTY, SENSEX");
    setFormTimeframe("5m");
    setFormEntry("");
    setFormSlTarget("");
    setFormAvoid("");
  };

  const handleOpenEditStrategy = (s: BotStrategy) => {
    setEditingStrategyId(s.id);
    setFormName(s.name);
    setFormCategory(s.category);
    setFormRegime(s.market_regime);
    setFormInstruments(s.instruments.join(", "));
    setFormTimeframe(s.timeframe);
    setFormEntry(s.entry_rules);
    setFormSlTarget(s.sl_target_rules);
    setFormAvoid(s.avoid_conditions);
    setShowStrategyForm(true);
  };

  const handleSaveStrategyForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;

    const payload: NewBotStrategyInput = {
      name: formName.trim(),
      category: formCategory,
      market_regime: formRegime,
      instruments: formInstruments
        .split(/[,/|]+/)
        .map((x) => x.trim().toUpperCase())
        .filter(Boolean),
      timeframe: formTimeframe.trim() || "5m",
      entry_rules: formEntry.trim() || "Follow price action setup rules.",
      sl_target_rules:
        formSlTarget.trim() || "Fixed system SL + 1:2 RR trail.",
      avoid_conditions: formAvoid.trim() || "Avoid choppy sideways candles.",
      is_active: true,
    };

    if (editingStrategyId) {
      await onUpdateStrategy(editingStrategyId, payload);
      setVaultBanner(`Updated "${payload.name}".`);
    } else {
      await onAddStrategy(payload);
      setVaultBanner(`Saved "${payload.name}" to Vault.`);
    }
    resetStrategyForm();
    setShowStrategyForm(false);
  };

  const handleSeed16 = async () => {
    const count = await onSeedStarter16();
    setVaultBanner(`Loaded ${count} Indian F&O Pro Strategies into your Vault.`);
  };

  const parsedBulkPreview = useMemo(
    () => parseBulkStrategiesText(bulkText),
    [bulkText],
  );

  const handleBulkFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    setBulkText(content);
    setBulkFeedback("");
    e.target.value = "";
  };

  const handleCommitBulkImport = async () => {
    if (parsedBulkPreview.length === 0) return;
    const count = await onBulkImportStrategies(parsedBulkPreview);
    setBulkFeedback(
      `Imported ${count} strateg${count === 1 ? "y" : "ies"} into ${
        storageBackend === "supabase" ? "Supabase Cloud Vault" : "Strategy Vault"
      }.`,
    );
    setBulkText("");
  };

  return (
    <>
      {/* Bottom-Right Floating Launcher (compact circular FAB above bottom nav on mobile, collapsible pill on md+) */}
      {!isOpen && (
        <div className="mobile-fab-offset fixed right-4 z-[9998] flex items-center gap-1.5">
          {!launcherCompact && (
            <button
              type="button"
              onClick={() => setLauncherCompact(true)}
              aria-label="Collapse ArthaChat label"
              title="Minimize ArthaChat pill"
              className="hidden h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-slate-500 shadow-md transition hover:text-slate-900 dark:border-slate-600/70 dark:bg-slate-900/95 dark:text-slate-400 dark:hover:text-white md:flex"
            >
              <X className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            aria-label="Open ArthaChat Trading Coach"
            title="Open ArthaChat Trading Coach"
            className={`relative inline-flex h-12 w-12 items-center justify-center rounded-full border border-emerald-500/40 bg-white text-xs font-semibold text-slate-900 shadow-lg shadow-emerald-950/15 transition hover:-translate-y-0.5 hover:border-emerald-500 dark:border-emerald-500/40 dark:bg-slate-900 dark:text-white dark:shadow-black/60 dark:hover:border-emerald-400 ${
              launcherCompact
                ? "md:h-10 md:w-10 md:p-0"
                : "md:h-auto md:w-auto md:gap-2 md:px-3.5 md:py-2"
            }`}
          >
            <span
              className={`absolute right-2.5 top-2.5 flex h-2.5 w-2.5 shrink-0 md:static`}
            >
              <span
                className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${
                  liveDeskContext.audit.todayBreaches.length > 0
                    ? "bg-red-500"
                    : "bg-emerald-400 dark:bg-[#00D09C]"
                }`}
              />
              <span
                className={`relative inline-flex h-2.5 w-2.5 rounded-full ${
                  liveDeskContext.audit.todayBreaches.length > 0
                    ? "bg-red-600"
                    : "bg-emerald-500 dark:bg-[#00D09C]"
                }`}
              />
            </span>
            <Bot className="h-5 w-5 shrink-0 text-emerald-600 dark:text-[#00D09C] md:h-4 md:w-4" />
            {!launcherCompact && <span className="hidden md:inline">ArthaChat</span>}
            {!launcherCompact && liveDeskContext.audit.todayBreaches.length > 0 && (
              <span className="hidden rounded-full bg-red-600 px-1.5 py-0.5 font-num text-[10px] font-bold text-white md:inline">
                !
              </span>
            )}
          </button>
        </div>
      )}

      {/* Drawer Backdrop & Responsive Container */}
      {isOpen && (
        <div className="fixed inset-0 z-[9999] flex justify-end bg-black/50 backdrop-blur-[2px]">
          {/* Click backdrop to close */}
          <div
            className="flex-1"
            onClick={() => setIsOpen(false)}
            aria-hidden="true"
          />

          <aside
            role="dialog"
            aria-label="ArthaChat F&O Trading Coach"
            className="safe-bottom-pad fixed inset-x-0 bottom-0 flex h-[88vh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-slate-200 bg-white shadow-2xl dark:border-[#1E2430] dark:bg-[#0B0E14] sm:inset-y-0 sm:left-auto sm:right-0 sm:top-0 sm:h-full sm:w-[440px] sm:max-w-full sm:rounded-none sm:border-l sm:border-t-0 sm:pb-0"
          >
            {/* Header */}
            <div className="relative border-b border-slate-200 bg-slate-50/90 px-4 py-3 dark:border-[#1A1F29] dark:bg-[#0E121A]">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Bot className="h-4 w-4 shrink-0 text-emerald-600 dark:text-[#00D09C]" />
                    <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                      ArthaChat · F&amp;O Trading Coach
                    </h2>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                        deskContextLabel === "Live Desk"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#00D09C]"
                          : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-300"
                      }`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      {deskContextLabel}
                    </span>

                    <span
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                        hasCloudKey
                          ? "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300"
                          : "border-slate-200 bg-white text-slate-600 dark:border-[#242B3B] dark:bg-[#141923] dark:text-slate-300"
                      }`}
                    >
                      <Sparkles className="h-2.5 w-2.5" />
                      {!isProActive
                        ? `Quant Preview (${Math.min(freeUsedToday, FREE_DAILY_QUANT_LIMIT)}/${FREE_DAILY_QUANT_LIMIT})`
                        : hasCloudKey
                        ? activeDetectedModel
                          ? `AI · ${activeDetectedModel}`
                          : "AI Connected"
                        : "Quant Engine"}
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowSettings((v) => !v)}
                    aria-label="ArthaChat Settings"
                    title="Configure Free LLM Key, Language & Risk Limits"
                    className={`rounded-lg border p-1.5 transition ${
                      showSettings
                        ? "border-emerald-400 bg-emerald-50 text-emerald-700 dark:border-[#00D09C]/50 dark:bg-[#00D09C]/15 dark:text-[#00D09C]"
                        : "border-slate-200 bg-white text-slate-600 hover:text-slate-900 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-400 dark:hover:text-white"
                    }`}
                  >
                    <Settings className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    aria-label="Close ArthaChat"
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:text-slate-900 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-400 dark:hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Navigation Tabs */}
              <div className="mt-2.5 grid grid-cols-4 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-[#1E2430] dark:bg-[#090B0F]">
                <button
                  type="button"
                  onClick={() => setActiveTab("CHAT")}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition ${
                    activeTab === "CHAT"
                      ? "bg-white text-slate-900 shadow-sm dark:bg-[#181D27] dark:text-white"
                      : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  <MessageSquare className="h-3 w-3" />
                  <span>Chat</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("VAULT")}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition ${
                    activeTab === "VAULT"
                      ? "bg-white text-slate-900 shadow-sm dark:bg-[#181D27] dark:text-white"
                      : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  <Layers className="h-3 w-3 shrink-0" />
                  <span className="truncate">Vault ({strategies.length})</span>
                  {!isProActive && <ProLockBadge compact />}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("BULK")}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition ${
                    activeTab === "BULK"
                      ? "bg-white text-slate-900 shadow-sm dark:bg-[#181D27] dark:text-white"
                      : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  <FileUp className="h-3 w-3 shrink-0" />
                  <span className="truncate">Bulk Import</span>
                  {!isProActive && <ProLockBadge compact />}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("RULES")}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold transition ${
                    activeTab === "RULES"
                      ? "bg-white text-slate-900 shadow-sm dark:bg-[#181D27] dark:text-white"
                      : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  <ListChecks className="h-3 w-3" />
                  <span>Rules</span>
                </button>
              </div>

              {/* Settings Popover */}
              {showSettings && (
                <div className="mt-2.5 space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg dark:border-[#242B3A] dark:bg-[#10141D]">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      ArthaChat Settings (Zero Recurring Cost)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowSettings(false)}
                      className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-white"
                    >
                      Done
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        Free LLM Provider
                      </label>
                      <select
                        value={settings.provider}
                        onChange={(e) =>
                          persistSettings({
                            ...settings,
                            provider: e.target.value as ArthaChatProvider,
                          })
                        }
                        style={{ touchAction: "manipulation" }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white sm:text-xs"
                      >
                        <option value="gemini">Google Gemini (Auto Latest Flash)</option>
                        <option value="groq">Groq (Auto Latest Chat Model)</option>
                      </select>
                      <p className="mt-1 truncate font-num text-[10px] text-slate-500 dark:text-slate-400">
                        Active Model:{" "}
                        <span className="font-semibold text-emerald-700 dark:text-[#00D09C]">
                          {activeDetectedModel ||
                            (settings.provider === "groq"
                              ? "Auto-detects newest Chat"
                              : "Auto-detects newest Flash")}
                        </span>
                      </p>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        Coach Language
                      </label>
                      <select
                        value={settings.language}
                        onChange={(e) =>
                          persistSettings({
                            ...settings,
                            language: e.target.value as ArthaChatLanguage,
                          })
                        }
                        style={{ touchAction: "manipulation" }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white sm:text-xs"
                      >
                        <option value="Hinglish">Hinglish (Default)</option>
                        <option value="English">English</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="arthachat-api-key"
                      className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                    >
                      API Key (Optional · stored only in localStorage)
                    </label>
                    <div className="relative">
                      <input
                        id="arthachat-api-key"
                        name="arthachat-api-key"
                        type={showApiKey ? "text" : "password"}
                        autoComplete="new-password"
                        data-lpignore="true"
                        data-1p-ignore="true"
                        spellCheck={false}
                        value={settings.apiKey}
                        onChange={(e) =>
                          persistSettings({
                            ...settings,
                            apiKey: e.target.value,
                          })
                        }
                        placeholder={
                          settings.provider === "gemini"
                            ? "AIza... (leave blank to use server key / Quant)"
                            : "gsk_... (leave blank to use server key / Quant)"
                        }
                        style={{ touchAction: "manipulation" }}
                        className={`font-num w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-2.5 text-base text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white sm:text-xs ${
                          settings.apiKey ? "pr-20" : "pr-9"
                        }`}
                      />
                      <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
                        {settings.apiKey && (
                          <button
                            type="button"
                            onClick={handleClearApiKey}
                            className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:border-red-300 hover:bg-red-50 hover:text-red-600 dark:border-[#2A3142] dark:bg-[#171C28] dark:text-slate-300 dark:hover:border-red-500/40 dark:hover:text-red-400"
                          >
                            Clear
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowApiKey((v) => !v)}
                          aria-label={showApiKey ? "Hide API key" : "Show API key"}
                          className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
                        >
                          {showApiKey ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        Daily Max Loss (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={settings.maxDailyLoss}
                        onChange={(e) =>
                          persistSettings({
                            ...settings,
                            maxDailyLoss: Math.max(
                              0,
                              Number(e.target.value) || 0,
                            ),
                          })
                        }
                        style={{ touchAction: "manipulation" }}
                        className="font-num w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white sm:text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        Max Trades / Day
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={settings.maxTradesPerDay}
                        onChange={(e) =>
                          persistSettings({
                            ...settings,
                            maxTradesPerDay: Math.max(
                              0,
                              Number(e.target.value) || 0,
                            ),
                          })
                        }
                        style={{ touchAction: "manipulation" }}
                        className="font-num w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white sm:text-xs"
                      />
                    </div>
                    {settings.provider === "gemini" && (
                      <p className="mt-1 font-num text-[10px] text-slate-500 dark:text-slate-400">
                        Active Gemini Model:{" "}
                        <span className="font-semibold text-emerald-700 dark:text-[#00D09C]">
                          {activeGeminiModel || "Auto-detects newest Flash on send"}
                        </span>
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* TAB 1: CHAT */}
            {activeTab === "CHAT" && (
              <div className="flex min-h-0 flex-1 flex-col">
                {/* Live Context Strip */}
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/60 px-4 py-1.5 text-[11px] text-slate-500 dark:border-[#161B24] dark:bg-[#0A0D13] dark:text-slate-400">
                  <span className="truncate font-num">
                    Net: {formatINR(liveDeskContext.overall.netAfterTax, { showSign: true })} ·{" "}
                    {strategies.filter((s) => s.is_active).length} Active Setups
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setMessages((prev) => prev.slice(0, 1))
                    }
                    className="shrink-0 text-[10px] font-medium text-slate-400 hover:text-slate-700 dark:hover:text-white"
                  >
                    Clear Chat
                  </button>
                </div>

                {/* Messages */}
                <div
                  ref={chatScrollRef}
                  className="flex-1 space-y-3 overflow-y-auto px-4 py-3"
                >
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex ${
                        m.role === "user" ? "justify-end" : "justify-start"
                      }`}
                    >
                      <div
                        className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 ${
                          m.role === "user"
                            ? "bg-emerald-600 text-white dark:bg-[#00D09C] dark:text-[#06120E]"
                            : "border border-slate-200 bg-slate-50 text-slate-800 dark:border-[#1E2430] dark:bg-[#11151E] dark:text-slate-200"
                        }`}
                      >
                        {m.role === "user" ? (
                          <p className="text-xs leading-relaxed whitespace-pre-wrap">
                            {m.content}
                          </p>
                        ) : (
                          renderFormattedText(m.content)
                        )}
                        <div
                          className={`mt-1.5 flex items-center justify-between gap-2 text-[10px] ${
                            m.role === "user"
                              ? "text-emerald-100 dark:text-[#063628]"
                              : "text-slate-400 dark:text-slate-500"
                          }`}
                        >
                          <span>{m.engineUsed || "You"}</span>
                          <span>{m.timestamp}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                  {sending && (
                    <div className="flex justify-start">
                      <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-500 dark:border-[#1E2430] dark:bg-[#11151E] dark:text-slate-400">
                        Analyzing your live ledger &amp; rules...
                      </div>
                    </div>
                  )}
                </div>

                {/* Quick Prompts + Composer */}
                <div className="border-t border-slate-200 bg-white px-3 py-2.5 dark:border-[#1A1F29] dark:bg-[#0D1017]">
                  {cloudNotice && (
                    <div
                      className={`mb-2 flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-[11px] ${
                        cloudNotice.type === "rate"
                          ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200"
                          : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#00D09C]"
                      }`}
                    >
                      <span className="truncate">{cloudNotice.text}</span>
                      {cloudNotice.type === "auth" && onRequireSignIn && (
                        <button
                          type="button"
                          onClick={() => {
                            setIsOpen(false);
                            onRequireSignIn();
                          }}
                          className="shrink-0 font-semibold underline"
                        >
                          Sign In
                        </button>
                      )}
                    </div>
                  )}
                  <div className="mb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {QUICK_PROMPTS.map((qp) => (
                      <button
                        key={qp}
                        type="button"
                        disabled={sending}
                        onClick={() => handleSendChat(qp)}
                        className="shrink-0 whitespace-nowrap rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-emerald-400 hover:text-emerald-700 disabled:opacity-50 dark:border-[#232A38] dark:bg-[#131822] dark:text-slate-300 dark:hover:border-[#00D09C]/50 dark:hover:text-[#00D09C]"
                      >
                        {qp}
                      </button>
                    ))}
                  </div>

                  {isFreeLimitReached && onRequirePro && (
                    <div className="mb-2">
                      <ProGateBanner
                        compact
                        title="Daily Free Quant Preview Reached (3/3)"
                        description="Upgrade to Pro Pass for unlimited Cloud AI ArthaChat audits, Groq/Gemini reasoning & Strategy Vault."
                        ctaLabel="Unlock Unlimited AI (PRO)"
                        onUnlock={() => {
                          setIsOpen(false);
                          onRequirePro("Unlock Cloud AI ArthaChat");
                        }}
                      />
                    </div>
                  )}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSendChat();
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder={
                        isFreeLimitReached
                          ? "Daily 3/3 Free preview used — Upgrade to Pro"
                          : isProActive
                          ? 'Ask coach or "save strategy: ..."'
                          : `Ask Quant preview (${Math.max(0, FREE_DAILY_QUANT_LIMIT - freeUsedToday)} left today)...`
                      }
                      style={{ touchAction: "manipulation" }}
                      className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white dark:placeholder-slate-500 dark:focus:border-[#00D09C]/60 sm:text-xs"
                    />
                    <button
                      type="submit"
                      disabled={sending || !chatInput.trim()}
                      aria-label="Send message"
                      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white transition hover:bg-emerald-500 disabled:opacity-50 dark:bg-[#00D09C] dark:text-[#06120E] dark:hover:bg-[#19DFAD]"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </form>
                </div>
              </div>
            )}

            {/* TAB 2: STRATEGY VAULT */}
            {activeTab === "VAULT" && (
              !isProActive && onRequirePro ? (
                <div className="flex-1 overflow-y-auto px-4 py-4">
                  <ProGateBanner
                    title="Strategy Vault (bot_strategies) · PRO"
                    description="Your existing saved strategies remain safely preserved. Upgrade to Pro Pass to manage setups, load the 16-strategy Indian F&O playbook, or auto-audit trades against each strategy."
                    ctaLabel="Unlock Strategy Vault (PRO)"
                    onUnlock={() => {
                      setIsOpen(false);
                      onRequirePro("Unlock Cloud AI ArthaChat");
                    }}
                  />
                </div>
              ) : (
              <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleSeed16}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#00D09C] dark:hover:bg-[#00D09C]/20"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Load 16 Indian F&amp;O Pro Strategies</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      resetStrategyForm();
                      setShowStrategyForm((v) => !v);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-950"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add New Strategy</span>
                  </button>
                </div>

                {vaultBanner && (
                  <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] text-emerald-800 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#6EE7C8]">
                    <span>{vaultBanner}</span>
                    <button
                      type="button"
                      onClick={() => setVaultBanner("")}
                      className="ml-2 text-xs font-bold"
                    >
                      ×
                    </button>
                  </div>
                )}

                {/* Collapsible Add / Edit Strategy Form */}
                {showStrategyForm && (
                  <form
                    onSubmit={handleSaveStrategyForm}
                    className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1E2430] dark:bg-[#10141D]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        {editingStrategyId ? "Edit Strategy" : "New Strategy"}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          resetStrategyForm();
                          setShowStrategyForm(false);
                        }}
                        className="text-xs text-slate-400 hover:text-slate-700"
                      >
                        Cancel
                      </button>
                    </div>

                    <input
                      type="text"
                      required
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="Strategy Name (e.g. 9:20 ORB Breakout)"
                      style={{ touchAction: "manipulation" }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white sm:text-xs"
                    />

                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={formCategory}
                        onChange={(e) => setFormCategory(e.target.value)}
                        style={{ touchAction: "manipulation" }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white sm:text-xs"
                      >
                        {STRATEGY_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>

                      <select
                        value={formRegime}
                        onChange={(e) =>
                          setFormRegime(e.target.value as MarketRegime)
                        }
                        style={{ touchAction: "manipulation" }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white sm:text-xs"
                      >
                        {MARKET_REGIMES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={formInstruments}
                        onChange={(e) => setFormInstruments(e.target.value)}
                        placeholder="NIFTY, SENSEX"
                        style={{ touchAction: "manipulation" }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white sm:text-xs"
                      />
                      <input
                        type="text"
                        value={formTimeframe}
                        onChange={(e) => setFormTimeframe(e.target.value)}
                        placeholder="Timeframe (e.g. 5m)"
                        style={{ touchAction: "manipulation" }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white sm:text-xs"
                      />
                    </div>

                    <textarea
                      rows={2}
                      value={formEntry}
                      onChange={(e) => setFormEntry(e.target.value)}
                      placeholder="Entry Rules"
                      style={{ touchAction: "manipulation" }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white sm:text-xs"
                    />
                    <textarea
                      rows={2}
                      value={formSlTarget}
                      onChange={(e) => setFormSlTarget(e.target.value)}
                      placeholder="SL & Target Rules"
                      style={{ touchAction: "manipulation" }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white sm:text-xs"
                    />
                    <input
                      type="text"
                      value={formAvoid}
                      onChange={(e) => setFormAvoid(e.target.value)}
                      placeholder="Avoid Conditions"
                      style={{ touchAction: "manipulation" }}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-base text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white sm:text-xs"
                    />

                    <button
                      type="submit"
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-500 dark:bg-[#00D09C] dark:text-[#06120E]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {editingStrategyId ? "Update Strategy" : "Save Strategy"}
                    </button>
                  </form>
                )}

                {/* Search + Regime Pills */}
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search strategy, instrument, setup..."
                      style={{ touchAction: "manipulation" }}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-base text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#1E2430] dark:bg-[#0E121A] dark:text-white sm:text-xs"
                    />
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {(["All", ...MARKET_REGIMES] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setRegimeFilter(r)}
                        className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                          regimeFilter === r
                            ? "border-emerald-500 bg-emerald-600 text-white dark:border-[#00D09C] dark:bg-[#00D09C] dark:text-[#06120E]"
                            : "border-slate-200 bg-white text-slate-600 dark:border-[#222835] dark:bg-[#11151E] dark:text-slate-400"
                        }`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Strategy Cards */}
                <div className="space-y-2.5 pb-4">
                  {filteredStrategies.map((s) => {
                    const stats = matchStrategyLedgerStats(
                      s.name,
                      enrichedEntries,
                    );
                    return (
                      <div
                        key={s.id}
                        className={`rounded-xl border p-3 transition ${
                          s.is_active
                            ? "border-slate-200 bg-white dark:border-[#1E2430] dark:bg-[#10141D]"
                            : "border-slate-200/70 bg-slate-50/70 opacity-65 dark:border-[#171C26] dark:bg-[#0B0E14]"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                              {s.name}
                            </h3>
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              <span
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${REGIME_BADGE[s.market_regime]}`}
                              >
                                {s.market_regime}
                              </span>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-[#181E2B] dark:text-slate-300">
                                {s.category}
                              </span>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-num text-[10px] text-slate-600 dark:bg-[#181E2B] dark:text-slate-300">
                                {s.instruments.join("/")} · {s.timeframe}
                              </span>
                            </div>
                          </div>

                          {/* Active Switch + Edit/Delete */}
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onToggleStrategyActive(s.id)}
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                                s.is_active
                                  ? "bg-emerald-100 text-emerald-700 dark:bg-[#00D09C]/15 dark:text-[#00D09C]"
                                  : "bg-slate-200 text-slate-600 dark:bg-[#1D2330] dark:text-slate-400"
                              }`}
                            >
                              {s.is_active ? "Active" : "Paused"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEditStrategy(s)}
                              className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                              aria-label={`Edit ${s.name}`}
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteStrategy(s.id)}
                              className="rounded p-1 text-slate-400 hover:text-red-500"
                              aria-label={`Delete ${s.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Matched Ledger Performance */}
                        <div className="mt-2 flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5 font-num text-[11px] dark:border-[#181E2B] dark:bg-[#0B0E14]">
                          <span className="text-slate-500">
                            {stats.tradeCount} Trade(s) ·{" "}
                            {stats.winRatePct.toFixed(0)}% Win
                          </span>
                          <span
                            className={`font-semibold ${
                              stats.netPnl > 0
                                ? "text-emerald-600 dark:text-[#00D09C]"
                                : stats.netPnl < 0
                                  ? "text-red-600 dark:text-red-400"
                                  : "text-slate-500"
                            }`}
                          >
                            {formatINR(stats.netPnl, { showSign: true })}
                          </span>
                        </div>

                        <div className="mt-2 space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                          <p>
                            <strong className="text-slate-800 dark:text-slate-200">
                              Entry:
                            </strong>{" "}
                            {s.entry_rules}
                          </p>
                          <p>
                            <strong className="text-slate-800 dark:text-slate-200">
                              SL &amp; Target:
                            </strong>{" "}
                            {s.sl_target_rules}
                          </p>
                          <p>
                            <strong className="text-slate-800 dark:text-slate-200">
                              Avoid:
                            </strong>{" "}
                            {s.avoid_conditions}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              )
            )}

            {/* TAB 3: BULK IMPORT */}
            {activeTab === "BULK" && (
              !isProActive && onRequirePro ? (
                <div className="flex-1 overflow-y-auto px-4 py-4">
                  <ProGateBanner
                    title="Bulk Playbook Import · PRO"
                    description="Upgrade to ArthaDesk Pro Pass to bulk import 10–50 strategies from Markdown, CSV, or text files directly into your cloud Strategy Vault."
                    ctaLabel="Unlock Bulk Import (PRO)"
                    onUnlock={() => {
                      setIsOpen(false);
                      onRequirePro("Unlock Cloud AI ArthaChat");
                    }}
                  />
                </div>
              ) : (
              <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-[#1E2430] dark:bg-[#10141D] dark:text-slate-300">
                  Paste 10–50 strategies separated by{" "}
                  <code className="font-num text-emerald-700 dark:text-[#00D09C]">
                    ---
                  </code>{" "}
                  or{" "}
                  <code className="font-num text-emerald-700 dark:text-[#00D09C]">
                    ## Strategy:
                  </code>{" "}
                  headers, or upload a <code>.txt</code> / <code>.md</code> /{" "}
                  <code>.csv</code> playbook file.
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-emerald-400 dark:border-[#242A37] dark:bg-[#131822] dark:text-slate-200">
                    <FileUp className="h-3.5 w-3.5 text-emerald-600 dark:text-[#00D09C]" />
                    <span>Upload .txt / .md / .csv</span>
                    <input
                      type="file"
                      accept=".txt,.md,.csv"
                      onChange={handleBulkFileUpload}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      setBulkText(SAMPLE_BULK_TEXT);
                      setBulkFeedback("");
                    }}
                    className="text-xs font-medium text-emerald-600 hover:underline dark:text-[#00D09C]"
                  >
                    Load Sample Format
                  </button>
                </div>

                <textarea
                  rows={9}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={`---\nName: My Custom Setup\nCategory: Option Buying\nRegime: Trending\nInstruments: NIFTY, SENSEX\nTimeframe: 5m\nEntry: ...\nSL & Target: ...\nAvoid: ...`}
                  style={{ touchAction: "manipulation" }}
                  className="font-num w-full rounded-xl border border-slate-300 bg-white p-3 text-base text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white sm:text-xs"
                />

                {bulkFeedback && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#6EE7C8]">
                    {bulkFeedback}
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-[#1E2430] dark:bg-[#10141D]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Parsed{" "}
                      <strong className="font-num text-emerald-600 dark:text-[#00D09C]">
                        {parsedBulkPreview.length}
                      </strong>{" "}
                      strategies ready to import
                    </span>
                  </div>

                  {parsedBulkPreview.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {parsedBulkPreview.slice(0, 12).map((p, idx) => (
                        <span
                          key={`${p.name}-${idx}`}
                          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:border-[#242B3B] dark:bg-[#141923] dark:text-slate-300"
                        >
                          {p.name} ({p.market_regime})
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={parsedBulkPreview.length === 0}
                  onClick={handleCommitBulkImport}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50 dark:bg-[#00D09C] dark:text-[#06120E]"
                >
                  <Check className="h-4 w-4" />
                  <span>
                    Import {parsedBulkPreview.length} Strateg
                    {parsedBulkPreview.length === 1 ? "y" : "ies"} to Vault
                  </span>
                </button>
              </div>
              )
            )}

            {/* TAB 4: DISCIPLINE RULES */}
            {activeTab === "RULES" && (
              <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-[#00D09C]" />
                    <span>Trading Discipline Guardrails ({rules.length})</span>
                  </div>
                  <button
                    type="button"
                    onClick={onResetDefaultRules}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset 8 Defaults</span>
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newRuleInput.trim()) return;
                    onAddRule(newRuleInput);
                    setNewRuleInput("");
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={newRuleInput}
                    onChange={(e) => setNewRuleInput(e.target.value)}
                    placeholder="Add a custom trading rule..."
                    style={{ touchAction: "manipulation" }}
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-base text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white sm:text-xs"
                  />
                  <button
                    type="submit"
                    disabled={!newRuleInput.trim()}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 dark:bg-[#00D09C] dark:text-[#06120E]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add</span>
                  </button>
                </form>

                <div className="space-y-2 pb-4">
                  {rules.map((rule, idx) => (
                    <div
                      key={`${idx}-${rule.slice(0, 12)}`}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-[#1E2430] dark:bg-[#10141D]"
                    >
                      {editingRuleIdx === idx ? (
                        <div className="space-y-2">
                          <textarea
                            rows={2}
                            value={editingRuleDraft}
                            onChange={(e) =>
                              setEditingRuleDraft(e.target.value)
                            }
                            style={{ touchAction: "manipulation" }}
                            className="w-full rounded-lg border border-emerald-400 bg-white p-2 text-base text-slate-900 focus:outline-none dark:border-[#00D09C]/50 dark:bg-[#090B0F] dark:text-white sm:text-xs"
                          />
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingRuleIdx(null)}
                              className="rounded px-2 py-1 text-[11px] text-slate-500"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateRule(idx, editingRuleDraft);
                                setEditingRuleIdx(null);
                              }}
                              className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white dark:bg-[#00D09C] dark:text-[#06120E]"
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                            <span className="mr-1.5 font-num font-bold text-emerald-600 dark:text-[#00D09C]">
                              {idx + 1}.
                            </span>
                            {rule}
                          </p>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingRuleIdx(idx);
                                setEditingRuleDraft(rule);
                              }}
                              className="rounded p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                              aria-label="Edit rule"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteRule(idx)}
                              className="rounded p-1 text-slate-400 hover:text-red-500"
                              aria-label="Delete rule"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
