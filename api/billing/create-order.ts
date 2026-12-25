import {
  checkEndpointRateLimit,
  getServerAdminSupabase,
  readBoundedJson,
  sanitizeTextInput,
  validateSupabaseBearerJwt,
} from "../_security.js";
import {
  billingCorsHeaders,
  getRazorpayCredentials,
  jsonBillingCors,
} from "./_helpers.js";

interface CreateOrderRequestBody {
  planCode?: string;
}

interface BillingPlanRow {
  code: string;
  name: string;
  amount_paise: number;
  currency: string;
  duration_days: number;
  active: boolean;
}

interface RazorpayOrderResponse {
  id?: string;
  amount?: number;
  currency?: string;
  error?: {
    description?: string;
    code?: string;
  };
}

export async function OPTIONS(request: Request) {
  return new Response(null, {
    status: 204,
    headers: billingCorsHeaders(request),
  });
}

export async function POST(request: Request) {
  const razorpay = getRazorpayCredentials();
  const admin = getServerAdminSupabase();
  if (!razorpay || !admin) {
    return jsonBillingCors(
      request,
      {
        error:
          "Billing service is not configured on the server yet (Razorpay / Supabase credentials missing).",
      },
      503,
    );
  }

  const auth = await validateSupabaseBearerJwt(request);
  if (!auth.ok) {
    return jsonBillingCors(request, { error: auth.error }, auth.status);
  }

  const rate = await checkEndpointRateLimit({
    bucketKey: `billing_order:${auth.user.id}`,
    maxRequests: 15,
    windowSeconds: 60,
  });
  if (!rate.allowed) {
    return Response.json(
      {
        error: `Too many order attempts. Please wait ${rate.retryAfterSeconds}s and retry.`,
        retryAfterSeconds: rate.retryAfterSeconds,
      },
      {
        status: 429,
        headers: {
          ...billingCorsHeaders(request),
          "Retry-After": String(rate.retryAfterSeconds),
        },
      },
    );
  }

  const parsed = await readBoundedJson<CreateOrderRequestBody>(request, 16 * 1024);
  if (!parsed.ok) {
    return jsonBillingCors(request, { error: parsed.error }, parsed.status);
  }

  const planCode = sanitizeTextInput(parsed.data.planCode, 40);
  if (!planCode) {
    return jsonBillingCors(request, { error: "Missing planCode." }, 400);
  }

  try {
    const { data: plan, error: planErr } = await admin
      .from("billing_plans")
      .select("code, name, amount_paise, currency, duration_days, active")
      .eq("code", planCode)
      .eq("active", true)
      .maybeSingle<BillingPlanRow>();

    if (planErr) {
      console.error("Failed to fetch billing_plans:", planErr);
      return jsonBillingCors(
        request,
        { error: "Unable to verify plan catalog on server." },
        500,
      );
    }

    if (!plan) {
      return jsonBillingCors(
        request,
        { error: "Selected billing plan is invalid or no longer active." },
        400,
      );
    }

    const amountPaise = Number(plan.amount_paise);
    const currency = plan.currency || "INR";
    const receipt = `ad_${auth.user.id.replace(/-/g, "").slice(0, 12)}_${Date.now().toString(36)}`.slice(
      0,
      40,
    );

    const basicAuth = Buffer.from(
      `${razorpay.keyId}:${razorpay.keySecret}`,
      "utf8",
    ).toString("base64");

    const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${basicAuth}`,
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency,
        receipt,
        notes: {
          user_id: auth.user.id,
          plan_code: plan.code,
        },
      }),
    });

    const rzpJson = (await rzpRes.json().catch(() => ({}))) as RazorpayOrderResponse;
    if (!rzpRes.ok || !rzpJson.id) {
      console.error("Razorpay order creation failed:", rzpRes.status, rzpJson);
      return jsonBillingCors(
        request,
        {
          error:
            rzpJson.error?.description ||
            "Razorpay order creation failed. Please try again.",
        },
        502,
      );
    }

    const { error: insertErr } = await admin.from("payment_orders").insert({
      user_id: auth.user.id,
      plan_code: plan.code,
      gateway_order_id: rzpJson.id,
      amount_paise: amountPaise,
      currency,
      status: "created",
    });

    if (insertErr) {
      console.error("Failed to persist payment_orders:", insertErr);
      return jsonBillingCors(
        request,
        { error: "Failed to record payment order in database." },
        500,
      );
    }

    return jsonBillingCors(request, {
      orderId: rzpJson.id,
      amountPaise,
      currency,
      keyId: razorpay.keyId,
      planName: plan.name,
      durationDays: Number(plan.duration_days),
    });
  } catch (err) {
    console.error("POST /api/billing/create-order error:", err);
    return jsonBillingCors(
      request,
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error creating payment order.",
      },
      500,
    );
  }
}
