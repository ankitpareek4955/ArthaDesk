import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  DEMO_BROKERS,
  DEMO_LEDGER_ENTRIES,
  DEMO_USER_ID,
} from "../data/demoData";
import {
  formatSupabaseError,
  isSupabaseConfigured,
  supabase,
} from "../lib/supabaseClient";
import {
  BROKER_ORDER,
  type BrokerAccount,
  type BrokerName,
  type EntryType,
  type LedgerEntry,
  type ParsedImportRow,
  type SegmentType,
  type TaxBreakdown,
} from "../types/trading";
import {
  buildCanonicalTradeTupleKey,
  extractTupleKeyFromEntry,
} from "../utils/importParsers";
import { sortBrokersGrowwFirst } from "../utils/ledgerAnalytics";
import {
  clearOfflineTradeQueue,
  enqueueOfflineTrade,
  loadOfflineTradeQueue,
  removeOfflineQueueItem,
} from "../utils/offlineTradeQueue";

const STORAGE_KEY = "tradeledger_in_demo_v1";

export type WorkspaceMode = "REAL" | "DEMO";

interface StoredDemoState {
  brokers: BrokerAccount[];
  entries: LedgerEntry[];
}

function normalizeBrokerRows(rows: BrokerAccount[]): BrokerAccount[] {
  return sortBrokersGrowwFirst(
    rows.map((b) => ({
      ...b,
      initial_capital: Number(b.initial_capital ?? 0),
      margin_utilized: Number(b.margin_utilized ?? 0),
    })),
  );
}

function isMissingColumnError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const obj = err as { code?: string; message?: string };
  return (
    obj.code === "PGRST204" ||
    obj.code === "42703" ||
    (typeof obj.message === "string" &&
      (obj.message.includes("margin_used") ||
        obj.message.includes("strategy") ||
        obj.message.includes("mistake_tag") ||
        obj.message.includes("is_expiry_day") ||
        obj.message.includes("chart_image") ||
        obj.message.includes("tax_breakdown")) &&
      obj.message.includes("column"))
  );
}

function encodeMetaTags(
  baseTags: string[],
  marginUsed: number,
  strategy: string | null,
  mistakeTag: string | null = null,
  isExpiryDay = false,
): string[] {
  const clean = baseTags.filter(
    (t) =>
      !t.startsWith("__margin:") &&
      !t.startsWith("__strategy:") &&
      !t.startsWith("__mistake:") &&
      !t.startsWith("__expiry:"),
  );
  if (marginUsed > 0) clean.push(`__margin:${marginUsed}`);
  if (strategy) clean.push(`__strategy:${strategy}`);
  if (mistakeTag) clean.push(`__mistake:${mistakeTag}`);
  if (isExpiryDay) clean.push("__expiry:1");
  return clean;
}

function normalizeEntryRows(rows: LedgerEntry[]): LedgerEntry[] {
  return rows.map((e) => {
    const rawTags = Array.isArray(e.tags) ? e.tags : [];
    let marginFromTag = 0;
    let strategyFromTag: string | null = null;
    let mistakeFromTag: string | null = null;
    let expiryFromTag = false;
    const visibleTags: string[] = [];

    for (const t of rawTags) {
      if (t.startsWith("__margin:")) {
        const parsed = Number(t.slice(9));
        if (Number.isFinite(parsed)) marginFromTag = parsed;
      } else if (t.startsWith("__strategy:")) {
        strategyFromTag = t.slice(11) || null;
      } else if (t.startsWith("__mistake:")) {
        mistakeFromTag = t.slice(10) || null;
      } else if (t === "__expiry:1") {
        expiryFromTag = true;
      } else {
        visibleTags.push(t);
      }
    }

    const dbMargin = Number(e.margin_used ?? 0);
    return {
      ...e,
      gross_amount: Number(e.gross_amount ?? 0),
      charges: Number(e.charges ?? 0),
      net_amount: Number(e.net_amount ?? 0),
      margin_used: dbMargin > 0 ? dbMargin : marginFromTag,
      strategy: e.strategy ?? strategyFromTag,
      mistake_tag: e.mistake_tag ?? mistakeFromTag,
      is_expiry_day: Boolean(e.is_expiry_day || expiryFromTag),
      chart_image: e.chart_image ?? null,
      tax_breakdown: e.tax_breakdown ?? null,
      tags: visibleTags,
    };
  });
}

function loadDemoState(): StoredDemoState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredDemoState;
      if (
        Array.isArray(parsed.brokers) &&
        parsed.brokers.length > 0 &&
        Array.isArray(parsed.entries)
      ) {
        return {
          brokers: normalizeBrokerRows(parsed.brokers),
          entries: normalizeEntryRows(parsed.entries),
        };
      }
    }
  } catch {
    // Fallback to initial seed
  }
  return {
    brokers: normalizeBrokerRows(DEMO_BROKERS),
    entries: normalizeEntryRows(DEMO_LEDGER_ENTRIES),
  };
}

