import type { BrokerAccount, LedgerEntry } from "../types/trading";
import { estimateGrowwCharges } from "../utils/growwCharges";

export const DEMO_USER_ID = "00000000-0000-0000-0000-00000000d3m0";

export const DEMO_BROKERS: BrokerAccount[] = [
  {
    id: "demo-broker-groww",
    user_id: DEMO_USER_ID,
    broker_name: "Groww",
    is_primary: true,
    initial_capital: 0,
    margin_utilized: 84500,
    created_at: "2026-10-01T03:30:00.000Z",
  },
  {
    id: "demo-broker-upstox",
    user_id: DEMO_USER_ID,
    broker_name: "Upstox",
    is_primary: false,
    initial_capital: 0,
    margin_utilized: 32000,
    created_at: "2026-10-01T03:31:00.000Z",
  },
  {
    id: "demo-broker-angel",
    user_id: DEMO_USER_ID,
    broker_name: "Angel One",
    is_primary: false,
    initial_capital: 0,
    margin_utilized: 24500,
    created_at: "2026-10-01T03:32:00.000Z",
  },
  {
    id: "demo-broker-zerodha",
    user_id: DEMO_USER_ID,
    broker_name: "Zerodha",
    is_primary: false,
    initial_capital: 0,
    margin_utilized: 0,
    created_at: "2026-10-01T03:33:00.000Z",
  },
];

function mkEntry(
  id: string,
  broker_id: string,
  entry_date: string,
  entry_type: LedgerEntry["entry_type"],
  segment: string | null,
  gross_amount: number,
  charges: number,
  notes: string,
  tags: string[] = [],
  margin_used = 0,
  strategy: string | null = null,
  mistake_tag: string | null = null,
  is_expiry_day = false,
): LedgerEntry {
  const net_amount =
    entry_type === "TRADE"
      ? Number((gross_amount - charges).toFixed(2))
      : entry_type === "HOLIDAY"
      ? 0
      : Number(Math.abs(gross_amount).toFixed(2));

  const tax_breakdown =
    entry_type === "TRADE"
      ? estimateGrowwCharges({
          segment: segment || "NIFTY F&O",
          grossPnl: gross_amount,
          marginUsed: margin_used,
        })
      : null;

  return {
    id,
    user_id: DEMO_USER_ID,
    broker_id,
    entry_date,
    entry_type,
    segment,
    gross_amount,
    charges,
    net_amount,
    margin_used,
    strategy,
    mistake_tag,
    is_expiry_day,
    tax_breakdown,
    notes,
    tags,
    created_at: `${entry_date}T10:00:00.000Z`,
  };
}

