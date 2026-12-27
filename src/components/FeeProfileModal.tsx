import { useEffect, useState } from "react";
import { RotateCcw, Save, Sliders, X } from "lucide-react";
import {
  BROKER_ORDER,
  type BrokerFeeProfile,
  type BrokerName,
} from "../types/trading";
import { formatINR } from "../utils/formatters";
import { estimateGrowwCharges, getDefaultFeeProfile } from "../utils/growwCharges";
import { ProGateBanner, ProLockBadge } from "./ProLockBadge";

interface FeeProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  profiles: Record<BrokerName, BrokerFeeProfile>;
  onSaveProfile: (profile: BrokerFeeProfile) => Promise<void>;
  initialBroker?: BrokerName;
  isProActive?: boolean;
  onRequirePro?: (
    triggerFeature?: string,
    triggerDescription?: string,
  ) => void;
}

export function FeeProfileModal({
  isOpen,
  onClose,
  profiles,
  onSaveProfile,
  initialBroker = "Groww",
  isProActive = true,
  onRequirePro,
}: FeeProfileModalProps) {
  const [selectedBroker, setSelectedBroker] = useState<BrokerName>(initialBroker);
  const [draft, setDraft] = useState<BrokerFeeProfile>(() => profiles[initialBroker]);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    setSelectedBroker(initialBroker);
    setDraft(profiles[initialBroker]);
    setSavedMsg("");
  }, [isOpen, initialBroker, profiles]);

  if (!isOpen) return null;

  const handleSelectBroker = (broker: BrokerName) => {
    setSelectedBroker(broker);
    setDraft(profiles[broker]);
    setSavedMsg("");
  };

  const handleResetDefaults = () => {
    setDraft(getDefaultFeeProfile(selectedBroker));
    setSavedMsg("Reset to default statutory rates (click Save to apply).");
  };

  const handleSave = async () => {
    if (!isProActive && onRequirePro) {
      onClose();
      onRequirePro("Unlock Broker Fee Profiles");
      return;
    }
    setSaving(true);
    setSavedMsg("");
    try {
      await onSaveProfile(draft);
      setSavedMsg(`Saved ${selectedBroker} fee profile.`);
    } finally {
      setSaving(false);
    }
  };

  const sampleGross = 1000;
  const sampleEstimate = estimateGrowwCharges({
    segment: "NIFTY F&O",
    grossPnl: sampleGross,
    turnoverOverride: 50000,
    feeProfile: draft,
  });
  const sampleNet = Number((sampleGross - sampleEstimate.total).toFixed(2));

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm md:items-center md:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Editable Statutory Fee Profiles"
        className="sheet-safe-pb flex max-h-[90dvh] w-full flex-col overflow-hidden overscroll-contain rounded-t-2xl border border-[#E5E7EB] bg-white shadow-2xl dark:border-white/[0.1] dark:bg-[#151B23] md:max-h-[88vh] md:max-w-xl md:rounded-2xl md:pb-0"
      >
        <div className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-slate-300 dark:bg-slate-600 md:hidden" />
        <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-4 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#00B386]/10 text-[#00B386]">
              <Sliders className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-sm font-semibold text-[#111827] dark:text-white">
                Broker Fee Profiles
              </h2>
              <p className="text-[11px] text-[#6B7280] dark:text-[#8B949E]">
                Customize brokerage &amp; statutory rates per broker with effective date
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close fee profiles"
            className="rounded-lg border border-[#E5E7EB] p-1.5 text-[#6B7280] hover:text-[#111827] dark:border-white/[0.1] dark:text-[#8B949E] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5">
          {!isProActive && onRequirePro && (
            <ProGateBanner
              title="Custom Broker Fee Profiles Require Pro"
              description="Preview standard statutory rates below, or unlock ArthaDesk Pro to save custom brokerage & tax profiles across all 4 brokers."
              onUnlock={() => {
                onClose();
                onRequirePro("Unlock Broker Fee Profiles");
              }}
            />
          )}

          {/* Broker Tabs */}
          <div className="grid grid-cols-4 gap-1 rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] p-1 dark:border-white/[0.08] dark:bg-[#0D1117]">
            {BROKER_ORDER.map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => handleSelectBroker(b)}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  selectedBroker === b
                    ? "bg-white text-[#00B386] shadow-sm dark:bg-[#151B23]"
                    : "text-[#6B7280] hover:text-[#111827] dark:text-[#8B949E] dark:hover:text-white"
                }`}
              >
                {b}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6B7280] dark:text-[#8B949E]">
                Effective Date
              </label>
              <input
                type="date"
                value={draft.effective_date}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, effective_date: e.target.value }))
                }
                className="font-num w-full rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] px-3 py-2 text-base text-[#111827] focus:border-[#00B386] focus:outline-none dark:border-white/[0.1] dark:bg-[#0D1117] dark:text-white sm:text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6B7280] dark:text-[#8B949E]">
                Brokerage / Executed Order (₹)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={draft.brokerage_per_order}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    brokerage_per_order: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="font-num w-full rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] px-3 py-2 text-base text-[#111827] focus:border-[#00B386] focus:outline-none dark:border-white/[0.1] dark:bg-[#0D1117] dark:text-white sm:text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6B7280] dark:text-[#8B949E]">
                STT Rate (% of total turnover)
              </label>
              <input
                type="number"
                step="0.001"
                min="0"
                value={draft.stt_rate_pct}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    stt_rate_pct: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="font-num w-full rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] px-3 py-2 text-base text-[#111827] focus:border-[#00B386] focus:outline-none dark:border-white/[0.1] dark:bg-[#0D1117] dark:text-white sm:text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6B7280] dark:text-[#8B949E]">
                Exchange Txn (% of turnover)
              </label>
              <input
                type="number"
                step="0.0005"
                min="0"
                value={draft.exchange_rate_pct}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    exchange_rate_pct: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="font-num w-full rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] px-3 py-2 text-base text-[#111827] focus:border-[#00B386] focus:outline-none dark:border-white/[0.1] dark:bg-[#0D1117] dark:text-white sm:text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6B7280] dark:text-[#8B949E]">
                SEBI Fee (% of turnover)
              </label>
              <input
                type="number"
                step="0.0001"
                min="0"
                value={draft.sebi_rate_pct}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    sebi_rate_pct: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="font-num w-full rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] px-3 py-2 text-base text-[#111827] focus:border-[#00B386] focus:outline-none dark:border-white/[0.1] dark:bg-[#0D1117] dark:text-white sm:text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#6B7280] dark:text-[#8B949E]">
                Stamp Duty (% of turnover)
              </label>
              <input
                type="number"
                step="0.0005"
                min="0"
                value={draft.stamp_rate_pct}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    stamp_rate_pct: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="font-num w-full rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] px-3 py-2 text-base text-[#111827] focus:border-[#00B386] focus:outline-none dark:border-white/[0.1] dark:bg-[#0D1117] dark:text-white sm:text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-[11px] font-medium text-[#6B7280] dark:text-[#8B949E]">
                GST Rate (% on Brokerage + Exchange + SEBI)
              </label>
              <input
                type="number"
                step="1"
                min="0"
                value={draft.gst_pct}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    gst_pct: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="font-num w-full rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] px-3 py-2 text-base text-[#111827] focus:border-[#00B386] focus:outline-none dark:border-white/[0.1] dark:bg-[#0D1117] dark:text-white sm:text-xs"
              />
            </div>
          </div>

          {/* Side-by-side Gross P&L / Charges Drag / Net P&L preview */}
          <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F9FB] p-3.5 dark:border-white/[0.08] dark:bg-[#0D1117]">
            <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#8B949E]">
              Sample F&amp;O Preview (₹50,000 turnover · +₹1,000 Gross)
            </p>
            <div className="mt-2.5 grid grid-cols-3 gap-2 text-xs">
              <div>
                <span className="block text-[10px] text-[#6B7280] dark:text-[#8B949E]">
                  Gross P&amp;L
                </span>
                <span className="font-num tabular-nums font-semibold text-[#111827] dark:text-white">
                  {formatINR(sampleGross, { showSign: true })}
                </span>
              </div>
              <div>
                <span className="block text-[10px] text-[#6B7280] dark:text-[#8B949E]">
                  Charges Drag
                </span>
                <span className="font-num tabular-nums font-semibold text-amber-600 dark:text-amber-400">
                  -{formatINR(sampleEstimate.total)}
                </span>
              </div>
              <div>
                <span className="block text-[10px] text-[#6B7280] dark:text-[#8B949E]">
                  Net P&amp;L
                </span>
                <span
                  className={`font-num tabular-nums font-semibold ${
                    sampleNet >= 0
                      ? "text-[#00B386]"
                      : "text-[#EB5B3C] dark:text-[#F26D5B]"
                  }`}
                >
                  {formatINR(sampleNet, { showSign: true })}
                </span>
              </div>
            </div>
          </div>

          {savedMsg && (
            <p className="text-xs font-medium text-[#00B386]">{savedMsg}</p>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#E5E7EB] px-5 py-3 dark:border-white/[0.08]">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E7EB] px-3 py-1.5 text-xs font-medium text-[#6B7280] hover:text-[#111827] dark:border-white/[0.1] dark:text-[#8B949E] dark:hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Defaults</span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#00B386] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#009e77] disabled:opacity-50"
          >
            {!isProActive ? (
              <>
                <ProLockBadge compact label="PRO" />
                <span>Unlock &amp; Save Profile</span>
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? "Saving..." : "Save Profile"}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
