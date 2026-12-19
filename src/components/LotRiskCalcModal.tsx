import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Calculator, ShieldCheck, X } from "lucide-react";
import { formatINR } from "../utils/formatters";
import { estimateGrowwCharges } from "../utils/growwCharges";

interface LotRiskCalcModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultCapital?: number;
}

type IndexKey = "NIFTY" | "SENSEX" | "BANKNIFTY";

const INDEX_SPECS: Record<
  IndexKey,
  { label: string; lotSize: number; segment: "NIFTY F&O" | "SENSEX F&O" | "BANKNIFTY F&O" }
> = {
  NIFTY: { label: "NIFTY", lotSize: 65, segment: "NIFTY F&O" },
  SENSEX: { label: "SENSEX", lotSize: 20, segment: "SENSEX F&O" },
  BANKNIFTY: { label: "BANKNIFTY", lotSize: 30, segment: "BANKNIFTY F&O" },
};

export function LotRiskCalcModal({
  isOpen,
  onClose,
  defaultCapital = 100000,
}: LotRiskCalcModalProps) {
  const [indexKey, setIndexKey] = useState<IndexKey>("NIFTY");
  const [capital, setCapital] = useState<string>(
    String(defaultCapital > 0 ? Math.round(defaultCapital) : 100000),
  );
  const [riskPct, setRiskPct] = useState<string>("2");
  const [entryPrice, setEntryPrice] = useState<string>("85");
  const [stopLossPrice, setStopLossPrice] = useState<string>("65");

  useEffect(() => {
    if (!isOpen) return;
    if (defaultCapital > 0) {
      setCapital(String(Math.round(defaultCapital)));
    }
  }, [isOpen, defaultCapital]);

  const spec = INDEX_SPECS[indexKey];

  const calc = useMemo(() => {
    const capNum = Math.max(0, Number(capital) || 0);
    const riskPctNum = Math.max(0, Number(riskPct) || 0);
    const entryNum = Math.max(0, Number(entryPrice) || 0);
    const slNum = Math.max(0, Number(stopLossPrice) || 0);

    const maxRiskAmount = (capNum * riskPctNum) / 100;
    const slPoints = entryNum - slNum;
    const isSlValid = entryNum > 0 && slPoints > 0;

    const riskPerLot = isSlValid ? slPoints * spec.lotSize : 0;
    const recommendedLots =
      riskPerLot > 0 ? Math.floor(maxRiskAmount / riskPerLot) : 0;
    const recommendedQty = recommendedLots * spec.lotSize;
    const requiredMargin = entryNum * recommendedQty;

    // Charges computed on effective qty (if 0 lots fit maxRisk, show 1-lot cost as reference too)
    const activeQty = recommendedQty > 0 ? recommendedQty : spec.lotSize;
    const turnoverForCharges = entryNum * activeQty * 2;
    const chargesBreakdown = estimateGrowwCharges({
      segment: spec.segment,
      grossPnl: 0,
      turnoverOverride: turnoverForCharges > 0 ? turnoverForCharges : undefined,
      orderCount: 2,
    });

    const breakevenPoints =
      activeQty > 0 ? chargesBreakdown.total / activeQty : 0;
    const breakevenPrice = entryNum + breakevenPoints;

    return {
      maxRiskAmount,
      slPoints,
      isSlValid,
      riskPerLot,
      recommendedLots,
      recommendedQty,
      requiredMargin,
      activeQty,
      chargesBreakdown,
      breakevenPoints,
      breakevenPrice,
      capTooTightForOneLot: isSlValid && recommendedLots === 0,
    };
  }, [capital, riskPct, entryPrice, stopLossPrice, spec]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm dark:bg-black/75 sm:p-4">
      <div className="flex max-h-[88vh] w-[calc(100vw-24px)] max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-[#1C212C] dark:bg-[#0B0E14] sm:max-h-[92vh] sm:w-full">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-[#1A1F29] sm:px-5 sm:py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-600 dark:border-indigo-500/35 dark:bg-indigo-500/10 dark:text-indigo-300">
              <Calculator className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Pre-Trade Indian F&amp;O Lot &amp; Breakeven Calculator
              </h2>
              <p className="text-[11px] text-slate-500">
                Position sizing from Risk % + exact ₹40 brokerage &amp; statutory tax breakeven
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-500 hover:text-slate-900 dark:border-[#222835] dark:bg-[#12161F] dark:text-slate-400 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          {/* Index Selector */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Select Index &amp; Lot Size
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(INDEX_SPECS) as IndexKey[]).map((key) => {
                const item = INDEX_SPECS[key];
                const active = indexKey === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setIndexKey(key)}
                    className={`rounded-xl border px-3 py-2 text-left transition ${
                      active
                        ? "border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-[#00D09C]/60 dark:bg-[#00D09C]/15 dark:text-[#00D09C]"
                        : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-[#1E2430] dark:bg-[#10131A] dark:text-slate-300"
                    }`}
                  >
                    <div className="text-xs font-semibold">{item.label}</div>
                    <div className="font-num text-[10px] opacity-80">
                      1 Lot = {item.lotSize} qty
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Inputs */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Trading Capital (₹)
              </label>
              <input
                type="number"
                min="0"
                step="500"
                value={capital}
                onChange={(e) => setCapital(e.target.value)}
                className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Risk % / Trade
              </label>
              <input
                type="number"
                min="0.1"
                max="100"
                step="0.25"
                value={riskPct}
                onChange={(e) => setRiskPct(e.target.value)}
                className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Option Entry (₹)
              </label>
              <input
                type="number"
                min="0.05"
                step="0.05"
                value={entryPrice}
                onChange={(e) => setEntryPrice(e.target.value)}
                className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Stop-Loss (₹)
              </label>
              <input
                type="number"
                min="0"
                step="0.05"
                value={stopLossPrice}
                onChange={(e) => setStopLossPrice(e.target.value)}
                className="font-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-[#222835] dark:bg-[#090B0F] dark:text-white"
              />
            </div>
          </div>

          {!calc.isSlValid && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                Stop-Loss price must be strictly lower than Option Entry price for long option sizing.
              </span>
            </div>
          )}

          {calc.capTooTightForOneLot && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                1 Lot risk ({formatINR(calc.riskPerLot)}) exceeds your Max Risk ({formatINR(calc.maxRiskAmount)}). Tighten SL or widen Risk %. Charges &amp; breakeven below are previewed for 1 Lot ({spec.lotSize} qty).
              </span>
            </div>
          )}

          {/* Output Metrics */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-[#1C212C] dark:bg-[#10131A]">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Max Risk Amount ({riskPct || 0}%)
              </p>
              <p className="font-num mt-1 text-lg font-bold text-red-600 dark:text-red-400">
                {formatINR(calc.maxRiskAmount)}
              </p>
              <p className="font-num mt-0.5 text-[11px] text-slate-500">
                SL: {calc.isSlValid ? `${calc.slPoints.toFixed(2)} pts` : "—"} · Risk/Lot:{" "}
                {formatINR(calc.riskPerLot)}
              </p>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 dark:border-[#00D09C]/35 dark:bg-[#0E1517]">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-[#00D09C]">
                Recommended Lots &amp; Qty
              </p>
              <p className="font-num mt-1 text-lg font-bold text-slate-900 dark:text-white">
                {calc.recommendedLots} Lot{calc.recommendedLots === 1 ? "" : "s"}{" "}
                <span className="text-sm font-semibold text-emerald-700 dark:text-[#00D09C]">
                  ({calc.recommendedQty} Qty)
                </span>
              </p>
              <p className="font-num mt-0.5 text-[11px] text-slate-500">
                Margin Required: {formatINR(calc.requiredMargin)}
              </p>
            </div>

            <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 dark:border-indigo-500/35 dark:bg-indigo-500/10 sm:col-span-2 lg:col-span-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                Exact Breakeven Price
              </p>
              <p className="font-num mt-1 text-lg font-bold text-slate-900 dark:text-white">
                {formatINR(calc.breakevenPrice)}
              </p>
              <p className="font-num mt-0.5 text-[11px] text-indigo-700 dark:text-indigo-300">
                +{calc.breakevenPoints.toFixed(2)} pts above entry
              </p>
            </div>
          </div>

          {/* Detailed Indian Charges Breakdown */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-[#1C212C] dark:bg-[#10131A]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2 text-xs dark:border-[#1B202C]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-[#00D09C]" />
                Estimated Brokerage &amp; Statutory Taxes ({calc.activeQty} Qty)
              </span>
              <span className="font-num font-bold text-amber-700 dark:text-amber-300">
                {formatINR(calc.chargesBreakdown.total)}
              </span>
            </div>

            <div className="font-num mt-2.5 grid grid-cols-3 gap-2 text-[11px] text-slate-600 dark:text-slate-400 sm:grid-cols-6">
              <div>
                <div className="text-[10px] text-slate-400">Brokerage</div>
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  ₹{calc.chargesBreakdown.brokerage.toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">STT</div>
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  ₹{calc.chargesBreakdown.stt.toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Exch Txn</div>
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  ₹{calc.chargesBreakdown.exchangeTxn.toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">SEBI</div>
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  ₹{calc.chargesBreakdown.sebi.toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Stamp</div>
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  ₹{calc.chargesBreakdown.stampDuty.toFixed(2)}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">18% GST</div>
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  ₹{calc.chargesBreakdown.gst.toFixed(2)}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