function saveDemoState(state: StoredDemoState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function resolvePreferredPrimaryBroker(activeUser?: User | null): BrokerName {
  const raw = activeUser?.user_metadata?.primary_broker;
  if (
    typeof raw === "string" &&
    BROKER_ORDER.includes(raw as BrokerName)
  ) {
    return raw as BrokerName;
  }
  return "Groww";
}

async function ensureSupabaseBrokers(
  activeUserId: string,
  preferredPrimary: BrokerName = "Groww",
): Promise<BrokerAccount[]> {
  if (!supabase) return [];

  let { data: brokerRows, error: brokerErr } = await supabase
    .from("broker_accounts")
    .select("*")
    .eq("user_id", activeUserId);

  if (brokerErr) throw brokerErr;

  const existingNames = new Set(
    (brokerRows ?? []).map((b) => b.broker_name as BrokerName),
  );
  const missingBrokers = BROKER_ORDER.filter(
    (name) => !existingNames.has(name),
  ).map((broker_name) => ({
    user_id: activeUserId,
    broker_name,
    is_primary: broker_name === preferredPrimary,
    initial_capital: 0,
    margin_utilized: 0,
  }));

  if (missingBrokers.length > 0) {
    const { error: upsertErr } = await supabase
      .from("broker_accounts")
      .upsert(missingBrokers, {
        onConflict: "user_id,broker_name",
        ignoreDuplicates: true,
      });

    if (upsertErr) throw upsertErr;

    const { data: reloadedBrokers, error: reloadErr } = await supabase
      .from("broker_accounts")
      .select("*")
      .eq("user_id", activeUserId);

    if (reloadErr) throw reloadErr;
    brokerRows = reloadedBrokers ?? [];
  }

  // If signup metadata specifies a non-Groww primary broker and no trades exist yet,
  // align is_primary cleanly even if the DB signup trigger pre-seeded Groww as primary.
  const rows = (brokerRows ?? []) as BrokerAccount[];
  const currentPrimary = rows.find((b) => b.is_primary);
  if (
    preferredPrimary !== "Groww" &&
    currentPrimary &&
    currentPrimary.broker_name !== preferredPrimary
  ) {
    const { count: entryCount } = await supabase
      .from("ledger_entries")
      .select("id", { count: "exact", head: true })
      .eq("user_id", activeUserId);

    if ((entryCount ?? 0) === 0) {
      await supabase
        .from("broker_accounts")
        .update({ is_primary: false })
        .eq("user_id", activeUserId)
        .eq("is_primary", true);

      await supabase
        .from("broker_accounts")
        .update({ is_primary: true })
        .eq("user_id", activeUserId)
        .eq("broker_name", preferredPrimary);

      const { data: syncedBrokers } = await supabase
        .from("broker_accounts")
        .select("*")
        .eq("user_id", activeUserId);
      if (syncedBrokers) {
        brokerRows = syncedBrokers;
      }
    }
  }

  return normalizeBrokerRows((brokerRows ?? []) as BrokerAccount[]);
}

export interface NewEntryInput {
  broker_id: string;
  entry_date: string;
  entry_type: EntryType;
  segment: string | null;
  gross_amount: number;
  charges: number;
  margin_used?: number;
  strategy?: string | null;
  mistake_tag?: string | null;
  is_expiry_day?: boolean;
  chart_image?: string | null;
  tax_breakdown?: TaxBreakdown | null;
  notes: string;
  tags: string[];
  external_ref?: string | null;
}

export interface BrokerSnapshotInput {
  brokerName?: BrokerName;
  date: string;
  availableCash: number | null;
  marginUsed: number | null;
  todayRealizedPnl: number | null;
  charges: number;
  segment: SegmentType;
  strategy?: string | null;
  mistake_tag?: string | null;
  is_expiry_day?: boolean;
  notes?: string;
  syncBalanceToCashPlusMargin: boolean;
}

export type GrowwSnapshotInput = BrokerSnapshotInput;

export function useTradeLedger() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [passwordRecoveryMode, setPasswordRecoveryMode] = useState<boolean>(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const rawHash = window.location.hash.startsWith("#")
        ? window.location.hash.slice(1)
        : window.location.hash;
      const hashParams = new URLSearchParams(
        rawHash.includes("?") ? rawHash.slice(rawHash.indexOf("?") + 1) : rawHash,
      );
      return (
        searchParams.get("type") === "recovery" ||
        hashParams.get("type") === "recovery"
      );
    } catch {
      return false;
    }
  });
  const [dataLoading, setDataLoading] = useState<boolean>(false);

  // Isolated Real Desk state (Supabase-backed only — never seeded with fake trades)
  const [realBrokers, setRealBrokers] = useState<BrokerAccount[]>([]);
  const [realEntries, setRealEntries] = useState<LedgerEntry[]>([]);

  // Isolated Demo Preview state (LocalStorage / in-memory sample data only)
  const [demoBrokers, setDemoBrokers] = useState<BrokerAccount[]>(
    () => loadDemoState().brokers,
  );
  const [demoEntries, setDemoEntries] = useState<LedgerEntry[]>(
    () => loadDemoState().entries,
  );

  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>("REAL");
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [offlineQueueCount, setOfflineQueueCount] = useState<number>(0);

  const [statusBanner, setStatusBanner] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);

  const inFlightFetchRef = useRef<Promise<void> | null>(null);
  const lastFetchedUserIdRef = useRef<string | null>(null);

  const isDemoMode = workspaceMode === "DEMO" || !user;
  const brokers = workspaceMode === "REAL" && user ? realBrokers : demoBrokers;
  const entries = workspaceMode === "REAL" && user ? realEntries : demoEntries;

  const notify = useCallback(
    (type: "success" | "error" | "info", message: string) => {
      setStatusBanner({ type, message });
    },
    [],
  );

  // Persist only Demo Preview state to LocalStorage
  useEffect(() => {
    saveDemoState({ brokers: demoBrokers, entries: demoEntries });
  }, [demoBrokers, demoEntries]);

  const fetchSupabaseData = useCallback(
    async (activeUser: User, force = false) => {
      if (!supabase) return;
      if (
        !force &&
        inFlightFetchRef.current &&
        lastFetchedUserIdRef.current === activeUser.id
      ) {
        return inFlightFetchRef.current;
      }

      lastFetchedUserIdRef.current = activeUser.id;

      const task = (async () => {
        setDataLoading(true);
        try {
          const normalizedBrokers = await ensureSupabaseBrokers(
            activeUser.id,
            resolvePreferredPrimaryBroker(activeUser),
          );

          const { data: ledgerRows, error: ledgerErr } = await supabase
            .from("ledger_entries")
            .select("*")
            .eq("user_id", activeUser.id)
            .order("entry_date", { ascending: true })
            .order("created_at", { ascending: true });

          if (ledgerErr) throw ledgerErr;

          setRealBrokers(normalizedBrokers);
          setRealEntries(
            normalizeEntryRows((ledgerRows ?? []) as LedgerEntry[]),
          );
        } catch (err) {
          console.error("Failed to load Supabase ledger data:", err);
          notify(
            "error",
            formatSupabaseError(err, "Failed to load Supabase ledger data."),
          );
        } finally {
          setDataLoading(false);
          inFlightFetchRef.current = null;
        }
      })();

      inFlightFetchRef.current = task;
      return task;
    },
    [notify],
  );

  // Initialize Supabase Auth listener — always land logged-in users on My Real Desk
  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      setWorkspaceMode("DEMO");
      return;
    }

    let mounted = true;
    const deferredTimers: number[] = [];

    const scheduleDeferred = (fn: () => void) => {
      const id = window.setTimeout(() => {
        if (!mounted) return;
        fn();
      }, 0);
      deferredTimers.push(id);
    };

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        const sessionUser = data.session?.user ?? null;
        setUser(sessionUser);
        setAuthLoading(false);
        if (sessionUser) {
          setWorkspaceMode("REAL");
          scheduleDeferred(() => {
            fetchSupabaseData(sessionUser);
          });
        }
      })
      .catch((err) => {
        if (!mounted) return;
        console.error("Failed to read initial Supabase auth session:", err);
        setAuthLoading(false);
      });

    // IMPORTANT: Never await Supabase auth/DB calls synchronously inside onAuthStateChange
    // to avoid client initialization deadlocks during signInWithPassword / token exchange.
    const { data: listener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (!mounted) return;
        const nextUser = session?.user ?? null;
        setUser(nextUser);
        setAuthLoading(false);

        if (event === "PASSWORD_RECOVERY") {
          setPasswordRecoveryMode(true);
        }

        if (nextUser) {
          if (event === "SIGNED_IN") {
            setWorkspaceMode("REAL");
          }
          const forceRefresh =
            event === "SIGNED_IN" || event === "USER_UPDATED";
          scheduleDeferred(() => {
            fetchSupabaseData(nextUser, forceRefresh);
          });
        } else {
          lastFetchedUserIdRef.current = null;
          setRealBrokers([]);
          setRealEntries([]);
        }
      },
    );

    return () => {
      mounted = false;
      deferredTimers.forEach((id) => window.clearTimeout(id));
      listener.subscription.unsubscribe();
    };
  }, [fetchSupabaseData]);

  const primaryBroker =
    brokers.find((b) => b.is_primary) ??
    brokers.find((b) => b.broker_name === "Groww") ??
    brokers[0];

  const computeNet = (
    entryType: EntryType,
    gross: number,
    charges: number,
  ): number => {
    if (entryType === "TRADE") return Number((gross - charges).toFixed(2));
    if (entryType === "HOLIDAY") return 0;
    return Number(Math.abs(gross).toFixed(2));
  };

  const addEntry = useCallback(
    async (input: NewEntryInput) => {
      const net_amount = computeNet(
        input.entry_type,
        input.gross_amount,
        input.charges,
      );

      const marginUsed = Number((input.margin_used ?? 0).toFixed(2));
      const strategy = input.strategy?.trim() || null;
      const mistakeTag = input.mistake_tag?.trim() || null;
      const isExpiryDay = Boolean(input.is_expiry_day);

      const inputTupleKey =
        input.tax_breakdown &&
        typeof input.tax_breakdown.qty === "number" &&
        input.tax_breakdown.qty > 0
          ? buildCanonicalTradeTupleKey({
              symbol: (input.notes ?? "").split(/\s*(?:\(|—|- Imported)/)[0].trim() || input.segment || "TRADE",
              tradeDate: input.entry_date,
              buyAvg: Number(input.tax_breakdown.buy_avg ?? 0),
              sellAvg: Number(input.tax_breakdown.sell_avg ?? 0),
              qty: Number(input.tax_breakdown.qty ?? 0),
            })
          : null;

      if (workspaceMode === "DEMO" || !supabase || !user) {
        const hasDupRef = Boolean(
          input.external_ref &&
            demoEntries.some(
              (e) =>
                e.broker_id === input.broker_id &&
                e.external_ref === input.external_ref,
            ),
        );
        const hasDupTuple = Boolean(
          inputTupleKey &&
            demoEntries.some(
              (e) =>
                e.broker_id === input.broker_id &&
                extractTupleKeyFromEntry(e) === inputTupleKey,
            ),
        );
        if (hasDupRef || hasDupTuple) {
          const dupErr = new Error(
            "Duplicate trade detected: this exact trade is already saved under this broker in Demo Preview.",
          );
          notify("info", dupErr.message);
          throw dupErr;
        }

        const created: LedgerEntry = {
          id: `demo-${crypto.randomUUID()}`,
          user_id: DEMO_USER_ID,
          broker_id: input.broker_id,
          entry_date: input.entry_date,
          entry_type: input.entry_type,
          segment: input.segment,
          gross_amount: Number(input.gross_amount.toFixed(2)),
          charges: Number(input.charges.toFixed(2)),
          net_amount,
          margin_used: marginUsed,
          strategy,
          mistake_tag: mistakeTag,
          is_expiry_day: isExpiryDay,
          chart_image: input.chart_image ?? null,
          tax_breakdown: input.tax_breakdown ?? null,
          notes: input.notes,
          tags: input.tags,
          external_ref: input.external_ref ?? null,
          created_at: new Date().toISOString(),
        };
        setDemoEntries((prev) => [...prev, created]);
        notify("success", `Logged ${input.entry_type.toLowerCase()} in Demo Preview.`);
        return created;
      }

      const isOfflineNow =
        typeof navigator !== "undefined" && navigator.onLine === false;

      if (isOfflineNow) {
        const brokerLabel =
          realBrokers.find((b) => b.id === input.broker_id)?.broker_name ??
          "Groww";
        const queued = enqueueOfflineTrade(user.id, brokerLabel, input);
        setOfflineQueueCount(loadOfflineTradeQueue(user.id).length);
        const optimistic: LedgerEntry = {
          id: queued.queueId,
          user_id: user.id,
          broker_id: input.broker_id || primaryBroker?.id || "",
          entry_date: input.entry_date,
          entry_type: input.entry_type,
          segment: input.segment,
          gross_amount: Number(input.gross_amount.toFixed(2)),
          charges: Number(input.charges.toFixed(2)),
          net_amount,
          margin_used: marginUsed,
          strategy,
          mistake_tag: mistakeTag,
          is_expiry_day: isExpiryDay,
          chart_image: input.chart_image ?? null,
          tax_breakdown: input.tax_breakdown ?? null,
          notes: input.notes,
          tags: [...input.tags, "offline-queued"],
          external_ref: queued.fingerprint,
          created_at: queued.queuedAt,
        };
        setRealEntries((prev) => [...prev, optimistic]);
        notify(
          "info",
          "Saved offline — queued to sync automatically when connectivity returns.",
        );
        return optimistic;
      }

      const { data: authData, error: authErr } = await supabase.auth.getUser();
      if (authErr || !authData.user) {
        const err = authErr ?? new Error("Active Supabase session not found.");
        throw err;
      }
      const activeUserId = authData.user.id;

      let targetBrokerId = input.broker_id;
      if (!targetBrokerId) {
        const ensured = await ensureSupabaseBrokers(activeUserId);
        setRealBrokers(ensured);
        targetBrokerId =
          ensured.find((b) => b.broker_name === "Groww")?.id ??
          ensured[0]?.id ??
          "";
      }

      if (input.external_ref || inputTupleKey) {
        if (input.external_ref) {
          const { data: dupRow, error: dupErr } = await supabase
            .from("ledger_entries")
            .select("id")
            .eq("user_id", activeUserId)
            .eq("broker_id", targetBrokerId)
            .eq("external_ref", input.external_ref)
            .maybeSingle();

          if (dupErr) throw dupErr;
          if (dupRow) {
            const dupMsg = new Error(
              "Duplicate trade detected: this exact trade is already saved under this broker in My Real Desk.",
            );
            notify("info", dupMsg.message);
            throw dupMsg;
          }
        }

        if (inputTupleKey) {
          const { data: sameDayRows, error: tupleErr } = await supabase
            .from("ledger_entries")
            .select("*")
            .eq("user_id", activeUserId)
            .eq("broker_id", targetBrokerId)
            .eq("entry_date", input.entry_date);

          if (tupleErr) throw tupleErr;
          const dupTupleRow = (sameDayRows ?? []).find(
            (row) =>
              extractTupleKeyFromEntry(row as LedgerEntry) === inputTupleKey,
          );
          if (dupTupleRow) {
            const dupMsg = new Error(
              "Duplicate trade detected: this exact (symbol, date, buy avg, sell avg, qty) trade already exists for this broker in My Real Desk.",
            );
            notify("info", dupMsg.message);
            throw dupMsg;
          }
        }
      }

      const fullPayload = {
        user_id: activeUserId,
        broker_id: targetBrokerId,
        entry_date: input.entry_date,
        entry_type: input.entry_type,
        segment: input.segment,
        gross_amount: Number(input.gross_amount.toFixed(2)),
        charges: Number(input.charges.toFixed(2)),
        net_amount,
        margin_used: marginUsed,
        strategy,
        mistake_tag: mistakeTag,
        is_expiry_day: isExpiryDay,
        chart_image: input.chart_image ?? null,
        tax_breakdown: input.tax_breakdown ?? null,
        notes: input.notes,
        tags: input.tags,
        external_ref: input.external_ref ?? null,
      };

      let { data, error } = await supabase
        .from("ledger_entries")
        .insert(fullPayload)
        .select()
        .single();

      if (error && isMissingColumnError(error)) {
        const fallbackRes = await supabase
          .from("ledger_entries")
          .insert({
            user_id: activeUserId,
            broker_id: targetBrokerId,
            entry_date: input.entry_date,
            entry_type: input.entry_type,
            segment: input.segment,
            gross_amount: Number(input.gross_amount.toFixed(2)),
            charges: Number(input.charges.toFixed(2)),
            net_amount,
            notes: input.notes,
            tags: encodeMetaTags(
              input.tags,
              marginUsed,
              strategy,
              mistakeTag,
              isExpiryDay,
            ),
            external_ref: input.external_ref ?? null,
          })
          .select()
          .single();
        data = fallbackRes.data;
        error = fallbackRes.error;
      }

      if (error) {
        notify("error", formatSupabaseError(error, "Failed to save entry."));
        throw error;
      }

      const row = normalizeEntryRows([data as LedgerEntry])[0];
      setRealEntries((prev) => [...prev, row]);
      notify("success", `Saved ${input.entry_type.toLowerCase()} to My Real Desk.`);
      return row;
    },
    [workspaceMode, user, demoEntries, notify],
  );

  const updateEntry = useCallback(
    async (id: string, input: NewEntryInput) => {
      const net_amount = computeNet(
        input.entry_type,
        input.gross_amount,
        input.charges,
      );

      const marginUsed = Number((input.margin_used ?? 0).toFixed(2));
      const strategy = input.strategy?.trim() || null;
      const mistakeTag = input.mistake_tag?.trim() || null;
      const isExpiryDay = Boolean(input.is_expiry_day);

      if (workspaceMode === "DEMO" || !supabase || !user) {
        setDemoEntries((prev) =>
          prev.map((e) =>
            e.id === id
              ? {
                  ...e,
                  broker_id: input.broker_id,
                  entry_date: input.entry_date,
                  entry_type: input.entry_type,
                  segment: input.segment,
                  gross_amount: Number(input.gross_amount.toFixed(2)),
                  charges: Number(input.charges.toFixed(2)),
                  net_amount,
                  margin_used: marginUsed,
                  strategy,
                  mistake_tag: mistakeTag,
                  is_expiry_day: isExpiryDay,
                  chart_image:
                    input.chart_image !== undefined
                      ? input.chart_image
                      : e.chart_image ?? null,
                  tax_breakdown: input.tax_breakdown ?? e.tax_breakdown ?? null,
                  notes: input.notes,
                  tags: input.tags,
                }
              : e,
          ),
        );
        notify("success", "Updated Demo Preview entry.");
        return;
      }

      let { data, error } = await supabase
        .from("ledger_entries")
        .update({
          broker_id: input.broker_id,
          entry_date: input.entry_date,
          entry_type: input.entry_type,
          segment: input.segment,
          gross_amount: Number(input.gross_amount.toFixed(2)),
          charges: Number(input.charges.toFixed(2)),
          net_amount,
          margin_used: marginUsed,
          strategy,
          mistake_tag: mistakeTag,
          is_expiry_day: isExpiryDay,
          chart_image: input.chart_image ?? null,
          tax_breakdown: input.tax_breakdown ?? null,
          notes: input.notes,
          tags: input.tags,
        })
        .eq("id", id)
        .eq("user_id", user.id)
        .select()
        .single();

      if (error && isMissingColumnError(error)) {
        const fallbackRes = await supabase
          .from("ledger_entries")
          .update({
            broker_id: input.broker_id,
            entry_date: input.entry_date,
            entry_type: input.entry_type,
            segment: input.segment,
            gross_amount: Number(input.gross_amount.toFixed(2)),
            charges: Number(input.charges.toFixed(2)),
            net_amount,
            notes: input.notes,
            tags: encodeMetaTags(
              input.tags,
              marginUsed,
              strategy,
              mistakeTag,
              isExpiryDay,
            ),
          })
          .eq("id", id)
          .eq("user_id", user.id)
          .select()
          .single();
        data = fallbackRes.data;
        error = fallbackRes.error;
      }

      if (error) {
        notify("error", formatSupabaseError(error, "Failed to update entry."));
        throw error;
      }

      const updatedRow = normalizeEntryRows([data as LedgerEntry])[0];
      setRealEntries((prev) => prev.map((e) => (e.id === id ? updatedRow : e)));
      notify("success", "Updated entry in My Real Desk.");
    },
    [workspaceMode, user, notify],
  );

  const deleteEntry = useCallback(
    async (id: string) => {
      if (workspaceMode === "DEMO" || !supabase || !user) {
        setDemoEntries((prev) => prev.filter((e) => e.id !== id));
        notify("info", "Deleted Demo Preview entry.");
        return;
      }

      const { error } = await supabase
        .from("ledger_entries")
        .delete()
        .eq("id", id)
        .eq("user_id", user.id);

      if (error) {
        notify("error", formatSupabaseError(error, "Failed to delete entry."));
        throw error;
      }

      setRealEntries((prev) => prev.filter((e) => e.id !== id));
      notify("info", "Deleted entry from My Real Desk.");
    },
    [workspaceMode, user, notify],
  );

  const toggleHoliday = useCallback(
    async (date: string, holidayName: string) => {
      const existing = entries.find(
        (e) => e.entry_date === date && e.entry_type === "HOLIDAY",
      );

      if (existing) {
        await deleteEntry(existing.id);
        return;
      }

      if (!primaryBroker) return;
      await addEntry({
        broker_id: primaryBroker.id,
        entry_date: date,
        entry_type: "HOLIDAY",
        segment: null,
        gross_amount: 0,
        charges: 0,
        notes: holidayName.trim() || "NSE/BSE Market Holiday",
        tags: ["nse-holiday"],
      });
    },
    [entries, deleteEntry, addEntry, primaryBroker],
  );

  const bulkImportEntries = useCallback(
    async (rows: ParsedImportRow[]) => {
      const nonDuplicates = rows.filter((r) => !r.isDuplicate);
      if (nonDuplicates.length === 0) {
        notify("info", "All parsed rows already exist in your ledger.");
        return 0;
      }

      const brokerByName = new Map<BrokerName, string>(
        brokers.map((b) => [b.broker_name, b.id]),
      );

      if (workspaceMode === "DEMO" || !supabase || !user) {
        const existingDemoTuples = new Set<string>();
        const existingDemoRefs = new Set<string>();
        for (const e of demoEntries) {
          if (e.external_ref) existingDemoRefs.add(`${e.broker_id}|${e.external_ref}`);
          const tk = extractTupleKeyFromEntry(e);
          if (tk) existingDemoTuples.add(`${e.broker_id}|${tk}`);
        }

        const dedupedDemoRows = nonDuplicates.filter((r) => {
          const targetBrokerId =
            brokerByName.get(r.broker_name) ?? primaryBroker?.id ?? "";
          if (
            r.external_ref &&
            existingDemoRefs.has(`${targetBrokerId}|${r.external_ref}`)
          ) {
            return false;
          }
        const tupleKey = `${targetBrokerId}|${buildCanonicalTradeTupleKey({
          symbol: r.symbol ?? r.notes ?? r.segment,
          tradeDate: r.entry_date,
          buyAvg: r.buy_avg ?? 0,
          sellAvg: r.sell_avg ?? 0,
          qty: r.quantity ?? 0,
          grossPnl: r.gross_amount,
        })}`;
        if (existingDemoTuples.has(tupleKey)) return false;
        existingDemoTuples.add(tupleKey);
        if (r.external_ref) existingDemoRefs.add(`${targetBrokerId}|${r.external_ref}`);
        return true;
        });

        if (dedupedDemoRows.length === 0) {
          notify("info", "All parsed rows already exist in Demo Preview.");
          return 0;
        }

        const created: LedgerEntry[] = dedupedDemoRows.map((r) => ({
          id: `demo-${crypto.randomUUID()}`,
          user_id: DEMO_USER_ID,
          broker_id:
            brokerByName.get(r.broker_name) ?? primaryBroker?.id ?? "",
          entry_date: r.entry_date,
          entry_type: r.entry_type,
          segment: r.segment,
          gross_amount: Number(r.gross_amount.toFixed(2)),
          charges: Number(Math.abs(r.charges).toFixed(2)),
          net_amount: Number(r.net_amount.toFixed(2)),
          margin_used: Number((r.margin_used ?? 0).toFixed(2)),
          strategy: r.strategy?.trim() || null,
          mistake_tag: r.mistake_tag?.trim() || null,
          is_expiry_day: Boolean(r.is_expiry_day),
          tax_breakdown: r.tax_breakdown ?? null,
          notes: r.notes,
          tags: Array.isArray(r.tags) ? r.tags : [],
          external_ref: r.external_ref,
          created_at: new Date().toISOString(),
        }));
        setDemoEntries((prev) => [...prev, ...created]);
        const skippedCount = Math.max(0, rows.length - created.length);
        notify(
          "success",
          `Imported ${created.length} trade(s), skipped ${skippedCount} duplicate(s) in Demo Preview.`,
        );
        return created.length;
      }

      // Verify active Supabase session user & ensure broker_accounts (incl. Groww) exist
      const { data: authData, error: authErr } = await supabase.auth.getUser();
      if (authErr || !authData.user) {
        const err = authErr ?? new Error("Active Supabase session not found.");
        console.error("Supabase auth.getUser error during bulkImport:", err);
        throw err;
      }
      const activeUserId = authData.user.id;

      const ensuredBrokers = await ensureSupabaseBrokers(
        activeUserId,
        resolvePreferredPrimaryBroker(authData.user),
      );
      setRealBrokers(ensuredBrokers);
      const liveBrokerByName = new Map<BrokerName, string>(
        ensuredBrokers.map((b) => [b.broker_name, b.id]),
      );
      const growwFallbackId =
        liveBrokerByName.get("Groww") ?? ensuredBrokers[0]?.id;

      if (!growwFallbackId) {
        throw new Error("Could not locate or create Groww broker account.");
      }

      const { data: existingRefRows, error: refErr } = await supabase
        .from("ledger_entries")
        .select(
          "broker_id, external_ref, entry_date, entry_type, segment, gross_amount, notes, tax_breakdown",
        )
        .eq("user_id", activeUserId);

      if (refErr) {
        console.error("Supabase existing refs check error:", refErr);
        throw refErr;
      }

      const existingRefSet = new Set<string>();
      const existingTupleSet = new Set<string>();
      for (const e of existingRefRows ?? []) {
        if (e.external_ref) existingRefSet.add(`${e.broker_id}|${e.external_ref}`);
        const tk = extractTupleKeyFromEntry(e as LedgerEntry);
        if (tk) existingTupleSet.add(`${e.broker_id}|${tk}`);
      }
      const batchRefSet = new Set<string>();
      const batchTupleSet = new Set<string>();

      const validRows = nonDuplicates.filter((r) => {
        const targetBrokerId =
          liveBrokerByName.get(r.broker_name) ?? growwFallbackId;
        const refKey = r.external_ref
          ? `${targetBrokerId}|${r.external_ref}`
          : null;
        if (refKey && (existingRefSet.has(refKey) || batchRefSet.has(refKey))) {
          return false;
        }
        const tupleKey = `${targetBrokerId}|${buildCanonicalTradeTupleKey({
          symbol: r.symbol ?? r.notes ?? r.segment,
          tradeDate: r.entry_date,
          buyAvg: r.buy_avg ?? 0,
          sellAvg: r.sell_avg ?? 0,
          qty: r.quantity ?? 0,
          grossPnl: r.gross_amount,
        })}`;
        if (
          existingTupleSet.has(tupleKey) ||
          batchTupleSet.has(tupleKey)
        ) {
          return false;
        }
        if (refKey) batchRefSet.add(refKey);
        batchTupleSet.add(tupleKey);
        return true;
      });

      if (validRows.length === 0) {
        notify("info", "All parsed rows already exist in My Real Desk.");
        return 0;
      }

      const payload = validRows.map((r) => {
        const targetBrokerId =
          liveBrokerByName.get(r.broker_name) ?? growwFallbackId;
        return {
          user_id: activeUserId,
          broker_id: targetBrokerId,
          entry_date: r.entry_date,
          entry_type: r.entry_type,
          segment: r.segment ?? null,
          gross_amount: Number(r.gross_amount.toFixed(2)),
          charges: Number(Math.abs(r.charges).toFixed(2)),
          net_amount: Number(r.net_amount.toFixed(2)),
          margin_used: Number((r.margin_used ?? 0).toFixed(2)),
          strategy: r.strategy?.trim() || null,
          mistake_tag: r.mistake_tag?.trim() || null,
          is_expiry_day: Boolean(r.is_expiry_day),
          tax_breakdown: r.tax_breakdown ?? null,
          notes: r.notes || null,
          tags: Array.isArray(r.tags) ? r.tags : [],
          external_ref: r.external_ref || null,
        };
      });

      let { data, error } = await supabase
        .from("ledger_entries")
        .insert(payload)
        .select();

      if (error && isMissingColumnError(error)) {
        const fallbackPayload = validRows.map((r) => {
          const targetBrokerId =
            liveBrokerByName.get(r.broker_name) ?? growwFallbackId;
          const m = Number((r.margin_used ?? 0).toFixed(2));
          const s = r.strategy?.trim() || null;
          const mt = r.mistake_tag?.trim() || null;
          const ex = Boolean(r.is_expiry_day);
          return {
            user_id: activeUserId,
            broker_id: targetBrokerId,
            entry_date: r.entry_date,
            entry_type: r.entry_type,
            segment: r.segment ?? null,
            gross_amount: Number(r.gross_amount.toFixed(2)),
            charges: Number(Math.abs(r.charges).toFixed(2)),
            net_amount: Number(r.net_amount.toFixed(2)),
            notes: r.notes || null,
            tags: encodeMetaTags(
              Array.isArray(r.tags) ? r.tags : [],
              m,
              s,
              mt,
              ex,
            ),
            external_ref: r.external_ref || null,
          };
        });
        const fallbackRes = await supabase
          .from("ledger_entries")
          .insert(fallbackPayload)
          .select();
        data = fallbackRes.data;
        error = fallbackRes.error;
      }

      if (error) {
        console.error("Supabase ledger_entries bulk insert error:", error);
        notify("error", formatSupabaseError(error, "Bulk import failed."));
        throw error;
      }

      const inserted = normalizeEntryRows((data ?? []) as LedgerEntry[]);
      setRealEntries((prev) => [...prev, ...inserted]);
      const skippedCount = Math.max(0, rows.length - inserted.length);
      notify(
        "success",
        `Imported ${inserted.length} trade(s), skipped ${skippedCount} duplicate(s) to My Real Desk.`,
      );
      return inserted.length;
    },
    [brokers, primaryBroker, workspaceMode, user, notify],
  );

  const updateBrokerMargin = useCallback(
    async (brokerId: string, marginUtilized: number) => {
      const cleanVal = Math.max(0, Number(marginUtilized.toFixed(2)));
      if (workspaceMode === "DEMO" || !supabase || !user) {
        setDemoBrokers((prev) =>
          prev.map((b) =>
            b.id === brokerId ? { ...b, margin_utilized: cleanVal } : b,
          ),
        );
        notify("success", "Updated margin utilized in Demo Preview.");
        return;
      }

      const { error } = await supabase
        .from("broker_accounts")
        .update({ margin_utilized: cleanVal })
        .eq("id", brokerId)
        .eq("user_id", user.id);

      if (error) {
        notify("error", formatSupabaseError(error, "Failed to update margin."));
        throw error;
      }
      setRealBrokers((prev) =>
        prev.map((b) =>
          b.id === brokerId ? { ...b, margin_utilized: cleanVal } : b,
        ),
      );
      notify("success", "Updated margin utilized in My Real Desk.");
    },
    [workspaceMode, user, notify],
  );

  const saveBrokerSnapshot = useCallback(
    async (input: BrokerSnapshotInput) => {
      const targetBrokerName: BrokerName = input.brokerName ?? "Groww";
      const brokerSlug = targetBrokerName.toLowerCase().replace(/\s+/g, "_");
      const brokerTag = `${targetBrokerName.toLowerCase().replace(/\s+/g, "-")}-snapshot`;

      let liveBrokers = brokers;
      if (workspaceMode === "REAL" && supabase && user) {
        liveBrokers = await ensureSupabaseBrokers(
          user.id,
          resolvePreferredPrimaryBroker(user),
        );
        setRealBrokers(liveBrokers);
      }

      const targetBroker =
        liveBrokers.find((b) => b.broker_name === targetBrokerName) ??
        primaryBroker;
      if (!targetBroker) return;

      let nextEntries = [...entries];

      if (
        input.todayRealizedPnl !== null &&
        (input.todayRealizedPnl !== 0 || input.charges > 0)
      ) {
        const created = await addEntry({
          broker_id: targetBroker.id,
          entry_date: input.date,
          entry_type: "TRADE",
          segment: input.segment,
          gross_amount: input.todayRealizedPnl,
          charges: Math.max(0, input.charges),
          margin_used: input.marginUsed ?? 0,
          strategy: input.strategy?.trim() || null,
          mistake_tag: input.mistake_tag?.trim() || null,
          is_expiry_day: Boolean(input.is_expiry_day),
          notes:
            input.notes?.trim() ||
            `${targetBrokerName} Daily Snapshot (${input.segment})`,
          tags: [brokerTag],
          external_ref: `${brokerSlug}_snapshot_${input.date}_${Date.now()}`,
        });
        if (created) {
          nextEntries = [...nextEntries, created];
        }
      }

      const nextMargin =
        input.marginUsed !== null
          ? Math.max(0, Number(input.marginUsed.toFixed(2)))
          : targetBroker.margin_utilized;

      let nextInitialCapital = targetBroker.initial_capital;
      if (input.syncBalanceToCashPlusMargin && input.availableCash !== null) {
        const targetTotalBalance = Math.max(
          0,
          input.availableCash + nextMargin,
        );
        const brokerEntries = nextEntries.filter(
          (e) => e.broker_id === targetBroker.id,
        );
        let deposits = 0;
        let withdrawals = 0;
        let netPnl = 0;
        for (const e of brokerEntries) {
          if (e.entry_type === "DEPOSIT") deposits += Math.abs(e.net_amount);
          else if (e.entry_type === "WITHDRAWAL")
            withdrawals += Math.abs(e.net_amount);
          else if (e.entry_type === "TRADE") netPnl += e.net_amount;
        }
        nextInitialCapital = Number(
          Math.max(
            0,
            targetTotalBalance - (deposits - withdrawals) - netPnl,
          ).toFixed(2),
        );
      }

      if (workspaceMode === "DEMO" || !supabase || !user) {
        setDemoBrokers((prev) =>
          prev.map((b) =>
            b.id === targetBroker.id
              ? {
                  ...b,
                  margin_utilized: nextMargin,
                  initial_capital: nextInitialCapital,
                }
              : b,
          ),
        );
      } else {
        const { error } = await supabase
          .from("broker_accounts")
          .update({
            margin_utilized: nextMargin,
            initial_capital: nextInitialCapital,
          })
          .eq("id", targetBroker.id)
          .eq("user_id", user.id);

        if (error) {
          notify(
            "error",
            formatSupabaseError(
              error,
              `Failed to update ${targetBrokerName} balance.`,
            ),
          );
          throw error;
        }

        setRealBrokers((prev) =>
          prev.map((b) =>
            b.id === targetBroker.id
              ? {
                  ...b,
                  margin_utilized: nextMargin,
                  initial_capital: nextInitialCapital,
                }
              : b,
          ),
        );
      }

      notify("success", `${targetBrokerName} snapshot saved to desk.`);
    },
    [
      brokers,
      primaryBroker,
      entries,
      addEntry,
      workspaceMode,
      user,
      notify,
    ],
  );

  const syncBrokerBalance = useCallback(
    async (brokerName: BrokerName, targetTotalBalance: number) => {
      const targetBroker = brokers.find((b) => b.broker_name === brokerName);
      if (!targetBroker) return;

      const brokerEntries = entries.filter(
        (e) => e.broker_id === targetBroker.id,
      );
      let deposits = 0;
      let withdrawals = 0;
      let netPnl = 0;
      for (const e of brokerEntries) {
        if (e.entry_type === "DEPOSIT") deposits += Math.abs(e.net_amount);
        else if (e.entry_type === "WITHDRAWAL")
          withdrawals += Math.abs(e.net_amount);
        else if (e.entry_type === "TRADE") netPnl += e.net_amount;
      }

      const nextInitialCapital = Number(
        Math.max(
          0,
          targetTotalBalance - (deposits - withdrawals) - netPnl,
        ).toFixed(2),
      );

      if (workspaceMode === "DEMO" || !supabase || !user) {
        setDemoBrokers((prev) =>
          prev.map((b) =>
            b.id === targetBroker.id
              ? { ...b, initial_capital: nextInitialCapital }
              : b,
          ),
        );
        return;
      }

      const { error } = await supabase
        .from("broker_accounts")
        .update({ initial_capital: nextInitialCapital })
        .eq("id", targetBroker.id)
        .eq("user_id", user.id);
      if (error) throw error;

      setRealBrokers((prev) =>
        prev.map((b) =>
          b.id === targetBroker.id
            ? { ...b, initial_capital: nextInitialCapital }
            : b,
        ),
      );
    },
    [brokers, entries, workspaceMode, user],
  );

  const restoreBackupJSON = useCallback(
    async (rawJson: string, mode: "merge" | "replace") => {
      const parsed = JSON.parse(rawJson) as {
        entries?: LedgerEntry[];
        brokers?: BrokerAccount[];
      };
      if (!Array.isArray(parsed.entries)) {
        throw new Error("Invalid backup file: missing 'entries' array.");
      }

      if (workspaceMode === "DEMO" || !supabase || !user) {
        if (mode === "replace") {
          setDemoEntries(normalizeEntryRows(parsed.entries));
          if (Array.isArray(parsed.brokers) && parsed.brokers.length > 0) {
            setDemoBrokers(normalizeBrokerRows(parsed.brokers));
          }
          notify(
            "success",
            `Restored ${parsed.entries.length} entries to Demo Preview.`,
          );
          return;
        }
        const existingIds = new Set(demoEntries.map((e) => e.id));
        const toAdd = normalizeEntryRows(
          parsed.entries.filter((e) => !existingIds.has(e.id)),
        );
        setDemoEntries((prev) => [...prev, ...toAdd]);
        notify("success", `Merged ${toAdd.length} entries into Demo Preview.`);
        return;
      }

      const sourceBrokerNameById = new Map<string, BrokerName>();
      for (const b of parsed.brokers ?? []) {
        sourceBrokerNameById.set(b.id, b.broker_name);
      }

      const ensuredBrokers = await ensureSupabaseBrokers(
        user.id,
        resolvePreferredPrimaryBroker(user),
      );
      const targetBrokerIdByName = new Map<BrokerName, string>(
        ensuredBrokers.map((b) => [b.broker_name, b.id]),
      );
      const fallbackBrokerId =
        targetBrokerIdByName.get("Groww") ?? ensuredBrokers[0]?.id ?? "";

      if (mode === "replace") {
        await supabase.from("ledger_entries").delete().eq("user_id", user.id);
      }

      const { data: existingRefs } = await supabase
        .from("ledger_entries")
        .select("broker_id, external_ref")
        .eq("user_id", user.id)
        .not("external_ref", "is", null);

      const seenRestoreRefs = new Set(
        (existingRefs ?? []).map((r) => `${r.broker_id}|${r.external_ref}`),
      );

      const payload = parsed.entries
        .map((e) => {
          const bName = sourceBrokerNameById.get(e.broker_id) ?? "Groww";
          const targetBrokerId =
            targetBrokerIdByName.get(bName) ?? fallbackBrokerId;
          const ref = e.external_ref ?? `restore_${e.id}`;
          const key = `${targetBrokerId}|${ref}`;
          if (seenRestoreRefs.has(key)) return null;
          seenRestoreRefs.add(key);

          return {
            user_id: user.id,
            broker_id: targetBrokerId,
            entry_date: e.entry_date,
            entry_type: e.entry_type,
            segment: e.segment,
            gross_amount: Number(e.gross_amount),
            charges: Number(e.charges),
            net_amount: Number(e.net_amount),
            notes: e.notes,
            tags: Array.isArray(e.tags) ? e.tags : [],
            external_ref: ref,
          };
        })
        .filter((row): row is NonNullable<typeof row> => row !== null);

      if (payload.length > 0) {
        const { error } = await supabase.from("ledger_entries").insert(payload);
        if (error) {
          console.error("Supabase restoreBackupJSON error:", error);
          throw error;
        }
      }

      await fetchSupabaseData(user, true);
      notify("success", `Restored ${payload.length} entries to My Real Desk.`);
    },
    [
      workspaceMode,
      user,
      demoEntries,
      notify,
      fetchSupabaseData,
    ],
  );

  const resetDemoData = useCallback(() => {
    const freshBrokers = normalizeBrokerRows(DEMO_BROKERS);
    const freshEntries = normalizeEntryRows(DEMO_LEDGER_ENTRIES);
    setDemoBrokers(freshBrokers);
    setDemoEntries(freshEntries);
    saveDemoState({ brokers: freshBrokers, entries: freshEntries });
    notify("info", "Demo Preview dataset reset to defaults.");
  }, [notify]);

  const resetAllDeskData = useCallback(async () => {
    if (workspaceMode === "DEMO" || !supabase || !user) {
      const zeroBrokers = normalizeBrokerRows(DEMO_BROKERS).map((b) => ({
        ...b,
        initial_capital: 0,
        margin_utilized: 0,
      }));
      setDemoBrokers(zeroBrokers);
      setDemoEntries([]);
      saveDemoState({ brokers: zeroBrokers, entries: [] });
      clearOfflineTradeQueue(null);
      setOfflineQueueCount(0);
      notify("info", "Demo desk cleared to ₹0.00.");
      return;
    }

    const { error: rpcErr } = await supabase.rpc("delete_my_desk_data");
    if (rpcErr) {
      // Fallback under owner RLS if hardening_migration.sql has not been applied
      const { error: delErr } = await supabase
        .from("ledger_entries")
        .delete()
        .eq("user_id", user.id);
      if (delErr) throw delErr;

      await supabase
        .from("broker_accounts")
        .update({ initial_capital: 0, margin_utilized: 0 })
        .eq("user_id", user.id);
    }

    clearOfflineTradeQueue(user.id);
    setOfflineQueueCount(0);
    setRealEntries([]);
    await fetchSupabaseData(user, true);
    notify("info", "Cleared your Real Desk entries and reset broker balances.");
  }, [workspaceMode, user, notify, fetchSupabaseData]);

  const syncOfflineQueueNow = useCallback(async () => {
    if (!supabase || !user || workspaceMode !== "REAL") return 0;
    if (typeof navigator !== "undefined" && !navigator.onLine) return 0;

    const queued = loadOfflineTradeQueue(user.id);
    setOfflineQueueCount(queued.length);
    if (queued.length === 0) return 0;

    let synced = 0;
    for (const item of queued) {
      try {
        await addEntry(item.input);
        removeOfflineQueueItem(user.id, item.queueId);
        setRealEntries((prev) => prev.filter((e) => e.id !== item.queueId));
        synced += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (msg.toLowerCase().includes("duplicate trade detected")) {
          removeOfflineQueueItem(user.id, item.queueId);
          setRealEntries((prev) => prev.filter((e) => e.id !== item.queueId));
        }
      }
    }

    setOfflineQueueCount(loadOfflineTradeQueue(user.id).length);
    if (synced > 0) {
      notify("success", `Synced ${synced} offline queued trade(s) to Supabase.`);
    }
    return synced;
  }, [supabase, user, workspaceMode, addEntry, notify]);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void syncOfflineQueueNow();
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [syncOfflineQueueNow]);

  useEffect(() => {
    const uid = workspaceMode === "REAL" ? user?.id : null;
    const queued = loadOfflineTradeQueue(uid);
    setOfflineQueueCount(queued.length);
    if (workspaceMode === "REAL" && user && isOnline && queued.length > 0) {
      void syncOfflineQueueNow();
    }
  }, [workspaceMode, user, isOnline, syncOfflineQueueNow]);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setRealBrokers([]);
    setRealEntries([]);
    setWorkspaceMode("DEMO");
    notify("info", "Signed out.");
  }, [notify]);

  return {
    user,
    isDemoMode,
    workspaceMode,
    setWorkspaceMode,
    authLoading,
    passwordRecoveryMode,
    clearPasswordRecovery: () => setPasswordRecoveryMode(false),
    dataLoading,
    isOnline,
    offlineQueueCount,
    syncOfflineQueueNow,
    brokers,
    primaryBroker,
    entries,
    statusBanner,
    clearBanner: () => setStatusBanner(null),
    notify,
    addEntry,
    updateEntry,
    deleteEntry,
    toggleHoliday,
    bulkImportEntries,
    updateBrokerMargin,
    syncBrokerBalance,
    saveBrokerSnapshot,
    saveGrowwSnapshot: saveBrokerSnapshot,
    restoreBackupJSON,
    resetDemoData,
    resetAllDeskData,
    signOut,
  };
}
