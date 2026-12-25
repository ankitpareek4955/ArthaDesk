import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import {
  DEFAULT_BILLING_PLANS,
  type BillingPlan,
  type PaymentOrderRecord,
  type UserEntitlement,
} from "../lib/billing";
import { formatSupabaseError, supabase } from "../lib/supabaseClient";

export function useEntitlement(user: User | null) {
  const [plans, setPlans] = useState<BillingPlan[]>(DEFAULT_BILLING_PLANS);
  const [entitlement, setEntitlement] = useState<UserEntitlement | null>(null);
  const [orders, setOrders] = useState<PaymentOrderRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const retryTimersRef = useRef<number[]>([]);

  const clearPendingTimers = () => {
    for (const id of retryTimersRef.current) {
      window.clearTimeout(id);
    }
    retryTimersRef.current = [];
  };

  useEffect(() => clearPendingTimers, []);

  const refreshEntitlement = useCallback(async () => {
    if (!supabase) {
      setPlans(DEFAULT_BILLING_PLANS);
      setEntitlement(null);
      setOrders([]);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const { data: planRows, error: planErr } = await supabase
        .from("billing_plans")
        .select("code, name, amount_paise, currency, duration_days, active")
        .eq("active", true)
        .order("amount_paise", { ascending: true });

      if (!planErr && Array.isArray(planRows) && planRows.length > 0) {
        setPlans(
          planRows.map((p) => ({
            code: String(p.code),
            name: String(p.name),
            amount_paise: Number(p.amount_paise),
            currency: String(p.currency || "INR"),
            duration_days: Number(p.duration_days),
            active: Boolean(p.active),
          })),
        );
      }

      if (!user?.id) {
        setEntitlement(null);
        setOrders([]);
        return;
      }

      const [entRes, ordRes] = await Promise.all([
        supabase
          .from("user_entitlements")
          .select("user_id, plan_code, pro_until, updated_at")
          .eq("user_id", user.id)
          .maybeSingle<UserEntitlement>(),
        supabase
          .from("payment_orders")
          .select(
            "id, plan_code, gateway_order_id, gateway_payment_id, amount_paise, currency, status, created_at, paid_at",
          )
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(15),
      ]);

      if (entRes.error) {
        // Gracefully ignore missing table errors before billing_migration.sql is applied
        const msg = entRes.error.message || "";
        if (!msg.includes("does not exist") && entRes.error.code !== "42P01") {
          setError(formatSupabaseError(entRes.error, "Failed to load Pro Pass status."));
        }
      } else {
        setEntitlement(entRes.data ?? null);
      }

      if (!ordRes.error && Array.isArray(ordRes.data)) {
        setOrders(ordRes.data as PaymentOrderRecord[]);
      }
    } catch (err) {
      setError(formatSupabaseError(err, "Unable to refresh billing status."));
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  const schedulePendingRefresh = useCallback(() => {
    clearPendingTimers();
    const t1 = window.setTimeout(() => {
      void refreshEntitlement();
    }, 3000);
    const t2 = window.setTimeout(() => {
      void refreshEntitlement();
    }, 8500);
    retryTimersRef.current = [t1, t2];
  }, [refreshEntitlement]);

  useEffect(() => {
    void refreshEntitlement();
  }, [refreshEntitlement]);

  const proUntil = entitlement?.pro_until ?? null;

  const { isProActive, daysRemaining } = useMemo(() => {
    if (!proUntil) {
      return { isProActive: false, daysRemaining: 0 };
    }
    const msLeft = new Date(proUntil).getTime() - Date.now();
    if (!Number.isFinite(msLeft) || msLeft <= 0) {
      return { isProActive: false, daysRemaining: 0 };
    }
    return {
      isProActive: true,
      daysRemaining: Math.max(1, Math.ceil(msLeft / (1000 * 60 * 60 * 24))),
    };
  }, [proUntil]);

  return {
    plans,
    entitlement,
    orders,
    proUntil,
    isProActive,
    daysRemaining,
    loading,
    error,
    refreshEntitlement,
    schedulePendingRefresh,
  };
}