export const DEMO_LEDGER_ENTRIES: LedgerEntry[] = [
  // Initial Capital Deposits across 4 Brokers (Oct 2026)
  mkEntry("d-1", "demo-broker-groww", "2026-10-01", "DEPOSIT", null, 250000, 0, "Initial F&O trading capital (UPI)", ["capital"]),
  mkEntry("d-2", "demo-broker-upstox", "2026-10-01", "DEPOSIT", null, 120000, 0, "Options selling margin allocation", ["capital"]),
  mkEntry("d-3", "demo-broker-angel", "2026-10-01", "DEPOSIT", null, 85000, 0, "Intraday & BankNifty scalping pool", ["capital"]),
  mkEntry("d-4", "demo-broker-zerodha", "2026-10-01", "DEPOSIT", null, 150000, 0, "Swing equity & positional core", ["capital"]),

  // October 2026 Holidays & Trades
  mkEntry("h-oct-2", "demo-broker-groww", "2026-10-02", "HOLIDAY", null, 0, 0, "Mahatma Gandhi Jayanti", ["nse-holiday"]),
  mkEntry("t-oct-1", "demo-broker-groww", "2026-10-05", "TRADE", "NIFTY F&O", 9450, 218.4, "NIFTY 25200 CE breakout scalp (4 lots)", ["momentum", "orb"], 42000, "ORB Breakout", "Followed Plan", false),
  mkEntry("t-oct-2", "demo-broker-zerodha", "2026-10-06", "TRADE", "Equity Delivery", 6200, 145.2, "TRENT & BEL swing exit", ["swing"], 65000, "Trend Continuation", "Followed Plan", false),
  mkEntry("t-oct-3", "demo-broker-groww", "2026-10-08", "TRADE", "BANKNIFTY F&O", -4200, 184.5, "Stopped out on false breakdown", ["sl-hit"], 35000, "Support / Resistance", "FOMO", false),
  mkEntry("t-oct-4", "demo-broker-upstox", "2026-10-12", "TRADE", "NIFTY F&O", 5800, 162.8, "Short strangle decay capture", ["theta"], 78000, "Expiry Gamma / Straddle", "Followed Plan", true),
  mkEntry("t-oct-5", "demo-broker-groww", "2026-10-15", "TRADE", "SENSEX F&O", 11300, 246.1, "Expiry hero-zero directional momentum", ["expiry"], 38000, "Expiry Gamma / Straddle", "Followed Plan", true),
  mkEntry("t-oct-6", "demo-broker-angel", "2026-10-19", "TRADE", "Equity Intraday", 3150, 112.4, "HDFCBANK VWAP reclaim", ["vwap"], 24000, "VWAP Rejection", "Early Exit", false),
  mkEntry("h-oct-20", "demo-broker-groww", "2026-10-20", "HOLIDAY", null, 0, 0, "Dussehra", ["nse-holiday"]),
  mkEntry("t-oct-7", "demo-broker-groww", "2026-10-23", "TRADE", "NIFTY F&O", 7600, 195.0, "Trend day pullback long", ["trend"], 36000, "Trend Continuation", "Followed Plan", false),
  mkEntry("t-oct-8", "demo-broker-upstox", "2026-10-28", "TRADE", "Stock Options", -2850, 134.2, "RELIANCE 3000 CE stop loss", ["earnings"], 28000, "EMA Crossover", "No Stop-Loss", false),

  // November 2026 Capital flows, Holidays & Trades
  mkEntry("d-nov-1", "demo-broker-groww", "2026-11-02", "DEPOSIT", null, 50000, 0, "Added F&O buffer for expiry scaling", ["top-up"]),
  mkEntry("t-nov-1", "demo-broker-groww", "2026-11-03", "TRADE", "NIFTY F&O", 12800, 268.5, "Opening drive call buy (6 lots)", ["orb", "high-conviction"], 48000, "ORB Breakout", "Followed Plan", false),
  mkEntry("t-nov-2", "demo-broker-angel", "2026-11-05", "TRADE", "BANKNIFTY F&O", -3900, 178.0, "Choppy range whipsaw", ["chop"], 31000, "EMA Crossover", "Revenge Trade", false),
  mkEntry("h-nov-8", "demo-broker-groww", "2026-11-08", "HOLIDAY", null, 0, 0, "Diwali Laxmi Pujan (Muhurat)", ["nse-holiday"]),
  mkEntry("h-nov-10", "demo-broker-groww", "2026-11-10", "HOLIDAY", null, 0, 0, "Diwali Balipratipada", ["nse-holiday"]),
  mkEntry("t-nov-3", "demo-broker-groww", "2026-11-12", "TRADE", "SENSEX F&O", 8950, 212.3, "BSE expiry afternoon reversal", ["reversal"], 34000, "Support / Resistance", "Followed Plan", true),
  mkEntry("t-nov-4", "demo-broker-zerodha", "2026-11-16", "TRADE", "Equity Delivery", 11400, 232.0, "HAL & MAZDOCK positional profit booking", ["psu-defence"], 82000, "Trend Continuation", "Followed Plan", false),
  mkEntry("t-nov-5", "demo-broker-upstox", "2026-11-19", "TRADE", "NIFTY F&O", 4600, 148.9, "Iron Condor weekly expiry", ["theta"], 72000, "Expiry Gamma / Straddle", "Followed Plan", true),
  mkEntry("h-nov-24", "demo-broker-groww", "2026-11-24", "HOLIDAY", null, 0, 0, "Gurunanak Jayanti", ["nse-holiday"]),
  mkEntry("t-nov-6", "demo-broker-groww", "2026-11-26", "TRADE", "NIFTY F&O", -5400, 198.4, "Overtraded afternoon chop", ["overtrading"], 32000, "Momentum Scalp", "Overtrading", true),
  mkEntry("w-nov-27", "demo-broker-groww", "2026-11-27", "WITHDRAWAL", null, 25000, 0, "Monthly profit payout to bank", ["payout"]),
  mkEntry("t-nov-7", "demo-broker-angel", "2026-11-30", "TRADE", "Equity Intraday", 4850, 129.6, "TATAMOTORS gap-and-go", ["momentum"], 26000, "Momentum Scalp", "Followed Plan", false),

  // December 2026
  mkEntry("t-dec-1", "demo-broker-groww", "2026-12-01", "TRADE", "NIFTY F&O", 8400, 205.2, "NIFTY 25500 CE trend continuation", ["trend"], 38000, "Trend Continuation", "Followed Plan", false),
  mkEntry("t-dec-2", "demo-broker-upstox", "2026-12-02", "TRADE", "Stock Options", 3900, 142.0, "INFY 1920 CE breakout", ["it-sector"], 25000, "ORB Breakout", "Early Exit", false),
  mkEntry("t-dec-3", "demo-broker-groww", "2026-12-03", "TRADE", "BANKNIFTY F&O", -3100, 174.8, "Morning fakeout SL hit", ["sl-hit"], 30000, "VWAP Rejection", "Averaging Loser", false),
  mkEntry("t-dec-4", "demo-broker-groww", "2026-12-04", "TRADE", "SENSEX F&O", 14200, 289.4, "SENSEX expiry 80-pt capture (5 lots)", ["expiry", "a-setup"], 46000, "Expiry Gamma / Straddle", "Followed Plan", true),
  mkEntry("d-dec-4", "demo-broker-zerodha", "2026-12-04", "DEPOSIT", null, 25000, 0, "Added cash for PSU bank swing", ["capital"]),
  mkEntry("t-dec-5", "demo-broker-angel", "2026-12-07", "TRADE", "Equity Intraday", -1950, 96.5, "SBIN intraday stop hit", ["sl-hit"], 22000, "EMA Crossover", "FOMO", false),
  mkEntry("t-dec-6", "demo-broker-groww", "2026-12-08", "TRADE", "NIFTY F&O", 6750, 186.2, "VWAP rejection PE scalp", ["vwap"], 28000, "VWAP Rejection", "Followed Plan", false),
  mkEntry("t-dec-7", "demo-broker-zerodha", "2026-12-09", "TRADE", "Equity Delivery", 8200, 189.0, "ICICIBANK swing target achieved", ["swing"], 70000, "Support / Resistance", "Followed Plan", false),
  mkEntry("t-dec-8", "demo-broker-groww", "2026-12-10", "TRADE", "NIFTY F&O", 11100, 241.5, "Monthly/Weekly expiry gamma move", ["expiry"], 44000, "Expiry Gamma / Straddle", "Followed Plan", true),
  mkEntry("t-dec-9", "demo-broker-upstox", "2026-12-11", "TRADE", "NIFTY F&O", -2400, 138.0, "Straddle adjustment loss", ["theta"], 68000, "Expiry Gamma / Straddle", "Revenge Trade", true),
  mkEntry("t-dec-10", "demo-broker-groww", "2026-12-14", "TRADE", "BANKNIFTY F&O", 5900, 172.3, "Opening range breakout 3 lots", ["orb"], 36000, "ORB Breakout", "Followed Plan", false),
  mkEntry("t-dec-11", "demo-broker-groww", "2026-12-15", "TRADE", "NIFTY F&O", 7450, 194.6, "Afternoon short-covering rally", ["momentum"], 32000, "Momentum Scalp", "Followed Plan", false),
  mkEntry("t-dec-12", "demo-broker-angel", "2026-12-15", "TRADE", "Equity Intraday", 2300, 98.2, "TCS intraday bounce", ["vwap"], 18000, "VWAP Rejection", "Followed Plan", false),
  mkEntry("h-dec-25", "demo-broker-groww", "2026-12-25", "HOLIDAY", null, 0, 0, "Christmas", ["nse-holiday"]),
];
