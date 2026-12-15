import { useCallback, useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  DEMO_BROKERS,
  DEMO_LEDGER_ENTRIES,
  DEMO_USER_ID,
} from "../data/demoData";
import { isSupabaseConfigured, supabase } from "../lib/supabaseClient";
import type {
  BrokerAccount,
  BrokerName,
  EntryType,
  LedgerEntry,
  ParsedImportRow,
} from "../types/trading";
import { getTodayIST } from "../utils/formatters";
import { sortBrokersGrowwFirst } from "../utils/ledgerAnalytics";

const STORAGE_KEY = "tradeledger_in_demo_v1";

interface StoredDemoState {
  brokers: BrokerAccount[];
  entries: LedgerEntry[];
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
          brokers: sortBrokersGrowwFirst(parsed.brokers),
          entries: parsed.entries,
        };
      }
    }
  } catch {
    // Fallback to initial seed
  }
  return {
    brokers: sortBrokersGrowwFirst(DEMO_BROKERS),
    entries: DEMO_LEDGER_ENTRIES,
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

  const isDemoMode = !user;

  const notify = useCallback(
    (type: "success" | "error" | "info", message: string) => {
      setStatusBanner({ type, message });
    },
    [],
  );

  // Persist demo state whenever in guest mode
  useEffect(() => {
    if (isDemoMode) {
      saveDemoState({ brokers, entries });
    }
  }, [isDemoMode, brokers, entries]);

  const fetchSupabaseData = useCallback(
    async (activeUser: User) => {
      if (!supabase) return;
      setDataLoading(true);
      try {
        // Ensure all 4 broker accounts exist (Groww primary)
        let { data: brokerRows, error: brokerErr } = await supabase
          .from("broker_accounts")
          .select("*")
          .eq("user_id", activeUser.id);

        if (brokerErr) throw brokerErr;

        if (!brokerRows || brokerRows.length === 0) {
          const { data: seeded, error: rpcErr } = await supabase.rpc(
            "ensure_user_brokers",
          );
          if (rpcErr) throw rpcErr;
          brokerRows = seeded ?? [];
        }

        const { data: ledgerRows, error: ledgerErr } = await supabase
          .from("ledger_entries")
          .select("*")
          .eq("user_id", activeUser.id)
          .order("entry_date", { ascending: true })
          .order("created_at", { ascending: true });

        if (ledgerErr) throw ledgerErr;

        setBrokers(sortBrokersGrowwFirst(brokerRows as BrokerAccount[]));
        setEntries(
          ((ledgerRows ?? []) as LedgerEntry[]).map((e) => ({
            ...e,
            gross_amount: Number(e.gross_amount),
            charges: Number(e.charges),
            net_amount: Number(e.net_amount),
            tags: Array.isArray(e.tags) ? e.tags : [],
          })),
        );
      } catch (err) {
        notify(
          "error",
          err instanceof Error
            ? err.message
            : "Failed to load Supabase ledger data.",
        );
      } finally {
        setDataLoading(false);
      }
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
      (_event, session) => {
        const nextUser = session?.user ?? null;
        setUser(nextUser);
        if (nextUser) {
          fetchSupabaseData(nextUser);
        } else {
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
        notify("error", error.message);
        throw error;
      }

      const row = {
        ...(data as LedgerEntry),
        gross_amount: Number(data.gross_amount),
        charges: Number(data.charges),
        net_amount: Number(data.net_amount),
      };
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
        notify("error", error.message);
        throw error;
      }

      setEntries((prev) =>
        prev.map((e) =>
          e.id === id
            ? {
                ...(data as LedgerEntry),
                gross_amount: Number(data.gross_amount),
                charges: Number(data.charges),
                net_amount: Number(data.net_amount),
              }
            : e,
        ),
      );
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
        notify("error", error.message);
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
          gross_amount: r.gross_amount,
          charges: r.charges,
          net_amount: r.net_amount,
          notes: r.notes,
          tags: r.tags,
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

      const payload = nonDuplicates.map((r) => ({
        user_id: user.id,
        broker_id: brokerByName.get(r.broker_name) ?? primaryBroker?.id ?? "",
        entry_date: r.entry_date,
        entry_type: r.entry_type,
        segment: r.segment,
        gross_amount: r.gross_amount,
        charges: r.charges,
        net_amount: r.net_amount,
        notes: r.notes,
        tags: r.tags,
        external_ref: r.external_ref,
      }));

      const { data, error } = await supabase
        .from("ledger_entries")
        .upsert(payload, {
          onConflict: "user_id,broker_id,external_ref",
          ignoreDuplicates: true,
        })
        .select();

      if (error) {
        notify("error", error.message);
        throw error;
      }

      const inserted = ((data ?? []) as LedgerEntry[]).map((e) => ({
        ...e,
        gross_amount: Number(e.gross_amount),
        charges: Number(e.charges),
        net_amount: Number(e.net_amount),
      }));

      setEntries((prev) => [...prev, ...inserted]);
      notify("success", `Imported ${inserted.length} new trade(s) to Supabase.`);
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
        notify("error", error.message);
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

  const syncGrowwToday = useCallback(async () => {
    const today = getTodayIST();

    if (isDemoMode || !supabase || !user) {
      // Guest/Demo preview of Groww API sync (idempotent per day)
      if (!primaryBroker) return;
      const demoRef = `groww_sync_${today}_NIFTY_F&O`;
      const alreadySynced = entries.some((e) => e.external_ref === demoRef);
      if (alreadySynced) {
        notify(
          "info",
          `Groww positions for ${today} are already synced (0 duplicates added).`,
        );
        return;
      }
      await addEntry({
        broker_id: primaryBroker.id,
        entry_date: today,
        entry_type: "TRADE",
        segment: "NIFTY F&O",
        gross_amount: 4250,
        charges: 138.4,
        notes: "Auto-synced from Groww Trade API (Demo simulation: NIFTY CE scalp)",
        tags: ["groww-api-sync"],
        external_ref: demoRef,
      });
      return;
    }

    const { data, error } = await supabase.functions.invoke("sync-groww", {
      body: { date: today },
    });

    if (error) {
      notify(
        "error",
        error.message ||
          "Groww Edge Function sync failed. Verify GROWW_ACCESS_TOKEN in Supabase Secrets.",
      );
      return;
    }

    await fetchSupabaseData(user);
    notify(
      "success",
      `Groww Sync complete: ${data?.insertedCount ?? 0} new position(s) logged, ${data?.skippedDuplicates ?? 0} skipped.`,
    );
  }, [isDemoMode, user, primaryBroker, entries, addEntry, notify, fetchSupabaseData]);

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
          setEntries(parsed.entries);
          if (Array.isArray(parsed.brokers) && parsed.brokers.length > 0) {
            setBrokers(sortBrokersGrowwFirst(parsed.brokers));
          }
          notify(
            "success",
            `Restored ${parsed.entries.length} entries from JSON backup.`,
          );
          return;
        }
        const existingIds = new Set(entries.map((e) => e.id));
        const toAdd = parsed.entries.filter((e) => !existingIds.has(e.id));
        setEntries((prev) => [...prev, ...toAdd]);
        notify("success", `Merged ${toAdd.length} new entries from backup.`);
        return;
      }

      // Map broker_name or old broker_id to current user's broker accounts
      const sourceBrokerNameById = new Map<string, BrokerName>();
      for (const b of parsed.brokers ?? []) {
        sourceBrokerNameById.set(b.id, b.broker_name);
      }
      const targetBrokerIdByName = new Map<BrokerName, string>(
        brokers.map((b) => [b.broker_name, b.id]),
      );

      if (mode === "replace") {
        await supabase.from("ledger_entries").delete().eq("user_id", user.id);
      }

      const payload = parsed.entries.map((e) => {
        const bName = sourceBrokerNameById.get(e.broker_id) ?? "Groww";
        const targetBrokerId =
          targetBrokerIdByName.get(bName) ?? primaryBroker?.id ?? "";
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
          external_ref: e.external_ref ?? `restore_${e.id}`,
        };
      });

      const { error } = await supabase.from("ledger_entries").upsert(payload, {
        onConflict: "user_id,broker_id,external_ref",
        ignoreDuplicates: true,
      });
      if (error) throw error;

      await fetchSupabaseData(user);
      notify("success", `Restored ${payload.length} entries to Supabase.`);
    },
    [isDemoMode, user, brokers, entries, primaryBroker, notify, fetchSupabaseData],
  );

  const resetDemoData = useCallback(() => {
    const freshBrokers = sortBrokersGrowwFirst(DEMO_BROKERS);
    setBrokers(freshBrokers);
    setEntries(DEMO_LEDGER_ENTRIES);
    saveDemoState({ brokers: freshBrokers, entries: DEMO_LEDGER_ENTRIES });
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
    syncGrowwToday,
    restoreBackupJSON,
    resetDemoData,
    signOut,
  };
}
