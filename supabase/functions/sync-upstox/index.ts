import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { getAuthenticatedContext, getTodayIST } from "../_shared/supabase.ts";

/**
 * Modular Edge Function Stub for Upstox API v2
 * Configure UPSTOX_ACCESS_TOKEN in Supabase Secrets and implement
 * GET https://api.upstox.com/v2/portfolio/short-term-positions & /user/get-funds-and-margin
 */
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const auth = await getAuthenticatedContext(req);
  if ("error" in auth) {
    return jsonResponse({ error: auth.error }, auth.status);
  }

  const token = Deno.env.get("UPSTOX_ACCESS_TOKEN");
  if (!token) {
    return jsonResponse(
      {
        status: "stub_ready",
        broker: "Upstox",
        date: getTodayIST(),
        message:
          "Upstox API sync stub is deployed. Set UPSTOX_ACCESS_TOKEN in Supabase Secrets or import Upstox CSV from the Import modal.",
      },
      501,
    );
  }

  // Ready for live Upstox v2 fetch using Authorization: Bearer ${token}
  return jsonResponse({
    status: "configured",
    broker: "Upstox",
    date: getTodayIST(),
    insertedCount: 0,
  });
});
