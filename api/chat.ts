// Vercel Serverless Node.js Function (Fluid Compute Web API handler)
// Handles Gemini & Groq AI chat requests securely with server-side env keys
// or user-provided keys, plus dynamic model discovery and fallback retries.

import {
  checkEndpointRateLimit,
  cleanEnvValue,
  readBoundedJson,
  requireProEntitlement,
  sanitizeTextInput,
  validateSupabaseBearerJwt,
} from "./_security.js";

declare const process: {
  env: Record<string, string | undefined>;
};

interface ChatMessageInput {
  role: "user" | "assistant";
  content: string;
}

interface ChatRequestBody {
  provider?: "gemini" | "groq";
  apiKey?: string;
  systemPrompt?: string;
  history?: ChatMessageInput[];
  userText?: string;
}

const RETRYABLE_STATUSES = new Set([400, 404, 429, 500, 503, 504]);
const MODEL_LIST_TTL_MS = 10 * 60 * 1000;

interface WarmModelCache {
  keySuffix: string;
  models: string[];
  fetchedAt: number;
}

let warmGeminiCache: WarmModelCache | null = null;
let warmGroqCache: WarmModelCache | null = null;

async function fetchWithStepTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  stepLabel: string,
  parentSignal?: AbortSignal,
): Promise<Response> {
  const stepCtrl = new AbortController();
  let timedOut = false;

  const onParentAbort = () => {
    stepCtrl.abort(
      parentSignal?.reason ?? new Error(`${stepLabel} aborted by parent timeout`),
    );
  };

  if (parentSignal) {
    if (parentSignal.aborted) {
      throw new UpstreamHttpError(504, `${stepLabel} aborted before start.`);
    }
    parentSignal.addEventListener("abort", onParentAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    stepCtrl.abort(new Error(`${stepLabel} timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  try {
    return await fetch(url, { ...init, signal: stepCtrl.signal });
  } catch (err) {
    if (timedOut) {
      throw new UpstreamHttpError(
        504,
        `${stepLabel} timed out after ${Math.round(timeoutMs / 1000)}s.`,
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (parentSignal) {
      parentSignal.removeEventListener("abort", onParentAbort);
    }
  }
}

const slowGeminiCooldown = new Map<string, number>();
const SLOW_COOLDOWN_MS = 5 * 60 * 1000;

function isModelCoolingDown(modelId: string): boolean {
  const until = slowGeminiCooldown.get(modelId);
  if (!until) return false;
  if (Date.now() > until) {
    slowGeminiCooldown.delete(modelId);
    return false;
  }
  return true;
}

function markModelSlow(modelId: string): void {
  slowGeminiCooldown.set(modelId, Date.now() + SLOW_COOLDOWN_MS);
}

const EXCLUDED_GEMINI_TERMS = [
  "embedding",
  "image",
  "tts",
  "audio",
  "veo",
  "lyria",
  "robotics",
  "computer-use",
  "aqa",
  "deep-research",
  "thinking",
];

function isExcludedGeminiModel(modelId: string): boolean {
  const lower = modelId.toLowerCase();
  if (!lower.startsWith("gemini-")) return true;
  if (EXCLUDED_GEMINI_TERMS.some((term) => lower.includes(term))) return true;
  // Skip heavy Pro models so lightweight Flash / Flash-Lite models are selected
  if (/(?:^|-)pro(?:-|$)/.test(lower)) return true;
  return false;
}

const EXCLUDED_GROQ_TERMS = [
  "whisper",
  "tts",
  "playai",
  "orpheus",
  "guard",
  "safeguard",
  "embed",
  "moderation",
];

class UpstreamHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function isRetryable(err: unknown): boolean {
  if (!(err instanceof UpstreamHttpError)) return false;
  if (!RETRYABLE_STATUSES.has(err.status)) return false;
  if (err.status === 400 && /api[_ ]?key/i.test(err.message)) return false;
  return true;
}

function scoreGeminiModel(modelId: string): number {
  const lower = modelId.toLowerCase();
  const cooldownPenalty = isModelCoolingDown(modelId) ? -5000 : 0;

  if (lower === "gemini-flash-lite-latest") return 9850 + cooldownPenalty;
  if (lower === "gemini-flash-latest") return 9350 + cooldownPenalty;

  const verMatch = lower.match(/gemini-(\d+)(?:\.(\d+))?/);
  const major = verMatch ? Number(verMatch[1]) : 0;
  const minor = verMatch && verMatch[2] ? Number(verMatch[2]) : 0;
  const verScore = major * 30 + minor * 5;

  const isLite = lower.includes("lite");
  const isFlash = lower.includes("flash");
  const isPreviewOrExp =
    lower.includes("exp") ||
    lower.includes("preview") ||
    lower.includes("latest");
  const stabilityAdj = isPreviewOrExp ? -400 : 350;

  // Prefer proven fast stable Flash-Lite & 2.0/2.5 Flash over experimental/preview models
  const provenFastBonus =
    (lower.startsWith("gemini-2.5-flash-lite") ||
      lower.startsWith("gemini-2.0-flash-lite") ||
      lower.startsWith("gemini-2.0-flash") ||
      lower.startsWith("gemini-2.5-flash")) &&
      !isPreviewOrExp
      ? 350
      : 0;

  if (isLite && isFlash) {
    return 9400 + verScore + stabilityAdj + provenFastBonus + cooldownPenalty;
  }
  if (isFlash) {
    return 9000 + verScore + stabilityAdj + provenFastBonus + cooldownPenalty;
  }
  return 5000 + verScore + stabilityAdj + cooldownPenalty;
}

function scoreGroqModel(modelId: string): number {
  const lower = modelId.toLowerCase();
  let score = 500;
  if (lower.includes("llama-4")) score = 1000;
  else if (lower.includes("llama-3.3")) score = 920;
  else if (lower.includes("llama-3.1")) score = 860;
  else if (lower.includes("qwen")) score = 850;
  else if (lower.includes("deepseek")) score = 840;
  else if (lower.includes("gpt-oss")) score = 830;
  else if (lower.includes("llama-3")) score = 800;
  else if (lower.includes("compound")) score = 790;
  else if (lower.includes("gemma")) score = 760;

  if (
    lower.includes("maverick") ||
    lower.includes("scout") ||
    lower.includes("70b") ||
    lower.includes("120b")
  ) {
    score += 80;
  } else if (lower.includes("versatile")) {
    score += 70;
  } else if (lower.includes("32b") || lower.includes("20b")) {
    score += 50;
  } else if (lower.includes("instant") || lower.includes("8b")) {
    score += 40;
  }
  return score;
}

async function getGeminiCandidates(
  apiKey: string,
  signal: AbortSignal,
): Promise<string[]> {
  const keySuffix = apiKey.slice(-6);
  if (
    warmGeminiCache &&
    warmGeminiCache.keySuffix === keySuffix &&
    Date.now() - warmGeminiCache.fetchedAt < MODEL_LIST_TTL_MS
  ) {
    return warmGeminiCache.models;
  }

  const listRes = await fetchWithStepTimeout(
    "https://generativelanguage.googleapis.com/v1beta/models",
    {
      method: "GET",
      headers: { "x-goog-api-key": apiKey },
    },
    6000,
    "Gemini ListModels",
    signal,
  );
  if (!listRes.ok) {
    const body = await listRes.text().catch(() => "");
    throw new UpstreamHttpError(
      listRes.status,
      `Gemini ListModels HTTP ${listRes.status}: ${body.slice(0, 140)}`,
    );
  }
  const listJson = (await listRes.json()) as {
    models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
  };
  const candidates = Array.from(
    new Set(
      (listJson.models ?? [])
        .filter((m) => {
          if (!(m.supportedGenerationMethods ?? []).includes("generateContent")) {
            return false;
          }
          const id = (m.name || "").replace(/^models\//, "").trim();
          return id ? !isExcludedGeminiModel(id) : false;
        })
        .map((m) => (m.name || "").replace(/^models\//, "").trim())
        .filter(Boolean),
    ),
  )
    .sort((a, b) => scoreGeminiModel(b) - scoreGeminiModel(a))
    .slice(0, 6);

  if (candidates.length > 0) {
    warmGeminiCache = { keySuffix, models: candidates, fetchedAt: Date.now() };
  }
  return candidates;
}

async function sendGeminiPayload(params: {
  apiKey: string;
  modelId: string;
  systemPrompt: string;
  contents: Array<{ role: string; parts: Array<{ text: string }> }>;
  includeZeroThinking: boolean;
  signal: AbortSignal;
}): Promise<Response> {
  const {
    apiKey,
    modelId,
    systemPrompt,
    contents,
    includeZeroThinking,
    signal,
  } = params;

  const generationConfig: Record<string, unknown> = {
    temperature: 0.35,
    maxOutputTokens: 450,
  };
  if (includeZeroThinking) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  return fetchWithStepTimeout(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig,
      }),
    },
    7500,
    `Gemini (${modelId})`,
    signal,
  );
}

async function callGeminiWithDiscovery(params: {
  apiKey: string;
  systemPrompt: string;
  history: ChatMessageInput[];
  userText: string;
  signal: AbortSignal;
}): Promise<{ reply: string; modelId: string }> {
  const { apiKey, systemPrompt, history, userText, signal } = params;
  const rawCandidates = await getGeminiCandidates(apiKey, signal);
  const candidates = [...rawCandidates]
    .sort((a, b) => scoreGeminiModel(b) - scoreGeminiModel(a))
    .slice(0, 3);

  if (candidates.length === 0) {
    throw new Error("No active Gemini text generateContent models found.");
  }

  const contents = [
    ...history.slice(-6).map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    { role: "user", parts: [{ text: userText }] },
  ];

  let lastErr: unknown = null;
  for (const modelId of candidates) {
    try {
      const tryThinkingZero = !modelId.toLowerCase().includes("gemini-2.0");
      let res = await sendGeminiPayload({
        apiKey,
        modelId,
        systemPrompt,
        contents,
        includeZeroThinking: tryThinkingZero,
        signal,
      });

      // If model rejects thinkingConfig with 400, retry same model cleanly without it
      if (res.status === 400 && tryThinkingZero) {
        const body = await res.text().catch(() => "");
        if (!/api[_ ]?key/i.test(body)) {
          res = await sendGeminiPayload({
            apiKey,
            modelId,
            systemPrompt,
            contents,
            includeZeroThinking: false,
            signal,
          });
        } else {
          throw new UpstreamHttpError(
            res.status,
            `Gemini HTTP ${res.status} (${modelId}): ${body.slice(0, 140)}`,
          );
        }
      }

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new UpstreamHttpError(
          res.status,
          `Gemini HTTP ${res.status} (${modelId}): ${body.slice(0, 140)}`,
        );
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text =
        json.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? "")
          .join("")
          .trim() ?? "";
      if (!text) throw new Error(`Empty response from ${modelId}.`);
      return { reply: text, modelId };
    } catch (err) {
      lastErr = err;
      if (err instanceof UpstreamHttpError && err.status === 504) {
        markModelSlow(modelId);
      }
      if (isRetryable(err)) {
        continue;
      }
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Gemini call failed.");
}

async function getGroqCandidates(
  apiKey: string,
  signal: AbortSignal,
): Promise<string[]> {
  const keySuffix = apiKey.slice(-6);
  if (
    warmGroqCache &&
    warmGroqCache.keySuffix === keySuffix &&
    Date.now() - warmGroqCache.fetchedAt < MODEL_LIST_TTL_MS
  ) {
    return warmGroqCache.models;
  }

  const listRes = await fetchWithStepTimeout(
    "https://api.groq.com/openai/v1/models",
    {
      method: "GET",
      headers: { Authorization: `Bearer ${apiKey}` },
    },
    10000,
    "Groq ListModels",
    signal,
  );
  if (!listRes.ok) {
    const body = await listRes.text().catch(() => "");
    throw new UpstreamHttpError(
      listRes.status,
      `Groq ListModels HTTP ${listRes.status}: ${body.slice(0, 140)}`,
    );
  }
  const listJson = (await listRes.json()) as {
    data?: Array<{ id?: string; active?: boolean }>;
  };
  const candidates = Array.from(
    new Set(
      (listJson.data ?? [])
        .filter((m) => {
          if (m.active === false) return false;
          const id = (m.id || "").trim().toLowerCase();
          return (
            Boolean(id) &&
            !EXCLUDED_GROQ_TERMS.some((term) => id.includes(term))
          );
        })
        .map((m) => (m.id || "").trim()),
    ),
  )
    .sort((a, b) => scoreGroqModel(b) - scoreGroqModel(a))
    .slice(0, 4);

  if (candidates.length > 0) {
    warmGroqCache = { keySuffix, models: candidates, fetchedAt: Date.now() };
  }
  return candidates;
}

async function callGroqWithDiscovery(params: {
  apiKey: string;
  systemPrompt: string;
  history: ChatMessageInput[];
  userText: string;
  signal: AbortSignal;
}): Promise<{ reply: string; modelId: string }> {
  const { apiKey, systemPrompt, history, userText, signal } = params;
  const candidates = await getGroqCandidates(apiKey, signal);

  if (candidates.length === 0) {
    throw new Error("No active Groq text chat models found.");
  }

  let lastErr: unknown = null;
  for (const modelId of candidates) {
    try {
      const messages = [
        { role: "system", content: systemPrompt },
        ...history
          .slice(-8)
          .map((m) => ({ role: m.role, content: m.content })),
        { role: "user", content: userText },
      ];
      const res = await fetchWithStepTimeout(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: modelId,
            messages,
            temperature: 0.35,
            max_tokens: 900,
          }),
        },
        15000,
        `Groq (${modelId})`,
        signal,
      );
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new UpstreamHttpError(
          res.status,
          `Groq HTTP ${res.status} (${modelId}): ${body.slice(0, 140)}`,
        );
      }
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = json.choices?.[0]?.message?.content?.trim() ?? "";
      if (!text) throw new Error(`Empty response from ${modelId}.`);
      return { reply: text, modelId };
    } catch (err) {
      lastErr = err;
      if (isRetryable(err)) {
        warmGroqCache = null;
        continue;
      }
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Groq call failed.");
}

const CHAT_ALLOWED_ORIGINS = new Set([
  "http://localhost:5173",
  "https://localhost",
  "capacitor://localhost",
  "https://arthadesk.vercel.app",
  "https://arthadesk.in",
  "https://arthadesk.com",
]);

function chatCorsHeaders(request: Request): Record<string, string> {
  const origin = (request.headers.get("origin") || "").trim();
  const allowedOrigin = CHAT_ALLOWED_ORIGINS.has(origin)
    ? origin
    : "https://arthadesk.vercel.app";

  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    Vary: "Origin",
  };
}

function jsonChatCors(
  request: Request,
  body: unknown,
  status = 200,
): Response {
  return Response.json(body, {
    status,
    headers: chatCorsHeaders(request),
  });
}

function cleanEnvKey(raw?: string): string {
  return (raw || "")
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .trim();
}

export async function OPTIONS(request: Request) {
  return new Response(null, { status: 204, headers: chatCorsHeaders(request) });
}

export async function GET(request: Request) {
  return jsonChatCors(request, {
    ok: true,
    service: "arthadesk-chat-api",
    requiresAuth: true,
    hasServerGeminiKey: Boolean(cleanEnvValue(process.env.GEMINI_API_KEY)),
    hasServerGroqKey: Boolean(cleanEnvValue(process.env.GROQ_API_KEY)),
  });
}

export async function POST(request: Request) {
  const auth = await validateSupabaseBearerJwt(request);
  if (!auth.ok) {
    return jsonChatCors(request, { error: auth.error }, auth.status);
  }

  const proCheck = await requireProEntitlement(
    auth.user.id,
    "Cloud AI ArthaChat",
  );
  if (!proCheck.ok) {
    return jsonChatCors(
      request,
      {
        error: proCheck.error,
        code: proCheck.status === 403 ? "PRO_REQUIRED" : undefined,
      },
      proCheck.status,
    );
  }

  const rate = await checkEndpointRateLimit({
    bucketKey: `chat:${auth.user.id}`,
    maxRequests: 25,
    windowSeconds: 60,
  });
  if (!rate.allowed) {
    return Response.json(
      {
        error: `Rate limit exceeded. Wait ${rate.retryAfterSeconds}s before sending another chat message.`,
        retryAfterSeconds: rate.retryAfterSeconds,
      },
      {
        status: 429,
        headers: {
          ...chatCorsHeaders(request),
          "Retry-After": String(rate.retryAfterSeconds),
        },
      },
    );
  }

  const parsedBody = await readBoundedJson<ChatRequestBody>(request, 128 * 1024);
  if (!parsedBody.ok) {
    return jsonChatCors(
      request,
      { error: parsedBody.error },
      parsedBody.status,
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(new Error("ArthaChat server timeout after 26s")),
    26000,
  );

  try {
    const body = parsedBody.data;
    const requestedProvider = body.provider === "groq" ? "groq" : "gemini";
    const systemPrompt = sanitizeTextInput(body.systemPrompt, 16000);
    const userText = sanitizeTextInput(body.userText, 4000);
    const rawHistory = Array.isArray(body.history) ? body.history.slice(-12) : [];
    const history: ChatMessageInput[] = rawHistory
      .map((item) => ({
        role: item?.role === "assistant" ? ("assistant" as const) : ("user" as const),
        content: sanitizeTextInput(item?.content, 4000),
      }))
      .filter((item) => item.content.length > 0);

    if (!userText || !systemPrompt) {
      return jsonChatCors(
        request,
        { error: "Missing userText or systemPrompt." },
        400,
      );
    }

    const clientKey = cleanEnvKey(sanitizeTextInput(body.apiKey, 512));
    const serverGeminiKey = cleanEnvKey(process.env.GEMINI_API_KEY);
    const serverGroqKey = cleanEnvKey(process.env.GROQ_API_KEY);

    let effectiveProvider: "gemini" | "groq" = requestedProvider;
    let resolvedKey = clientKey;

    if (!resolvedKey) {
      if (requestedProvider === "groq") {
        if (serverGroqKey) {
          effectiveProvider = "groq";
          resolvedKey = serverGroqKey;
        } else if (serverGeminiKey) {
          effectiveProvider = "gemini";
          resolvedKey = serverGeminiKey;
        }
      } else {
        if (serverGeminiKey) {
          effectiveProvider = "gemini";
          resolvedKey = serverGeminiKey;
        } else if (serverGroqKey) {
          effectiveProvider = "groq";
          resolvedKey = serverGroqKey;
        }
      }
    }

    if (!resolvedKey) {
      return jsonChatCors(
        request,
        { error: "No API key configured for selected provider." },
        400,
      );
    }

    const result =
      effectiveProvider === "groq"
        ? await callGroqWithDiscovery({
          apiKey: resolvedKey,
          systemPrompt,
          history,
          userText,
          signal: controller.signal,
        })
        : await callGeminiWithDiscovery({
          apiKey: resolvedKey,
          systemPrompt,
          history,
          userText,
          signal: controller.signal,
        });

    return jsonChatCors(request, {
      ...result,
      provider: effectiveProvider,
    });
  } catch (err) {
    console.error("ArthaChat /api/chat error:", err);
    const status = err instanceof UpstreamHttpError ? err.status : 500;
    return jsonChatCors(
      request,
      {
        error: err instanceof Error ? err.message : "Server chat failure.",
      },
      status,
    );
  } finally {
    clearTimeout(timeout);
  }
}
