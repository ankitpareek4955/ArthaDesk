import crypto from "node:crypto";
import { cleanEnvValue } from "../_security.js";

declare const process: {
  env: Record<string, string | undefined>;
};

const BILLING_ALLOWED_ORIGINS = new Set([
  "http://localhost:5173",
  "https://localhost",
  "capacitor://localhost",
  "https://arthadesk.vercel.app",
  "https://arthadesk.in",
  "https://arthadesk.com",
]);

export function billingCorsHeaders(request: Request): Record<string, string> {
  const origin = (request.headers.get("origin") || "").trim();
  const allowedOrigin = BILLING_ALLOWED_ORIGINS.has(origin)
    ? origin
    : "https://arthadesk.vercel.app";

  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    Vary: "Origin",
  };
}

export function jsonBillingCors(
  request: Request,
  body: unknown,
  status = 200,
): Response {
  return Response.json(body, {
    status,
    headers: billingCorsHeaders(request),
  });
}

export function getRazorpayCredentials(): {
  keyId: string;
  keySecret: string;
} | null {
  const keyId = cleanEnvValue(process.env.RAZORPAY_KEY_ID);
  const keySecret = cleanEnvValue(process.env.RAZORPAY_KEY_SECRET);
  if (!keyId || !keySecret) return null;
  return { keyId, keySecret };
}

export function getRazorpayWebhookSecret(): string {
  return cleanEnvValue(process.env.RAZORPAY_WEBHOOK_SECRET);
}

/**
 * Constant-time comparison of an HMAC-SHA256 signature against a lowercase hex digest.
 */
export function verifyHmacSha256Hex(
  payload: string | Buffer,
  secret: string,
  providedSignature: string,
): boolean {
  const normalizedProvided = providedSignature.trim().toLowerCase();
  if (!normalizedProvided || !secret) return false;

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("hex")
    .toLowerCase();

  const a = Buffer.from(expectedHex, "utf8");
  const b = Buffer.from(normalizedProvided, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
