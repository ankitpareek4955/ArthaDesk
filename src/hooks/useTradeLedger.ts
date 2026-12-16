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
} from "../types/trading";
import { sortBrokersGrowwFirst } from "../utils/ledgerAnalytics";

const STORAGE_KEY = "tradeledger_in_demo_v1";

interface StoredDemoState {
  brokers: BrokerAccount[];
  entries: LedgerEntry[];
}

async function ensureSupabaseBrokers(
  activeUserId: string,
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
    is_primary: broker_name === "Groww",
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

  return normalizeBrokerRows((brokerRows ?? []) as BrokerAccount[]);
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

function normalizeEntryRows(rows: LedgerEntry[]): LedgerEntry[] {
  return rows.map((e) => ({
    ...e,
    gross_amount: Number(e.gross_amount ?? 0),
    charges: Number(e.charges ?? 0),
    net_amount: Number(e.net_amount ?? 0),
    tags: Array.isArray(e.tags) ? e.tags : [],
  }));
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

export interface NewEntryInput {
  broker_id: string;
  entry_date: string;
  entry_type: EntryType;
  segment: string | null;
  gross_amount: number;
  charges: number;
  notes: string;
  tags: string[];
  external_ref?: string | null;
}

export interface GrowwSnapshotInput {
  date: string;
  availableCash: number | null;
  marginUsed: number | null;
  todayRealizedPnl: number | null;
  charges: number;
  segment: SegmentType;
  notes?: string;
  syncBalanceToCashPlusMargin: boolean;
}

export function useTradeLedger() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(isSupabaseConfigured);
  const [dataLoading, setDataLoading] = useState<boolean>(false);
  const [brokers, setBrokers] = useState<BrokerAccount[]>(() =>
    loadDemoState().brokers,
  );
  const [entries, setEntries] = useState<LedgerEntry[]>(() =>
    loadDemoState().entries,
  );
  const [statusBanner, setStatusBanner] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);

  const inFlightFetchRef = useRef<Promise<void> | null>(null);
  const lastFetchedUserIdRef = useRef<string | null>(null);

  const isDemoMode = !user;

  const notify = useCallback(
    (type: "success" | "error" | "info", message: string) => {
      setStatusBanner({ type, message });
    },
    [],
  );

  useEffect(() => {
    if (isDemoMode) {
      saveDemoState({ brokers, entries });
    }
  }, [isDemoMode, brokers, entries]);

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
          const normalizedBrokers = await ensureSupabaseBrokers(activeUser.id);

          const { data: ledgerRows, error: ledgerErr } = await supabase
            .from("ledger_entries")
            .select("*")
            .eq("user_id", activeUser.id)
            .order("entry_date", { ascending: true })
            .order("created_at", { ascending: true });

          if (ledgerErr) throw ledgerErr;

          setBrokers(normalizedBrokers);
          setEntries(normalizeEntryRows((ledgerRows ?? []) as LedgerEntry[]));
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

  // Initialize Supabase Auth listener
  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const sessionUser = data.session?.user ?? null;
      setUser(sessionUser);
      setAuthLoading(false);
      if (sessionUser) {
        fetchSupabaseData(sessionUser);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (event, session) => {
        const nextUser = session?.user ?? null;
        setUser(nextUser);
        if (nextUser) {
          if (event === "SIGNED_IN" || event === "USER_UPDATED") {
            fetchSupabaseData(nextUser, true);
          } else {
            fetchSupabaseData(nextUser);
          }
        } else {
          lastFetchedUserIdRef.current = null;
          const demo = loadDemoState();
          setBrokers(demo.brokers);
          setEntries(demo.entries);
        }
      },
    );

    return () => {
      mounted = false;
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

      if (isDemoMode || !supabase || !user) {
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
          notes: input.notes,
          tags: input.tags,
          external_ref: input.external_ref ?? null,
          created_at: new Date().toISOString(),
        };
        setEntries((prev) => [...prev, created]);
        notify("success", `Logged ${input.entry_type.toLowerCase()} entry.`);
        return created;
      }

      const { data, error } = await supabase
        .from("ledger_entries")
        .insert({
          user_id: user.id,
          broker_id: input.broker_id,
          entry_date: input.entry_date,
          entry_type: input.entry_type,
          segment: input.segment,
          gross_amount: Number(input.gross_amount.toFixed(2)),
          charges: Number(input.charges.toFixed(2)),
          net_amount,
          notes: input.notes,
          tags: input.tags,
          external_ref: input.external_ref ?? null,
        })
        .select()
        .single();

      if (error) {
        notify("error", formatSupabaseError(error, "Failed to save entry."));
        throw error;
      }

      const row = normalizeEntryRows([data as LedgerEntry])[0];
      setEntries((prev) => [...prev, row]);
      notify("success", `Saved ${input.entry_type.toLowerCase()} to Supabase.`);
      return row;
    },
    [isDemoMode, user, notify],
  );

  const updateEntry = useCallback(
    async (id: string, input: NewEntryInput) => {
      const net_amount = computeNet(
        input.entry_type,
        input.gross_amount,
        input.charges,
      );

      if (isDemoMode || !supabase || !user) {
        setEntries((prev) =>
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
                  notes: input.notes,
                  tags: input.tags,
                }
              : e,
          ),
        );
        notify("success", "Updated ledger entry.");
        return;
      }

      const { data, error } = await supabase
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
          tags: input.tags,
        })
        .eq("id", id)
        .eq("user_id", user.id)
        .select()
        .single();

      if (error) {
        notify("error", formatSupabaseError(error, "Failed to update entry."));
        throw error;
      }

      const updatedRow = normalizeEntryRows([data as LedgerEntry])[0];
      setEntries((prev) => prev.map((e) => (e.id === id ? updatedRow : e)));
      notify("success", "Updated entry in Supabase.");
    },
    [isDemoMode, user, notify],
  );

  const deleteEntry = useCallback(
    async (id: string) => {
      if (isDemoMode || !supabase || !user) {
        setEntries((prev) => prev.filter((e) => e.id !== id));
        notify("info", "Deleted ledger entry.");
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

      setEntries((prev) => prev.filter((e) => e.id !== id));
      notify("info", "Deleted entry from Supabase.");
    },
    [isDemoMode, user, notify],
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

      if (isDemoMode || !supabase || !user) {
        const created: LedgerEntry[] = nonDuplicates.map((r) => ({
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
          notes: r.notes,
          tags: Array.isArray(r.tags) ? r.tags : [],
          external_ref: r.external_ref,
          created_at: new Date().toISOString(),
        }));
        setEntries((prev) => [...prev, ...created]);
        notify(
          "success",
          `Imported ${created.length} trade(s) into local ledger.`,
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

      const ensuredBrokers = await ensureSupabaseBrokers(activeUserId);
      setBrokers(ensuredBrokers);
      const liveBrokerByName = new Map<BrokerName, string>(
        ensuredBrokers.map((b) => [b.broker_name, b.id]),
      );
      const growwFallbackId =
        liveBrokerByName.get("Groww") ?? ensuredBrokers[0]?.id;

      if (!growwFallbackId) {
        throw new Error("Could not locate or create Groww broker account.");
      }

      // Fetch existing external_ref values to deduplicate cleanly without hitting partial index ON CONFLICT
      const { data: existingRefRows, error: refErr } = await supabase
        .from("ledger_entries")
        .select("broker_id, external_ref")
        .eq("user_id", activeUserId)
        .not("external_ref", "is", null);

      if (refErr) {
        console.error("Supabase existing refs check error:", refErr);
        throw refErr;
      }

      const existingRefSet = new Set(
        (existingRefRows ?? []).map(
          (e) => `${e.broker_id}|${e.external_ref}`,
        ),
      );
      const batchRefSet = new Set<string>();

      // Build strict schema-matching rows (no UI-only fields)
      const payload = nonDuplicates
        .map((r) => {
          const targetBrokerId =
            liveBrokerByName.get(r.broker_name) ?? growwFallbackId;
          const refKey = r.external_ref
            ? `${targetBrokerId}|${r.external_ref}`
            : null;
          if (refKey && (existingRefSet.has(refKey) || batchRefSet.has(refKey))) {
            return null;
          }
          if (refKey) batchRefSet.add(refKey);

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
            tags: Array.isArray(r.tags) ? r.tags : [],
            external_ref: r.external_ref || null,
          };
        })
        .filter((row): row is NonNullable<typeof row> => row !== null);

      if (payload.length === 0) {
        notify("info", "All parsed rows already exist in Supabase.");
        return 0;
      }

      const { data, error } = await supabase
        .from("ledger_entries")
        .insert(payload)
        .select();

      if (error) {
        console.error("Supabase ledger_entries bulk insert error:", error);
        notify("error", formatSupabaseError(error, "Bulk import failed."));
        throw error;
      }

      const inserted = normalizeEntryRows((data ?? []) as LedgerEntry[]);
      setEntries((prev) => [...prev, ...inserted]);
      notify(
        "success",
        `Imported ${inserted.length} new trade(s) to Supabase.`,
      );
      return inserted.length;
    },
    [brokers, primaryBroker, isDemoMode, user, notify],
  );

  const updateBrokerMargin = useCallback(
    async (brokerId: string, marginUtilized: number) => {
      const cleanVal = Math.max(0, Number(marginUtilized.toFixed(2)));
      if (isDemoMode || !supabase || !user) {
        setBrokers((prev) =>
          prev.map((b) =>
            b.id === brokerId ? { ...b, margin_utilized: cleanVal } : b,
          ),
        );
        notify("success", "Updated margin utilized.");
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
      setBrokers((prev) =>
        prev.map((b) =>
          b.id === brokerId ? { ...b, margin_utilized: cleanVal } : b,
        ),
      );
      notify("success", "Updated margin utilized in Supabase.");
    },
    [isDemoMode, user, notify],
  );

  /**
   * 100% Free 10-Second Groww Snapshot Sync:
   * - Logs today's realized P&L + charges (if provided) under Groww
   * - Updates Groww margin_utilized
   * - Optionally syncs Groww initial_capital so Groww Balance = Available Cash + Margin Used
   */
  const saveGrowwSnapshot = useCallback(
    async (input: GrowwSnapshotInput) => {
      const groww =
        brokers.find((b) => b.broker_name === "Groww") ?? primaryBroker;
      if (!groww) return;

      let nextEntries = [...entries];

      // 1. Log today's realized P&L trade if provided
      if (
        input.todayRealizedPnl !== null &&
        (input.todayRealizedPnl !== 0 || input.charges > 0)
      ) {
        const created = await addEntry({
          broker_id: groww.id,
          entry_date: input.date,
          entry_type: "TRADE",
          segment: input.segment,
          gross_amount: input.todayRealizedPnl,
          charges: Math.max(0, input.charges),
          notes: input.notes?.trim() || `Groww Daily Snapshot (${input.segment})`,
          tags: ["groww-snapshot"],
          external_ref: `groww_snapshot_${input.date}_${Date.now()}`,
        });
        if (created) {
          nextEntries = [...nextEntries, created];
        }
      }

      // 2. Compute updated margin_utilized and optional initial_capital sync
      const nextMargin =
        input.marginUsed !== null
          ? Math.max(0, Number(input.marginUsed.toFixed(2)))
          : groww.margin_utilized;

      let nextInitialCapital = groww.initial_capital;
      if (input.syncBalanceToCashPlusMargin && input.availableCash !== null) {
        const targetTotalBalance = Math.max(
          0,
          input.availableCash + nextMargin,
        );
        const growwEntries = nextEntries.filter((e) => e.broker_id === groww.id);
        let deposits = 0;
        let withdrawals = 0;
        let netPnl = 0;
        for (const e of growwEntries) {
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

      if (isDemoMode || !supabase || !user) {
        setBrokers((prev) =>
          prev.map((b) =>
            b.id === groww.id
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
          .eq("id", groww.id)
          .eq("user_id", user.id);

        if (error) {
          notify(
            "error",
            formatSupabaseError(error, "Failed to update Groww balance."),
          );
          throw error;
        }

        setBrokers((prev) =>
          prev.map((b) =>
            b.id === groww.id
              ? {
                  ...b,
                  margin_utilized: nextMargin,
                  initial_capital: nextInitialCapital,
                }
              : b,
          ),
        );
      }

      notify("success", "Groww snapshot synced to desk.");
    },
    [brokers, primaryBroker, entries, addEntry, isDemoMode, user, notify],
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

      if (isDemoMode || !supabase || !user) {
        if (mode === "replace") {
          setEntries(normalizeEntryRows(parsed.entries));
          if (Array.isArray(parsed.brokers) && parsed.brokers.length > 0) {
            setBrokers(normalizeBrokerRows(parsed.brokers));
          }
          notify(
            "success",
            `Restored ${parsed.entries.length} entries from JSON backup.`,
          );
          return;
        }
        const existingIds = new Set(entries.map((e) => e.id));
        const toAdd = normalizeEntryRows(
          parsed.entries.filter((e) => !existingIds.has(e.id)),
        );
        setEntries((prev) => [...prev, ...toAdd]);
        notify("success", `Merged ${toAdd.length} new entries from backup.`);
        return;
      }

      const sourceBrokerNameById = new Map<string, BrokerName>();
      for (const b of parsed.brokers ?? []) {
        sourceBrokerNameById.set(b.id, b.broker_name);
      }
      const ensuredBrokers = await ensureSupabaseBrokers(user.id);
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
      notify("success", `Restored ${payload.length} entries to Supabase.`);
    },
    [
      isDemoMode,
      user,
      brokers,
      entries,
      primaryBroker,
      notify,
      fetchSupabaseData,
    ],
  );

  const resetDemoData = useCallback(() => {
    const freshBrokers = normalizeBrokerRows(DEMO_BROKERS);
    const freshEntries = normalizeEntryRows(DEMO_LEDGER_ENTRIES);
    setBrokers(freshBrokers);
    setEntries(freshEntries);
    saveDemoState({ brokers: freshBrokers, entries: freshEntries });
    notify("info", "Demo dataset reset to defaults.");
  }, [notify]);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    notify("info", "Signed out. Switched back to Guest Demo Mode.");
  }, [notify]);

  return {
    user,
    isDemoMode,
    authLoading,
    dataLoading,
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
    saveGrowwSnapshot,
    restoreBackupJSON,
    resetDemoData,
    signOut,
  };
}
