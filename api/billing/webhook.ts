import crypto from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { getServerAdminSupabase } from "../_security.js";
import {
  getRazorpayWebhookSecret,
  verifyHmacSha256Hex,
} from "./_helpers.js";

export const config = {
  api: {
    bodyParser: false,
  },
};

const MAX_WEBHOOK_BYTES = 1024 * 1024; // 1 MB

interface RazorpayWebhookPayload {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
      };
    };
    order?: {
      entity?: {
        id?: string;
        amount?: number;
        currency?: string;
      };
    };
    refund?: {
      entity?: {
        id?: string;
        payment_id?: string;
      };
    };
  };
}

interface PaymentOrderLookup {
  id: string;
  amount_paise: number;
  currency: string;
  status: string;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(payload);
}

async function readRawBodyBuffer(
  req: IncomingMessage,
  maxBytes: number,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      throw new Error("WEBHOOK_BODY_TOO_LARGE");
    }
    chunks.push(buf);
  }

  return Buffer.concat(chunks);
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.setHeader("Allow", "POST, OPTIONS");
    res.end();
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed. Use POST." });
    return;
  }

  const webhookSecret = getRazorpayWebhookSecret();
  const admin = getServerAdminSupabase();
  if (!webhookSecret || !admin) {
    sendJson(res, 503, {
      error: "Webhook handler is not configured on the server yet.",
    });
    return;
  }

  let rawBody: Buffer;
  try {
    rawBody = await readRawBodyBuffer(req, MAX_WEBHOOK_BYTES);
  } catch (err) {
    if (err instanceof Error && err.message === "WEBHOOK_BODY_TOO_LARGE") {
      sendJson(res, 413, { error: "Webhook payload too large." });
      return;
    }
    sendJson(res, 400, { error: "Failed to read raw webhook stream." });
    return;
  }

  const sigHeaderRaw = req.headers["x-razorpay-signature"];
  const signature = Array.isArray(sigHeaderRaw)
    ? sigHeaderRaw[0] || ""
    : sigHeaderRaw || "";

  if (!verifyHmacSha256Hex(rawBody, webhookSecret, signature)) {
    sendJson(res, 401, { error: "Invalid Razorpay webhook signature." });
    return;
  }

  const payloadHash = crypto
    .createHash("sha256")
    .update(rawBody)
    .digest("hex");

  const eventIdHeaderRaw = req.headers["x-razorpay-event-id"];
  const headerEventId = (
    Array.isArray(eventIdHeaderRaw)
      ? eventIdHeaderRaw[0] || ""
      : eventIdHeaderRaw || ""
  ).trim();
  const eventId = headerEventId || payloadHash;

  let parsed: RazorpayWebhookPayload;
  try {
    parsed = JSON.parse(rawBody.toString("utf8")) as RazorpayWebhookPayload;
  } catch {
    sendJson(res, 400, { error: "Malformed webhook JSON." });
    return;
  }

  const eventType = typeof parsed.event === "string" ? parsed.event.trim() : "";
  const paymentEntity = parsed.payload?.payment?.entity;
  const orderEntity = parsed.payload?.order?.entity;
  const refundEntity = parsed.payload?.refund?.entity;

  const orderId = (
    paymentEntity?.order_id ||
    orderEntity?.id ||
    ""
  ).trim();
  const paymentId = (
    paymentEntity?.id ||
    refundEntity?.payment_id ||
    ""
  ).trim();

  try {
    if (eventType === "payment.captured" || eventType === "order.paid") {
      if (!orderId) {
        sendJson(res, 400, {
          error: "Webhook payload missing gateway order_id.",
        });
        return;
      }

      const { data: orderRow, error: orderErr } = await admin
        .from("payment_orders")
        .select("id, amount_paise, currency, status")
        .eq("gateway_order_id", orderId)
        .maybeSingle<PaymentOrderLookup>();

      if (orderErr) {
        console.error("Webhook order lookup error:", orderErr);
        sendJson(res, 500, { error: "Database lookup failed." });
        return;
      }

      if (!orderRow) {
        sendJson(res, 404, { error: "Matching payment order not found." });
        return;
      }

      const paidAmount =
        typeof paymentEntity?.amount === "number"
          ? paymentEntity.amount
          : typeof orderEntity?.amount === "number"
          ? orderEntity.amount
          : null;
      const paidCurrency = (
        paymentEntity?.currency ||
        orderEntity?.currency ||
        ""
      ).trim();

      if (paidAmount !== null && paidAmount !== Number(orderRow.amount_paise)) {
        sendJson(res, 400, {
          error: "Webhook payment amount does not match order amount.",
        });
        return;
      }

      if (
        paidCurrency &&
        paidCurrency.toUpperCase() !== String(orderRow.currency).toUpperCase()
      ) {
        sendJson(res, 400, {
          error: "Webhook payment currency does not match order currency.",
        });
        return;
      }

      const { error: rpcErr } = await admin.rpc("fulfill_payment_order", {
        p_gateway_order_id: orderId,
        p_gateway_payment_id: paymentId || null,
      });

      if (rpcErr) {
        console.error("Webhook fulfill_payment_order error:", rpcErr);
        sendJson(res, 500, { error: "Order fulfillment failed; retryable." });
        return;
      }
    } else if (eventType === "payment.failed") {
      if (orderId) {
        const { error: failErr } = await admin
          .from("payment_orders")
          .update({
            status: "failed",
            gateway_payment_id: paymentId || undefined,
          })
          .eq("gateway_order_id", orderId)
          .eq("status", "created");

        if (failErr) {
          console.error("Webhook payment.failed update error:", failErr);
          sendJson(res, 500, { error: "Failed to record failed payment." });
          return;
        }
      }
    } else if (eventType === "refund.processed") {
      if (orderId || paymentId) {
        let query = admin
          .from("payment_orders")
          .update({ status: "refunded" });

        query = orderId
          ? query.eq("gateway_order_id", orderId)
          : query.eq("gateway_payment_id", paymentId);

        const { error: refErr } = await query;
        if (refErr) {
          console.error("Webhook refund.processed update error:", refErr);
          sendJson(res, 500, { error: "Failed to record refund." });
          return;
        }
      }
    }

    const { error: logErr } = await admin
      .from("billing_webhook_events")
      .insert({
        event_id: eventId,
        event_type: eventType || "unknown",
        payload_hash: payloadHash,
      });

    if (logErr) {
      if (logErr.code === "23505") {
        sendJson(res, 200, { received: true, duplicate: true });
        return;
      }
      console.error("Webhook event log insert error:", logErr);
      sendJson(res, 500, { error: "Failed to persist webhook audit event." });
      return;
    }

    sendJson(res, 200, { received: true, duplicate: false });
  } catch (err) {
    console.error("POST /api/billing/webhook error:", err);
    sendJson(res, 500, { error: "Unexpected webhook error." });
  }
}
