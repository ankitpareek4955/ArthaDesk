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
  verifyHmacSha256Hex,
} from "./_helpers.js";

interface VerifyPaymentRequestBody {
  razorpay_order_id?: string;
  razorpay_payment_id?: string;
  razorpay_signature?: string;
}

interface PaymentOrderRow {
  id: string;
  user_id: string;
  status: string;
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
          "Billing verification is not configured on the server yet.",
      },
      503,
    );
  }

  const auth = await validateSupabaseBearerJwt(request);
  if (!auth.ok) {
    return jsonBillingCors(request, { error: auth.error }, auth.status);
  }

  const rate = await checkEndpointRateLimit({
    bucketKey: `billing_verify:${auth.user.id}`,
    maxRequests: 25,
    windowSeconds: 60,
  });
  if (!rate.allowed) {
    return Response.json(
      {
        error: `Too many verification attempts. Wait ${rate.retryAfterSeconds}s.`,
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

  const parsed = await readBoundedJson<VerifyPaymentRequestBody>(request, 16 * 1024);
  if (!parsed.ok) {
    return jsonBillingCors(request, { error: parsed.error }, parsed.status);
  }

  const orderId = sanitizeTextInput(parsed.data.razorpay_order_id, 100);
  const paymentId = sanitizeTextInput(parsed.data.razorpay_payment_id, 100);
  const signature = sanitizeTextInput(parsed.data.razorpay_signature, 256);

  if (!orderId || !paymentId || !signature) {
    return jsonBillingCors(
      request,
      {
        error:
          "Missing razorpay_order_id, razorpay_payment_id, or razorpay_signature.",
      },
      400,
    );
  }

  try {
    const { data: orderRow, error: orderErr } = await admin
      .from("payment_orders")
      .select("id, user_id, status")
      .eq("gateway_order_id", orderId)
      .maybeSingle<PaymentOrderRow>();

    if (orderErr) {
      console.error("Verify order lookup failed:", orderErr);
      return jsonBillingCors(
        request,
        { error: "Failed to verify payment order record." },
        500,
      );
    }

    if (!orderRow) {
      return jsonBillingCors(
        request,
        { error: "Payment order not found." },
        404,
      );
    }

    if (orderRow.user_id !== auth.user.id) {
      return jsonBillingCors(
        request,
        { error: "You do not have permission to verify this payment order." },
        403,
      );
    }

    const signaturePayload = `${orderId}|${paymentId}`;
    const valid = verifyHmacSha256Hex(
      signaturePayload,
      razorpay.keySecret,
      signature,
    );
    if (!valid) {
      return jsonBillingCors(
        request,
        { error: "Payment signature mismatch." },
        400,
      );
    }

    const { data: proUntil, error: rpcErr } = await admin.rpc(
      "fulfill_payment_order",
      {
        p_gateway_order_id: orderId,
        p_gateway_payment_id: paymentId,
      },
    );

    if (rpcErr) {
      console.error("fulfill_payment_order RPC failed:", rpcErr);
      return jsonBillingCors(
        request,
        { error: "Failed to activate Pro Pass entitlement." },
        500,
      );
    }

    if (!proUntil) {
      return jsonBillingCors(
        request,
        {
          error: "This payment order was refunded and cannot be activated.",
          status: "refunded",
        },
        409,
      );
    }

    return jsonBillingCors(request, {
      status: "paid",
      proUntil: String(proUntil),
    });
  } catch (err) {
    console.error("POST /api/billing/verify error:", err);
    return jsonBillingCors(
      request,
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error verifying payment.",
      },
      500,
    );
  }
}
