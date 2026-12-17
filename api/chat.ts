// Vercel Serverless Node.js Function (Fluid Compute Web API handler)
// Handles Gemini & Groq AI chat requests securely with server-side env keys
// or user-provided keys, plus dynamic model discovery and fallback retries.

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

const RETRYABLE_STATUSES = new Set([400, 404, 429, 500, 503]);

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
];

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
  if (lower === "gemini-flash-latest") return 9800;
  if (lower === "gemini-flash-lite-latest") return 7600;
  const verMatch = lower.match(/gemini-(\d+)(?:\.(\d+))?/);
  const major = verMatch ? Number(verMatch[1]) : 0;
  const minor = verMatch && verMatch[2] ? Number(verMatch[2]) : 0;
  const verScore = major * 100 + minor * 10;
  const isLite = lower.includes("lite");
  const isFlash = lower.includes("flash");
  const stabilityBonus =
    lower.includes("exp") ||
    lower.includes("preview") ||
    lower.includes("thinking")
      ? 0
      : 40;
  if (isFlash && !isLite) return 9000 + verScore + stabilityBonus;
  if (isFlash && isLite) return 7000 + verScore + stabilityBonus;
  return 5000 + verScore + stabilityBonus;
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

async function callGeminiWithDiscovery(params: {
  apiKey: string;
  systemPrompt: string;
  history: ChatMessageInput[];
  userText: string;
  signal: AbortSignal;
}): Promise<{ reply: string; modelId: string }> {
  const { apiKey, systemPrompt, history, userText, signal } = params;
  const listRes = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models",
    {
      method: "GET",
      headers: { "x-goog-api-key": apiKey },
      signal,
    },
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
          const id = (m.name || "").replace(/^models\//, "").toLowerCase();
          return (
            id.startsWith("gemini-") &&
            !EXCLUDED_GEMINI_TERMS.some((term) => id.includes(term))
          );
        })
        .map((m) => (m.name || "").replace(/^models\//, "").trim())
        .filter(Boolean),
    ),
  )
    .sort((a, b) => scoreGeminiModel(b) - scoreGeminiModel(a))
    .slice(0, 4);

  if (candidates.length === 0) {
    throw new Error("No active Gemini text generateContent models found.");
  }

  let lastErr: unknown = null;
  for (const modelId of candidates) {
    try {
      const contents = [
        ...history.slice(-8).map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }],
        })),
        { role: "user", parts: [{ text: userText }] },
      ];
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: { temperature: 0.35, maxOutputTokens: 900 },
          }),
        },
      );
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
      if (isRetryable(err)) continue;
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Gemini call failed.");
}

async function callGroqWithDiscovery(params: {
  apiKey: string;
  systemPrompt: string;
  history: ChatMessageInput[];
  userText: string;
  signal: AbortSignal;
}): Promise<{ reply: string; modelId: string }> {
  const { apiKey, systemPrompt, history, userText, signal } = params;
  const listRes = await fetch("https://api.groq.com/openai/v1/models", {
    method: "GET",
    headers: { Authorization: `Bearer ${apiKey}` },
    signal,
  });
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
      const res = await fetch(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          signal,
          body: JSON.stringify({
            model: modelId,
            messages,
            temperature: 0.35,
            max_tokens: 900,
          }),
        },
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
      if (isRetryable(err)) continue;
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Groq call failed.");
}

function cleanEnvKey(raw?: string): string {
  return (raw || "")
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .trim();
}

export async function GET() {
  return Response.json({
    ok: true,
    service: "arthadesk-chat-api",
    hasServerGeminiKey: Boolean(cleanEnvKey(process.env.GEMINI_API_KEY)),
    hasServerGroqKey: Boolean(cleanEnvKey(process.env.GROQ_API_KEY)),
  });
}

export async function POST(request: Request) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 26000);

  try {
    const body = (await request.json()) as ChatRequestBody;
    const requestedProvider = body.provider === "groq" ? "groq" : "gemini";
    const systemPrompt = (body.systemPrompt || "").trim();
    const userText = (body.userText || "").trim();
    const history = Array.isArray(body.history) ? body.history : [];

    if (!userText || !systemPrompt) {
      return Response.json(
        { error: "Missing userText or systemPrompt." },
        { status: 400 },
      );
    }

    const clientKey = cleanEnvKey(body.apiKey);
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
      return Response.json(
        { error: "No API key configured for selected provider." },
        { status: 400 },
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

    return Response.json({
      ...result,
      provider: effectiveProvider,
    });
  } catch (err) {
    console.error("ArthaChat /api/chat error:", err);
    const status = err instanceof UpstreamHttpError ? err.status : 500;
    return Response.json(
      {
        error: err instanceof Error ? err.message : "Server chat failure.",
      },
      { status },
    );
  } finally {
    clearTimeout(timeout);
  }
}
