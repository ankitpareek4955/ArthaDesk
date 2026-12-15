import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { getAuthenticatedContext, getTodayIST } from "../_shared/supabase.ts";

/**
 * Modular Edge Function Stub for Zerodha Kite Connect
 * Configure ZERODHA_API_KEY and ZERODHA_ACCESS_TOKEN in Supabase Secrets
 * and call https://api.kite.trade/portfolio/positions with X-Kite-Version: 3
 */
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const auth = await getAuthenticatedContext(req);
  if ("error" in auth) {
    return jsonResponse({ error: auth.error }, auth.status);
  }

  const apiKey = Deno.env.get("ZERODHA_API_KEY");
  const accessToken = Deno.env.get("ZERODHA_ACCESS_TOKEN");
  if (!apiKey || !accessToken) {
    return jsonResponse(
      {
        status: "stub_ready",
        broker: "Zerodha",
        date: getTodayIST(),
        message:
          "Zerodha Kite Connect sync stub is deployed. Set ZERODHA_API_KEY and ZERODHA_ACCESS_TOKEN in Supabase Secrets or import Zerodha Console CSV.",
      },
      501,
    );
  }

  return jsonResponse({
    status: "configured",
    broker: "Zerodha",
    date: getTodayIST(),
    insertedCount: 0,
  });
});
