import { useState } from "react";
import { BROKER_ORDER, type BrokerName } from "../types/trading";

interface BrokerPickerGateProps {
  onConfirm: (selected: BrokerName[]) => void;
}

export function BrokerPickerGate({ onConfirm }: BrokerPickerGateProps) {
  const [selected, setSelected] = useState<BrokerName[]>([]);

  const toggleBroker = (broker: BrokerName) => {
    setSelected((prev) =>
      prev.includes(broker)
        ? prev.filter((item) => item !== broker)
        : [...prev, broker],
    );
  };

  const handleContinue = () => {
    if (selected.length === 0) return;
    // Preserve canonical broker ordering cleanly
    const ordered = BROKER_ORDER.filter((b) => selected.includes(b));
    onConfirm(ordered);
  };

  return (
    <main className="flex min-h-[calc(100vh-3.75rem)] flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-xl">
        <h1 className="font-display text-center text-2xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
          Choose Your Brokers
        </h1>

        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {BROKER_ORDER.map((broker) => {
            const isSelected = selected.includes(broker);
            return (
              <button
                key={broker}
                type="button"
                onClick={() => toggleBroker(broker)}
                aria-pressed={isSelected}
                className={`flex h-28 items-center justify-center rounded-2xl border px-6 text-center font-display text-lg font-semibold tracking-tight transition-all duration-150 ${
                  isSelected
                    ? "border-emerald-500 bg-emerald-50 text-emerald-950 shadow-sm ring-1 ring-emerald-500/30 dark:border-emerald-400 dark:bg-emerald-500/15 dark:text-white dark:ring-emerald-400/25"
                    : "border-slate-200 bg-white text-slate-800 shadow-sm hover:border-slate-300 hover:bg-slate-50 dark:border-white/10 dark:bg-slate-900/75 dark:text-slate-100 dark:shadow-none dark:hover:border-white/25 dark:hover:bg-slate-900"
                }`}
              >
                <span>{broker}</span>
              </button>
            );
          })}
        </div>

        {selected.length >= 1 && (
          <div className="mt-8 flex justify-center animate-in fade-in duration-200">
            <button
              type="button"
              onClick={handleContinue}
              className="rounded-xl bg-emerald-600 px-8 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-500 dark:bg-emerald-500 dark:text-slate-950 dark:hover:bg-emerald-400"
            >
              Continue
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
