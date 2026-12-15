import { corsHeaders, jsonResponse } from "../_shared/cors.ts";
import { getAuthenticatedContext, getTodayIST } from "../_shared/supabase.ts";

interface GrowwPosition {
  trading_symbol?: string;
  symbol?: string;
  segment?: string;
  exchange?: string;
  product?: string;
  quantity?: number;
  net_quantity?: number;
  realised_pnl?: number;
  realized_pnl?: number;
  pnl?: number;
  credit_value?: number;
  debit_value?: number;
}

interface GrowwMarginPayload {
  clear_cash?: number;
  net_margin_used?: number;
  utilized_margin?: number;
  fno_margin_used?: number;
}

function classifySegment(pos: GrowwPosition): string {
  const sym = (pos.trading_symbol || pos.symbol || "").toUpperCase();
  const seg = (pos.segment || "").toUpperCase();
  const product = (pos.product || "").toUpperCase();

  if (seg.includes("FNO") || sym.includes("CE") || sym.includes("PE") || sym.includes("FUT")) {
    if (sym.includes("BANKNIFTY")) return "BANKNIFTY F&O";
    if (sym.includes("NIFTY")) return "NIFTY F&O";
    if (sym.includes("SENSEX") || sym.includes("BANKEX")) return "SENSEX F&O";
    return "Stock Options";
  }

  if (product === "MIS" || product === "INTRADAY") {
    return "Equity Intraday";
  }
  return "Equity Delivery";
}

