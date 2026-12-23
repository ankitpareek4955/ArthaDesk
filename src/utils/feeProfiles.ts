import type { SupabaseClient } from "@supabase/supabase-js";
import {
  BROKER_ORDER,
  type BrokerFeeProfile,
  type BrokerName,
} from "../types/trading";
import { getDefaultFeeProfile } from "./growwCharges";

const storageKey = (userId?: string | null) =>
  `arthadesk_fee_profiles_${userId || "guest"}`;

export function buildDefaultFeeProfileMap(): Record<BrokerName, BrokerFeeProfile> {
  return {
    Groww: getDefaultFeeProfile("Groww"),
    Upstox: getDefaultFeeProfile("Upstox"),
    "Angel One": getDefaultFeeProfile("Angel One"),
    Zerodha: getDefaultFeeProfile("Zerodha"),
  };
}

export function loadLocalFeeProfiles(
  userId?: string | null,
): Record<BrokerName, BrokerFeeProfile> {
  const defaults = buildDefaultFeeProfileMap();
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<
      Record<BrokerName, Partial<BrokerFeeProfile>>
    >;
    for (const broker of BROKER_ORDER) {
      const p = parsed?.[broker];
      if (p) {
        defaults[broker] = {
          ...defaults[broker],
          ...p,
          broker_name: broker,
        };
      }
    }
  } catch {
    // Ignore storage limits
  }
  return defaults;
}

export function saveLocalFeeProfiles(
  profiles: Record<BrokerName, BrokerFeeProfile>,
  userId?: string | null,
): void {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(profiles));
  } catch {
    // Ignore storage limits
  }
}

export async function fetchSupabaseFeeProfiles(
  supabase: SupabaseClient | null,
  userId?: string | null,
): Promise<Record<BrokerName, BrokerFeeProfile>> {
  const local = loadLocalFeeProfiles(userId);
  if (!supabase || !userId) return local;

  try {
    const { data, error } = await supabase
      .from("broker_fee_profiles")
      .select(
        "broker_name, effective_date, brokerage_per_order, stt_rate_pct, exchange_rate_pct, sebi_rate_pct, stamp_rate_pct, gst_pct",
      )
      .eq("user_id", userId);

    if (error || !Array.isArray(data) || data.length === 0) {
      return local;
    }

    const merged = { ...local };
    for (const row of data) {
      const b = row.broker_name as BrokerName;
      if (BROKER_ORDER.includes(b)) {
        merged[b] = {
          broker_name: b,
          effective_date: String(
            row.effective_date || new Date().toISOString().slice(0, 10),
          ).slice(0, 10),
          brokerage_per_order: Number(row.brokerage_per_order ?? 20),
          stt_rate_pct: Number(row.stt_rate_pct ?? 0.075),
          exchange_rate_pct: Number(row.exchange_rate_pct ?? 0.03503),
          sebi_rate_pct: Number(row.sebi_rate_pct ?? 0.0001),
          stamp_rate_pct: Number(row.stamp_rate_pct ?? 0.0015),
          gst_pct: Number(row.gst_pct ?? 18),
        };
      }
    }
    saveLocalFeeProfiles(merged, userId);
    return merged;
  } catch {
    return local;
  }
}

export async function saveSupabaseFeeProfile(
  supabase: SupabaseClient | null,
  userId: string | undefined,
  profile: BrokerFeeProfile,
): Promise<void> {
  const current = loadLocalFeeProfiles(userId);
  current[profile.broker_name] = profile;
  saveLocalFeeProfiles(current, userId);

  if (!supabase || !userId) return;

  try {
    await supabase.from("broker_fee_profiles").upsert(
      {
        user_id: userId,
        broker_name: profile.broker_name,
        effective_date: profile.effective_date,
        brokerage_per_order: profile.brokerage_per_order,
        stt_rate_pct: profile.stt_rate_pct,
        exchange_rate_pct: profile.exchange_rate_pct,
        sebi_rate_pct: profile.sebi_rate_pct,
        stamp_rate_pct: profile.stamp_rate_pct,
        gst_pct: profile.gst_pct,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,broker_name" },
    );
  } catch {
    // Graceful fallback to localStorage if hardening_migration.sql hasn't been applied
  }
}
