import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { getAuthenticatedContext, getTodayIST } from "../_shared/supabase.ts";

/**
 * Modular Edge Function Stub for Angel One SmartAPI
 * Configure ANGELONE_API_KEY and ANGELONE_JWT_TOKEN in Supabase Secrets
 * and call https://apiconnect.angelone.in/rest/secure/angelbroking/order/v1/getPosition
 */
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const auth = await getAuthenticatedContext(req);
  if ("error" in auth) {
    return jsonResponse({ error: auth.error }, auth.status);
  }

  const apiKey = Deno.env.get("ANGELONE_API_KEY");
  const jwt = Deno.env.get("ANGELONE_JWT_TOKEN");
  if (!apiKey || !jwt) {
    return jsonResponse(
      {
        status: "stub_ready",
        broker: "Angel One",
        date: getTodayIST(),
        message:
          "Angel One SmartAPI sync stub is deployed. Set ANGELONE_API_KEY and ANGELONE_JWT_TOKEN in Supabase Secrets or import Angel One CSV.",
      },
      501,
    );
  }

  return jsonResponse({
    status: "configured",
    broker: "Angel One",
    date: getTodayIST(),
    insertedCount: 0,
  });
});