function estimateGrowwChargesForTurnover(segment: string, turnover: number): number {
  if (turnover <= 0) return 0;
  // Flat ₹20 per executed order (approx ₹40 round-trip) + statutory levies
  const brokerage = segment === "Equity Delivery" ? Math.min(20, turnover * 0.0005) : 40;
  const sttRate = segment === "Equity Delivery" ? 0.001 : segment === "Equity Intraday" ? 0.00025 : 0.000625;
  const txnRate = segment.includes("F&O") || segment === "Stock Options" ? 0.0003503 : 0.0000325;
  const stt = turnover * sttRate;
  const exchangeTxn = turnover * txnRate;
  const sebi = turnover * 0.000001;
  const stamp = turnover * 0.00003;
  const gst = (brokerage + exchangeTxn + sebi) * 0.18;
  return Number((brokerage + stt + exchangeTxn + sebi + stamp + gst).toFixed(2));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const auth = await getAuthenticatedContext(req);
    if ("error" in auth) {
      return jsonResponse({ error: auth.error }, auth.status);
    }

    const { supabase, user } = auth;
    const growwAccessToken = Deno.env.get("GROWW_ACCESS_TOKEN");
    const growwBaseUrl = Deno.env.get("GROWW_API_BASE_URL") || "https://api.groww.in/v1";

    if (!growwAccessToken) {
      return jsonResponse(
        {
          error:
            "GROWW_ACCESS_TOKEN is not configured in Supabase Secrets. Set it via `supabase secrets set GROWW_ACCESS_TOKEN=...`.",
          code: "MISSING_GROWW_SECRET",
        },
        400,
      );
    }

    // Locate user's Groww primary broker account
    const { data: growwAccount, error: brokerErr } = await supabase
      .from("broker_accounts")
      .select("id, broker_name, is_primary")
      .eq("user_id", user.id)
      .eq("broker_name", "Groww")
      .single();

    if (brokerErr || !growwAccount) {
      return jsonResponse(
        { error: "Groww broker account not found for user." },
        404,
      );
    }

    const headers = {
      Authorization: `Bearer ${growwAccessToken}`,
      Accept: "application/json",
      "X-API-VERSION": "1.0",
    };

    // Fetch today's positions & margin details from Groww Trade API
    const [posRes, marginRes] = await Promise.all([
      fetch(`${growwBaseUrl}/positions/user`, { headers }),
      fetch(`${growwBaseUrl}/margins/detail/user`, { headers }),
    ]);

    if (!posRes.ok) {
      const detail = await posRes.text();
      return jsonResponse(
        {
          error: `Groww Trade API positions request failed (${posRes.status})`,
          detail,
        },
        502,
      );
    }

    const posJson = await posRes.json();
    const positions: GrowwPosition[] = Array.isArray(posJson?.payload)
      ? posJson.payload
      : Array.isArray(posJson?.positions)
      ? posJson.positions
      : [];

    let marginUtilized = 0;
    let availableCash = 0;
    if (marginRes.ok) {
      const marginJson = await marginRes.json();
      const m: GrowwMarginPayload = marginJson?.payload ?? marginJson ?? {};
      availableCash = Number(m.clear_cash ?? 0);
      marginUtilized = Number(m.net_margin_used ?? m.utilized_margin ?? m.fno_margin_used ?? 0);

      await supabase
        .from("broker_accounts")
        .update({ margin_utilized: marginUtilized })
        .eq("id", growwAccount.id)
        .eq("user_id", user.id);
    }

    const today = getTodayIST();

    // Aggregate realized P&L by segment so daily sync stays clean and idempotent
    const segmentMap = new Map<
      string,
      { gross: number; turnover: number; symbols: string[] }
    >();

    for (const pos of positions) {
      const realised = Number(pos.realised_pnl ?? pos.realized_pnl ?? pos.pnl ?? 0);
      const netQty = Number(pos.net_quantity ?? pos.quantity ?? 0);
      if (realised === 0 && netQty !== 0) continue; // skip open unrealized positions with 0 realized P&L
      if (realised === 0) continue;

      const segment = classifySegment(pos);
      const turnover = Math.abs(Number(pos.credit_value ?? 0)) + Math.abs(Number(pos.debit_value ?? 0));
      const sym = pos.trading_symbol || pos.symbol || segment;

      const bucket = segmentMap.get(segment) ?? { gross: 0, turnover: 0, symbols: [] };
      bucket.gross += realised;
      bucket.turnover += turnover;
      if (!bucket.symbols.includes(sym)) bucket.symbols.push(sym);
      segmentMap.set(segment, bucket);
    }

    // Check existing entries for today with groww_sync_ prefix to avoid duplicates
    const { data: existingEntries } = await supabase
      .from("ledger_entries")
      .select("id, external_ref")
      .eq("user_id", user.id)
      .eq("broker_id", growwAccount.id)
      .eq("entry_date", today)
      .not("external_ref", "is", null);

    const existingRefs = new Set((existingEntries ?? []).map((e) => e.external_ref));
    const inserted: unknown[] = [];
    let skipped = 0;

    for (const [segment, agg] of segmentMap.entries()) {
      const externalRef = `groww_sync_${today}_${segment.replaceAll(" ", "_")}`;
      if (existingRefs.has(externalRef)) {
        skipped++;
        continue;
      }

      const charges = estimateGrowwChargesForTurnover(segment, agg.turnover);
      const gross = Number(agg.gross.toFixed(2));
      const net = Number((gross - charges).toFixed(2));

      const { data: created, error: insertErr } = await supabase
        .from("ledger_entries")
        .insert({
          user_id: user.id,
          broker_id: growwAccount.id,
          entry_date: today,
          entry_type: "TRADE",
          segment,
          gross_amount: gross,
          charges,
          net_amount: net,
          notes: `Auto-synced from Groww Trade API (${agg.symbols.slice(0, 4).join(", ")})`,
          tags: ["groww-api-sync"],
          external_ref: externalRef,
        })
        .select()
        .single();

      if (!insertErr && created) {
        inserted.push(created);
      }
    }

    return jsonResponse({
      status: "ok",
      date: today,
      positionsScanned: positions.length,
      insertedCount: inserted.length,
      skippedDuplicates: skipped,
      availableCash,
      marginUtilized,
      entries: inserted,
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Unexpected error syncing Groww" },
      500,
    );
  }
});
