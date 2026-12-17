import { useCallback, useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  DEFAULT_DISCIPLINE_RULES,
  STARTER_16_STRATEGIES,
} from "../data/arthaChatPlaybook";
import type { WorkspaceMode } from "./useTradeLedger";
import { supabase } from "../lib/supabaseClient";
import type {
  BotStrategy,
  MarketRegime,
  NewBotStrategyInput,
} from "../types/trading";

function getStrategiesStorageKey(userId?: string | null, mode?: WorkspaceMode): string {
  if (mode === "DEMO" || !userId) return "arthadesk_bot_strategies_demo_v1";
  return `arthadesk_bot_strategies_${userId}`;
}

function getRulesStorageKey(userId?: string | null, mode?: WorkspaceMode): string {
  if (mode === "DEMO" || !userId) return "arthadesk_bot_rules_demo_v1";
  return `arthadesk_bot_rules_${userId}`;
}

function makeSeedStrategies(userId: string): BotStrategy[] {
  const now = new Date().toISOString();
  return STARTER_16_STRATEGIES.map((s, idx) => ({
    ...s,
    id: `local-strat-${idx + 1}-${s.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    user_id: userId,
    created_at: now,
  }));
}

function loadLocalStrategies(key: string, userId: string): BotStrategy[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as BotStrategy[];
      }
    }
  } catch {
    // Ignore storage issues
  }
  const seeded = makeSeedStrategies(userId);
  saveLocalStrategies(key, seeded);
  return seeded;
}

function saveLocalStrategies(key: string, list: BotStrategy[]) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // Ignore quota issues
  }
}

function loadLocalRules(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter((r): r is string => typeof r === "string");
      }
    }
  } catch {
    // Ignore storage issues
  }
  saveLocalRules(key, DEFAULT_DISCIPLINE_RULES);
  return [...DEFAULT_DISCIPLINE_RULES];
}

function saveLocalRules(key: string, list: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // Ignore quota issues
  }
}

function normalizeStrategyRow(row: Partial<BotStrategy> & { id: string; name: string }): BotStrategy {
  const validRegimes: MarketRegime[] = ["Trending", "Sideways", "Volatile", "Expiry Day"];
  const regime = validRegimes.includes(row.market_regime as MarketRegime)
    ? (row.market_regime as MarketRegime)
    : "Trending";

  return {
    id: row.id,
    user_id: row.user_id ?? "local",
    name: row.name,
    category: row.category ?? "Option Buying",
    market_regime: regime,
    instruments: Array.isArray(row.instruments) ? row.instruments : ["NIFTY"],
    timeframe: row.timeframe ?? "5m",
    entry_rules: row.entry_rules ?? "",
    sl_target_rules: row.sl_target_rules ?? "",
    avoid_conditions: row.avoid_conditions ?? "",
    is_active: row.is_active !== false,
    created_at: row.created_at ?? new Date().toISOString(),
  };
}

export function useBotStrategies(
  user: User | null,
  workspaceMode: WorkspaceMode,
) {
  const isRealCloud = workspaceMode === "REAL" && Boolean(user) && Boolean(supabase);
  const stratKey = getStrategiesStorageKey(user?.id, workspaceMode);
  const rulesKey = getRulesStorageKey(user?.id, workspaceMode);

  const [strategies, setStrategies] = useState<BotStrategy[]>(() =>
    loadLocalStrategies(stratKey, user?.id ?? "demo"),
  );
  const [rules, setRules] = useState<string[]>(() => loadLocalRules(rulesKey));
  const [loading, setLoading] = useState<boolean>(false);
  const [storageBackend, setStorageBackend] = useState<"supabase" | "local">(
    isRealCloud ? "supabase" : "local",
  );

  // Sync when switching workspace or user account
  useEffect(() => {
    setRules(loadLocalRules(rulesKey));

    if (!isRealCloud || !supabase || !user) {
      setStorageBackend("local");
      setStrategies(loadLocalStrategies(stratKey, user?.id ?? "demo"));
      return;
    }

    let cancelled = false;
    setLoading(true);

    (async () => {
      try {
        const { data, error } = await supabase
          .from("bot_strategies")
          .select("*")
          .eq("user_id", user.id)
          .order("created_at", { ascending: true });

        if (error) throw error;
        if (cancelled) return;

        setStorageBackend("supabase");
        if (data && data.length > 0) {
          const normalized = data.map((r) => normalizeStrategyRow(r as BotStrategy));
          setStrategies(normalized);
          saveLocalStrategies(stratKey, normalized);
        } else {
          // Auto-seed Starter 16 playbook into public.bot_strategies on first open
          const seedPayload = STARTER_16_STRATEGIES.map((s) => ({
            user_id: user.id,
            ...s,
          }));
          const { data: inserted, error: seedErr } = await supabase
            .from("bot_strategies")
            .upsert(seedPayload, {
              onConflict: "user_id,name",
              ignoreDuplicates: true,
            })
            .select("*");

          if (seedErr) throw seedErr;
          if (cancelled) return;

          const normalized = (inserted ?? []).map((r) =>
            normalizeStrategyRow(r as BotStrategy),
          );
          if (normalized.length > 0) {
            setStrategies(normalized);
            saveLocalStrategies(stratKey, normalized);
          } else {
            const { data: refetched } = await supabase
              .from("bot_strategies")
              .select("*")
              .eq("user_id", user.id)
              .order("created_at", { ascending: true });
            const next = (refetched ?? []).map((r) =>
              normalizeStrategyRow(r as BotStrategy),
            );
            setStrategies(next);
            saveLocalStrategies(stratKey, next);
          }
        }
      } catch (err) {
        // Automatic LocalStorage fallback if bot_strategies table hasn't been created yet
        console.warn("bot_strategies Supabase unavailable, using local vault:", err);
        if (!cancelled) {
          setStorageBackend("local");
          setStrategies(loadLocalStrategies(stratKey, user.id));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isRealCloud, user, stratKey, rulesKey]);

  const addStrategy = useCallback(
    async (input: NewBotStrategyInput): Promise<BotStrategy> => {
      const cleanName = input.name.trim();
      const targetUserId = user?.id ?? "demo";

      if (isRealCloud && supabase && user && storageBackend === "supabase") {
        try {
          const { data, error } = await supabase
            .from("bot_strategies")
            .upsert(
              {
                user_id: user.id,
                ...input,
                name: cleanName,
              },
              { onConflict: "user_id,name" },
            )
            .select("*")
            .single();
          if (error) throw error;
          const saved = normalizeStrategyRow(data as BotStrategy);
          setStrategies((prev) => {
            const filtered = prev.filter(
              (p) => p.id !== saved.id && p.name.toLowerCase() !== saved.name.toLowerCase(),
            );
            const next = [saved, ...filtered];
            saveLocalStrategies(stratKey, next);
            return next;
          });
          return saved;
        } catch (err) {
          console.warn("Falling back to local strategy save:", err);
          setStorageBackend("local");
        }
      }

      const localRow: BotStrategy = normalizeStrategyRow({
        ...input,
        name: cleanName,
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        user_id: targetUserId,
        created_at: new Date().toISOString(),
      });
      setStrategies((prev) => {
        const filtered = prev.filter(
          (p) => p.name.toLowerCase() !== localRow.name.toLowerCase(),
        );
        const next = [localRow, ...filtered];
        saveLocalStrategies(stratKey, next);
        return next;
      });
      return localRow;
    },
    [isRealCloud, user, storageBackend, stratKey],
  );

  const updateStrategy = useCallback(
    async (id: string, patch: Partial<NewBotStrategyInput>) => {
      if (isRealCloud && supabase && user && storageBackend === "supabase") {
        try {
          const { data, error } = await supabase
            .from("bot_strategies")
            .update(patch)
            .eq("id", id)
            .eq("user_id", user.id)
            .select("*")
            .single();
          if (error) throw error;
          const updated = normalizeStrategyRow(data as BotStrategy);
          setStrategies((prev) => {
            const next = prev.map((s) => (s.id === id ? updated : s));
            saveLocalStrategies(stratKey, next);
            return next;
          });
          return;
        } catch (err) {
          console.warn("Falling back to local strategy update:", err);
          setStorageBackend("local");
        }
      }

      setStrategies((prev) => {
        const next = prev.map((s) => (s.id === id ? { ...s, ...patch } : s));
        saveLocalStrategies(stratKey, next);
        return next;
      });
    },
    [isRealCloud, user, storageBackend, stratKey],
  );

  const toggleStrategyActive = useCallback(
    async (id: string) => {
      const target = strategies.find((s) => s.id === id);
      if (!target) return;
      await updateStrategy(id, { is_active: !target.is_active });
    },
    [strategies, updateStrategy],
  );

  const deleteStrategy = useCallback(
    async (id: string) => {
      if (isRealCloud && supabase && user && storageBackend === "supabase") {
        try {
          const { error } = await supabase
            .from("bot_strategies")
            .delete()
            .eq("id", id)
            .eq("user_id", user.id);
          if (error) throw error;
        } catch (err) {
          console.warn("Local delete fallback:", err);
          setStorageBackend("local");
        }
      }

      setStrategies((prev) => {
        const next = prev.filter((s) => s.id !== id);
        saveLocalStrategies(stratKey, next);
        return next;
      });
    },
    [isRealCloud, user, storageBackend, stratKey],
  );

  const bulkImportStrategies = useCallback(
    async (items: NewBotStrategyInput[]): Promise<number> => {
      if (items.length === 0) return 0;
      const targetUserId = user?.id ?? "demo";

      if (isRealCloud && supabase && user && storageBackend === "supabase") {
        try {
          const payload = items.map((s) => ({
            user_id: user.id,
            ...s,
          }));
          const { data, error } = await supabase
            .from("bot_strategies")
            .upsert(payload, {
              onConflict: "user_id,name",
            })
            .select("*");
          if (error) throw error;
          const imported = (data ?? []).map((r) =>
            normalizeStrategyRow(r as BotStrategy),
          );
          setStrategies((prev) => {
            const nameSet = new Set(imported.map((i) => i.name.toLowerCase()));
            const kept = prev.filter((p) => !nameSet.has(p.name.toLowerCase()));
            const next = [...kept, ...imported];
            saveLocalStrategies(stratKey, next);
            return next;
          });
          return imported.length || items.length;
        } catch (err) {
          console.warn("Bulk import falling back to local:", err);
          setStorageBackend("local");
        }
      }

      const existingMap = new Map(
        strategies.map((s) => [s.name.toLowerCase(), s]),
      );
      const now = new Date().toISOString();
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const key = it.name.toLowerCase();
        const prevRow = existingMap.get(key);
        existingMap.set(
          key,
          normalizeStrategyRow({
            ...it,
            id: prevRow?.id ?? `local-bulk-${Date.now()}-${i}`,
            user_id: targetUserId,
            created_at: prevRow?.created_at ?? now,
          }),
        );
      }
      const next = Array.from(existingMap.values());
      setStrategies(next);
      saveLocalStrategies(stratKey, next);
      return items.length;
    },
    [isRealCloud, user, storageBackend, stratKey, strategies],
  );

  const seedStarter16 = useCallback(async () => {
    return bulkImportStrategies(STARTER_16_STRATEGIES);
  }, [bulkImportStrategies]);

  const addRule = useCallback(
    (ruleText: string) => {
      const clean = ruleText.trim();
      if (!clean) return;
      setRules((prev) => {
        if (prev.some((r) => r.toLowerCase() === clean.toLowerCase())) return prev;
        const next = [...prev, clean];
        saveLocalRules(rulesKey, next);
        return next;
      });
    },
    [rulesKey],
  );

  const updateRule = useCallback(
    (index: number, nextText: string) => {
      const clean = nextText.trim();
      if (!clean) return;
      setRules((prev) => {
        const next = prev.map((r, i) => (i === index ? clean : r));
        saveLocalRules(rulesKey, next);
        return next;
      });
    },
    [rulesKey],
  );

  const deleteRule = useCallback(
    (index: number) => {
      setRules((prev) => {
        const next = prev.filter((_, i) => i !== index);
        saveLocalRules(rulesKey, next);
        return next;
      });
    },
    [rulesKey],
  );

  const resetDefaultRules = useCallback(() => {
    const next = [...DEFAULT_DISCIPLINE_RULES];
    setRules(next);
    saveLocalRules(rulesKey, next);
  }, [rulesKey]);

  const activeStrategyNames = useMemo(() => {
    return strategies
      .filter((s) => s.is_active)
      .map((s) => s.name);
  }, [strategies]);

  return {
    strategies,
    activeStrategyNames,
    rules,
    loading,
    storageBackend,
    addStrategy,
    updateStrategy,
    toggleStrategyActive,
    deleteStrategy,
    bulkImportStrategies,
    seedStarter16,
    addRule,
    updateRule,
    deleteRule,
    resetDefaultRules,
  };
}
