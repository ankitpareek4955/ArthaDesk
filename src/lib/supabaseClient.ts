import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as
  | string
  | undefined;

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    supabaseUrl.startsWith("http") &&
    !supabaseUrl.includes("your-project"),
);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "pkce",
      },
    })
  : null;

export function formatSupabaseError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (typeof err === "object" && err !== null) {
    const obj = err as {
      message?: unknown;
      details?: unknown;
      hint?: unknown;
      code?: unknown;
    };
    const msg = typeof obj.message === "string" ? obj.message.trim() : "";
    const details = typeof obj.details === "string" ? obj.details.trim() : "";
    const hint = typeof obj.hint === "string" ? obj.hint.trim() : "";
    const code = typeof obj.code === "string" ? obj.code.trim() : "";

    if (msg) {
      const parts = [msg];
      if (details) parts.push(`Details: ${details}`);
      if (hint) parts.push(`Hint: ${hint}`);
      if (code) parts.push(`[${code}]`);
      return parts.join(" · ");
    }
  }
  return fallback;
}
