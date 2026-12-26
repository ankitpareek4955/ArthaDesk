// Shared server-side security utilities for Vercel Serverless endpoints (/api/chat, /api/proof)
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";

declare const process: {
  env: Record<string, string | undefined>;
};

export function cleanEnvValue(raw?: string): string {
  return (raw || "")
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .trim();
}

export function getServerSupabaseUrl(): string {
  const candidates = [process.env.SUPABASE_URL, process.env.VITE_SUPABASE_URL];
  for (const cand of candidates) {
    const cleaned = cleanEnvValue(cand);
    if (!cleaned) continue;
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // Try next candidate if malformed
    }
  }
  return "";
}

export function getServerAdminSupabase(): SupabaseClient | null {
  const url = getServerSupabaseUrl();
  const serviceKey = cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!url || !serviceKey) return null;
  try {
    return createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  } catch (err) {
    console.error("Failed to initialize Supabase admin client:", err);
    return null;
  }
}

export interface VerifiedJwtUser {
  id: string;
  email: string | null;
}

/**
 * Validates `Authorization: Bearer <token>` against Supabase Auth (`auth.getUser(token)`).
 */
export async function validateSupabaseBearerJwt(
  request: Request,
): Promise<
  | { ok: true; user: VerifiedJwtUser; token: string }
  | { ok: false; status: number; error: string }
> {
  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!token) {
    return {
      ok: false,
      status: 401,
      error: "Authentication required. Sign in to access this endpoint.",
    };
  }

  const supabaseUrl = getServerSupabaseUrl();
  const verifyKey = cleanEnvValue(
    process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY,
  );

  if (!supabaseUrl || !verifyKey) {
    return {
      ok: false,
      status: 500,
      error: "Server authentication environment variables are not configured.",
    };
  }

  try {
    const authClient = createClient(supabaseUrl, verifyKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data?.user?.id) {
      return {
        ok: false,
        status: 401,
        error: error?.message || "Invalid or expired Supabase session.",
      };
    }

    return {
      ok: true,
      user: {
        id: data.user.id,
        email: data.user.email ?? null,
      },
      token,
    };
  } catch (err) {
    return {
      ok: false,
      status: 401,
      error:
        err instanceof Error
          ? err.message
          : "Failed to verify authorization token.",
    };
  }
}

interface MemoryBucket {
  startedAt: number;
  count: number;
}

const memoryRateLimits = new Map<string, MemoryBucket>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Per-user / per-IP rate limiting backed by Supabase `check_api_rate_limit` RPC
 * with graceful in-memory fallback when the migration is not applied yet.
 */
export async function checkEndpointRateLimit(params: {
  bucketKey: string;
  maxRequests: number;
  windowSeconds: number;
}): Promise<RateLimitResult> {
  const { bucketKey, maxRequests, windowSeconds } = params;
  const admin = getServerAdminSupabase();

  if (admin) {
    try {
      const { data, error } = await admin.rpc("check_api_rate_limit", {
        p_bucket_key: bucketKey,
        p_max_requests: maxRequests,
        p_window_seconds: windowSeconds,
      });

      const row = Array.isArray(data) ? data[0] : data;
      if (
        !error &&
        row &&
        typeof (row as { allowed?: unknown }).allowed === "boolean"
      ) {
        const typed = row as {
          allowed: boolean;
          remaining?: number;
          retry_after_seconds?: number;
        };
        return {
          allowed: typed.allowed,
          remaining: Number(typed.remaining ?? 0),
          retryAfterSeconds: Number(typed.retry_after_seconds ?? 0),
        };
      }
    } catch {
      // Fall back silently to in-memory limiter if migration isn't applied yet
    }
  }

  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const existing = memoryRateLimits.get(bucketKey);

  if (!existing || now - existing.startedAt >= windowMs) {
    memoryRateLimits.set(bucketKey, { startedAt: now, count: 1 });
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - 1),
      retryAfterSeconds: 0,
    };
  }

  existing.count += 1;
  if (existing.count > maxRequests) {
    const elapsedSec = Math.floor((now - existing.startedAt) / 1000);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, windowSeconds - elapsedSec),
    };
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.count),
    retryAfterSeconds: 0,
  };
}

export function extractCallerIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for") || "";
  const first = fwd.split(",")[0]?.trim();
  const realIp = (request.headers.get("x-real-ip") || "").trim();
  return first || realIp || "unknown";
}

export async function readBoundedJson<T>(
  request: Request,
  maxBytes: number,
): Promise<
  | { ok: true; data: T }
  | { ok: false; status: number; error: string }
> {
  const contentLenHeader = request.headers.get("content-length");
  if (contentLenHeader) {
    const declared = Number(contentLenHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        status: 413,
        error: `Request body too large (max ${Math.round(maxBytes / 1024)} KB).`,
      };
    }
  }

  let rawText = "";
  try {
    rawText = await request.text();
  } catch {
    return { ok: false, status: 400, error: "Unable to read request body." };
  }

  const actualBytes = new TextEncoder().encode(rawText).byteLength;
  if (actualBytes > maxBytes) {
    return {
      ok: false,
      status: 413,
      error: `Request body too large (max ${Math.round(maxBytes / 1024)} KB).`,
    };
  }

  if (!rawText.trim()) {
    return { ok: false, status: 400, error: "Empty JSON body." };
  }

  try {
    const parsed = JSON.parse(rawText) as T;
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, status: 400, error: "Malformed JSON request body." };
  }
}

export function sanitizeTextInput(raw: unknown, maxLength: number): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maxLength);
}

/**
 * Checks `public.user_entitlements` using the server-side `service_role` client
 * to determine if `pro_until > now()` for the authenticated user.
 */
export async function requireProEntitlement(
  userId: string,
  featureLabel = "this feature",
): Promise<
  | { ok: true; proUntil: string }
  | { ok: false; status: number; error: string }
> {
  const admin = getServerAdminSupabase();
  if (!admin) {
    return {
      ok: false,
      status: 503,
      error: "Server entitlement check is not configured yet.",
    };
  }

  try {
    const { data, error } = await admin
      .from("user_entitlements")
      .select("pro_until")
      .eq("user_id", userId)
      .maybeSingle<{ pro_until: string }>();

    if (error) {
      console.error("user_entitlements lookup error:", error);
      return {
        ok: false,
        status: 500,
        error: "Unable to verify Pro Pass entitlement on server.",
      };
    }

    const proUntil = data?.pro_until ?? null;
    const active = Boolean(
      proUntil && new Date(proUntil).getTime() > Date.now(),
    );

    if (!active) {
      return {
        ok: false,
        status: 403,
        error: `ArthaDesk Pro Pass required for ${featureLabel}. Upgrade on Profile → Pro Pass to unlock.`,
      };
    }

    return { ok: true, proUntil: String(proUntil) };
  } catch (err) {
    console.error("requireProEntitlement exception:", err);
    return {
      ok: false,
      status: 500,
      error: "Unexpected error verifying Pro Pass entitlement.",
    };
  }
}
