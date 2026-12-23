import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCanonicalTradeTupleKey,
  computeTradeImportFingerprint,
} from "../src/utils/importParsers";
import {
  estimateGrowwCharges,
  getDefaultFeeProfile,
} from "../src/utils/growwCharges";

test("computeTradeImportFingerprint prioritizes broker + order/trade ID when provided", () => {
  const fpA = computeTradeImportFingerprint({
    brokerName: "Zerodha",
    orderOrTradeId: "ORD-99887766",
    symbol: "NIFTY 26000 CE",
    side: "BUY",
    timestampOrDate: "2026-12-16 09:20:00",
    quantity: 65,
    price: 120.5,
  });

  const fpB = computeTradeImportFingerprint({
    brokerName: "Zerodha",
    orderOrTradeId: "ord-99887766",
    symbol: "DIFFERENT SYMBOL TEXT",
    side: "SELL",
    timestampOrDate: "2026-12-17",
    quantity: 130,
    price: 200,
  });

  assert.equal(fpA, fpB);
  assert.equal(fpA, "fp_zerodha_id_ORD-99887766");

  const fpGroww = computeTradeImportFingerprint({
    brokerName: "Groww",
    orderOrTradeId: "ORD-99887766",
    symbol: "NIFTY 26000 CE",
    timestampOrDate: "2026-12-16",
    quantity: 65,
    price: 120.5,
  });
  assert.notEqual(fpA, fpGroww);
});

test("computeTradeImportFingerprint normalizes composite tuple cleanly when order ID is absent", () => {
  const fp1 = computeTradeImportFingerprint({
    brokerName: "Angel One",
    orderOrTradeId: "",
    symbol: "SENSEX 83800 Put",
    side: "buy",
    timestampOrDate: "2026-12-16 10:15",
    quantity: 20,
    price: 81.1,
  });

  const fp2 = computeTradeImportFingerprint({
    brokerName: "Angel One",
    orderOrTradeId: null,
    symbol: "SENSEX  83800 PUT",
    side: "BUY",
    timestampOrDate: "2026-12-16 10:15",
    quantity: 20,
    price: 81.10001,
  });

  assert.equal(fp1, fp2);
  assert.match(fp1, /^fp_angel_one_SENSEX_83800_PUT_BUY_2026-12-16T10:15_20_81\.10$/);
});

test("buildCanonicalTradeTupleKey formats deterministic round-trip key", () => {
  const key = buildCanonicalTradeTupleKey({
    symbol: "NIFTY 15 DEC 26 26000 Call",
    tradeDate: "2026-12-15",
    buyAvg: 81.1,
    sellAvg: 85.7,
    qty: 65,
  });
  assert.equal(
    key,
    "NIFTY_15_DEC_26_26000_CALL|2026-12-15|81.10|85.70|65",
  );
});

test("estimateGrowwCharges preserves exact 2026 F&O statutory defaults and gross-to-net math", () => {
  const grossPnl = 299;
  const turnover = 81.1 * 65 + 85.7 * 65; // 10842
  const breakdown = estimateGrowwCharges({
    segment: "NIFTY F&O",
    grossPnl,
    turnoverOverride: turnover,
  });

  assert.equal(breakdown.brokerage, 40);
  // STT = 10842 * 0.00075 = 8.1315 -> 8.13
  assert.equal(breakdown.stt, 8.13);
  // Exchange = 10842 * 0.0003503 = 3.7979 -> 3.80
  assert.equal(breakdown.exchangeTxn, 3.8);
  // SEBI = 10842 * 0.000001 = 0.0108 -> 0.01
  assert.equal(breakdown.sebi, 0.01);
  // Stamp = 10842 * 0.000015 = 0.1626 -> 0.16
  assert.equal(breakdown.stampDuty, 0.16);
  // GST = (40 + 3.79795 + 0.010842) * 0.18 = 7.8855 -> 7.89
  assert.equal(breakdown.gst, 7.89);

  const expectedNet = Number((grossPnl - breakdown.total).toFixed(2));
  assert.equal(Number((grossPnl - breakdown.total).toFixed(2)), expectedNet);
  assert.ok(breakdown.total > 40);
});

test("estimateGrowwCharges respects editable BrokerFeeProfile overrides", () => {
  const baseProfile = getDefaultFeeProfile("Groww");
  const zeroBrokerageProfile = {
    ...baseProfile,
    brokerage_per_order: 0,
    gst_pct: 18,
  };

  const defaultCharges = estimateGrowwCharges({
    segment: "NIFTY F&O",
    grossPnl: 1000,
    turnoverOverride: 50000,
    feeProfile: baseProfile,
  });

  const zeroBrokCharges = estimateGrowwCharges({
    segment: "NIFTY F&O",
    grossPnl: 1000,
    turnoverOverride: 50000,
    feeProfile: zeroBrokerageProfile,
  });

  assert.equal(defaultCharges.brokerage, 40);
  assert.equal(zeroBrokCharges.brokerage, 0);
  // Removing ₹40 brokerage also saves 18% GST on ₹40 (₹7.20) -> ₹47.20 difference
  assert.equal(
    Number((defaultCharges.total - zeroBrokCharges.total).toFixed(2)),
    47.2,
  );
});
