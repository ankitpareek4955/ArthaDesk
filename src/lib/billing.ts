import { getServerApiBase } from "../utils/nativePlatform";

export type BillingPlanCode = "pro_30d" | "pro_365d" | string;

export interface BillingPlan {
  code: BillingPlanCode;
  name: string;
  amount_paise: number;
  currency: string;
  duration_days: number;
  active: boolean;
}

export interface PaymentOrderRecord {
  id: string;
  plan_code: string;
  gateway_order_id: string;
  gateway_payment_id: string | null;
  amount_paise: number;
  currency: string;
  status: "created" | "paid" | "failed" | "refunded";
  created_at: string;
  paid_at: string | null;
}

export interface UserEntitlement {
  user_id: string;
  plan_code: string;
  pro_until: string;
  updated_at: string;
}

export const DEFAULT_BILLING_PLANS: BillingPlan[] = [
  {
    code: "pro_30d",
    name: "ArthaDesk Pro (30 Days)",
    amount_paise: 14900,
    currency: "INR",
    duration_days: 30,
    active: true,
  },
  {
    code: "pro_365d",
    name: "ArthaDesk Pro (1 Year)",
    amount_paise: 99900,
    currency: "INR",
    duration_days: 365,
    active: true,
  },
];

interface RazorpaySuccessResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayErrorEvent {
  error?: {
    code?: string;
    description?: string;
    reason?: string;
  };
}

interface RazorpayCheckoutInstance {
  open: () => void;
  on: (event: string, cb: (payload: RazorpayErrorEvent) => void) => void;
}

interface RazorpayConstructor {
  new (options: Record<string, unknown>): RazorpayCheckoutInstance;
}

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

let razorpayScriptPromise: Promise<boolean> | null = null;

/**
 * Lazy-loads Razorpay Checkout JS only when a user initiates a purchase.
 */
export function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === "undefined") {
    return Promise.resolve(false);
  }
  if (typeof window.Razorpay === "function") {
    return Promise.resolve(true);
  }
  if (razorpayScriptPromise) {
    return razorpayScriptPromise;
  }

  razorpayScriptPromise = new Promise<boolean>((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => {
      resolve(typeof window.Razorpay === "function");
    };
    script.onerror = () => {
      script.remove();
      razorpayScriptPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return razorpayScriptPromise;
}

export function getBillingApiEndpoint(path: string): string {
  const base = getServerApiBase();
  return `${base}${path}`;
}

export interface StartRazorpayCheckoutParams {
  planCode: BillingPlanCode;
  accessToken: string;
  userEmail?: string | null;
  userName?: string | null;
  onSuccess: (proUntil: string) => void;
  onPending: (message: string) => void;
  onError: (message: string) => void;
  onDismiss?: () => void;
}

interface CreateOrderApiResponse {
  orderId?: string;
  amountPaise?: number;
  currency?: string;
  keyId?: string;
  planName?: string;
  durationDays?: number;
  error?: string;
}

interface VerifyApiResponse {
  status?: string;
  proUntil?: string;
  error?: string;
}

export async function startRazorpayCheckout({
  planCode,
  accessToken,
  userEmail,
  userName,
  onSuccess,
  onPending,
  onError,
  onDismiss,
}: StartRazorpayCheckoutParams): Promise<void> {
  if (!accessToken) {
    onError("Please sign in before purchasing a Pro Pass.");
    return;
  }

  let orderData: CreateOrderApiResponse;
  try {
    const createRes = await fetch(
      getBillingApiEndpoint("/api/billing/create-order"),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ planCode }),
      },
    );

    orderData = (await createRes
      .json()
      .catch(() => ({}))) as CreateOrderApiResponse;

    if (!createRes.ok || !orderData.orderId) {
      onError(
        orderData.error ||
          `Unable to initiate Razorpay order (HTTP ${createRes.status}).`,
      );
      return;
    }
  } catch {
    onError("Network error while creating payment order. Please retry.");
    return;
  }

  const scriptLoaded = await loadRazorpayCheckoutScript();
  const RazorpayCtor = typeof window !== "undefined" ? window.Razorpay : undefined;
  if (!scriptLoaded || !RazorpayCtor) {
    onError(
      "Could not load Razorpay Checkout script. Check your internet connection or ad-blocker and try again.",
    );
    return;
  }

  const publicKeyId =
    orderData.keyId ||
    (typeof import.meta !== "undefined" &&
    typeof import.meta.env?.VITE_RAZORPAY_KEY_ID === "string"
      ? import.meta.env.VITE_RAZORPAY_KEY_ID.trim()
      : "");

  if (!publicKeyId) {
    onError("Razorpay Key ID is missing from checkout configuration.");
    return;
  }

  let handledTerminalEvent = false;

  const rzp = new RazorpayCtor({
    key: publicKeyId,
    amount: orderData.amountPaise,
    currency: orderData.currency || "INR",
    name: "ArthaDesk",
    description: orderData.planName || "ArthaDesk Pro Prepaid Pass",
    order_id: orderData.orderId,
    prefill: {
      email: userEmail || undefined,
      name: userName || undefined,
    },
    notes: {
      plan_code: planCode,
    },
    theme: {
      color: "#00B386",
    },
    modal: {
      ondismiss: () => {
        if (!handledTerminalEvent) {
          onDismiss?.();
        }
      },
    },
    handler: async (response: RazorpaySuccessResponse) => {
      handledTerminalEvent = true;
      try {
        const verifyRes = await fetch(
          getBillingApiEndpoint("/api/billing/verify"),
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            }),
          },
        );

        const verifyData = (await verifyRes
          .json()
          .catch(() => ({}))) as VerifyApiResponse;

        if (verifyRes.ok && verifyData.status === "paid" && verifyData.proUntil) {
          onSuccess(verifyData.proUntil);
          return;
        }

        if (verifyRes.status >= 500) {
          onPending(
            "Payment verification pending — refreshing your Pro Pass status in a moment.",
          );
          return;
        }

        onError(
          verifyData.error ||
            "Payment signature verification failed. Contact support if money was debited.",
        );
      } catch {
        onPending(
          "Payment verification pending due to a transient network error — refreshing in a moment.",
        );
      }
    },
  });

  rzp.on("payment.failed", (event: RazorpayErrorEvent) => {
    handledTerminalEvent = true;
    const desc =
      event?.error?.description ||
      event?.error?.reason ||
      "Payment could not be completed. No charge was captured.";
    onError(desc);
  });

  rzp.open();
}
