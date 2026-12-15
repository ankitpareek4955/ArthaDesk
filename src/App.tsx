import { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { AnalyticsCharts } from "./components/AnalyticsCharts";
import { AuthScreen } from "./components/AuthScreen";
import { BrokerMatrix } from "./components/BrokerMatrix";
import { DayDetailDrawer, type DrawerTab } from "./components/DayDetailDrawer";
import { HeaderBar, type WorkspaceView } from "./components/HeaderBar";
import { ImportBackupModal } from "./components/ImportBackupModal";
import { KpiSummaryStrip } from "./components/KpiSummaryStrip";
import { LedgerTable } from "./components/LedgerTable";
import { SyncGrowwModal } from "./components/SyncGrowwModal";
import { TradingCalendar } from "./components/TradingCalendar";
import { useTradeLedger, type NewEntryInput } from "./hooks/useTradeLedger";
import { LandingPage } from "./pages/LandingPage";
import type { BrokerFilter, EnrichedLedgerEntry } from "./types/trading";
import { getTodayIST } from "./utils/formatters";
import {
  buildDailyCellMap,
  buildEquityCurve,
  buildMonthlyPnl,
  buildSegmentContribution,
  computeBrokerStats,
  computeKpiSummary,
  enrichLedgerEntries,
} from "./utils/ledgerAnalytics";

const DEMO_GATE_KEY = "tradeledger_in_entered_demo";

type EntryStage = "LANDING" | "AUTH" | "DASHBOARD";

export function App() {
  const {
    user,
    isDemoMode,
    authLoading,
    dataLoading,
    brokers,
    primaryBroker,
    entries,
    statusBanner,
    clearBanner,
    addEntry,
    updateEntry,
    deleteEntry,
    toggleHoliday,
    bulkImportEntries,
    updateBrokerMargin,
    saveGrowwSnapshot,
    restoreBackupJSON,
    resetDemoData,
    signOut,
  } = useTradeLedger();

  const [enteredDemo, setEnteredDemo] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(DEMO_GATE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [entryStage, setEntryStage] = useState<EntryStage>(() => {
    try {
      return sessionStorage.getItem(DEMO_GATE_KEY) === "1"
        ? "DASHBOARD"
        : "LANDING";
    } catch {
      return "LANDING";
    }
  });

  const todayIST = getTodayIST();
  const [initYear, initMonth] = todayIST.split("-").map(Number);

  const [activeFilter, setActiveFilter] = useState<BrokerFilter>("ALL");
  const [activeView, setActiveView] = useState<WorkspaceView>("OVERVIEW");
  const [calYear, setCalYear] = useState<number>(initYear);
  const [calMonth, setCalMonth] = useState<number>(initMonth - 1);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerDate, setDrawerDate] = useState<string>(todayIST);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("TRADE");
  const [editingEntry, setEditingEntry] =
    useState<EnrichedLedgerEntry | null>(null);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [syncGrowwOpen, setSyncGrowwOpen] = useState(false);

  const enrichedEntries = useMemo(
    () => enrichLedgerEntries(brokers, entries),
    [brokers, entries],
  );

  const brokerStats = useMemo(
    () => computeBrokerStats(brokers, entries),
    [brokers, entries],
  );

  const kpi = useMemo(
    () => computeKpiSummary(brokers, entries, activeFilter),
    [brokers, entries, activeFilter],
  );

  const dailyMap = useMemo(
    () => buildDailyCellMap(enrichedEntries, activeFilter),
    [enrichedEntries, activeFilter],
  );

  const equityCurve = useMemo(
    () => buildEquityCurve(brokers, enrichedEntries),
    [brokers, enrichedEntries],
  );

  const monthlyPnl = useMemo(
    () => buildMonthlyPnl(enrichedEntries, activeFilter),
    [enrichedEntries, activeFilter],
  );

  const segmentBreakdown = useMemo(
    () => buildSegmentContribution(enrichedEntries, activeFilter),
    [enrichedEntries, activeFilter],
  );

  const handleEnterDemo = () => {
    try {
      sessionStorage.setItem(DEMO_GATE_KEY, "1");
    } catch {
      // Ignore storage errors
    }
    setEnteredDemo(true);
    setEntryStage("DASHBOARD");
  };

  const handleLaunchDashboard = () => {
    if (user) {
      setEntryStage("DASHBOARD");
    } else {
      setEntryStage("AUTH");
    }
  };

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#030508] font-num text-xs text-slate-400">
        Initializing ArthaDesk...
      </div>
    );
  }

  // Landing screen when user hasn't entered Dashboard/Auth (unless returning via logo)
  if (!user && entryStage === "LANDING") {
    return (
      <LandingPage
        onLaunchDashboard={handleLaunchDashboard}
        onEnterGuestDemo={handleEnterDemo}
      />
    );
  }

  // Full-page Login / Sign-up screen
  if (!user && entryStage === "AUTH") {
    return (
      <AuthScreen
        onEnterDemo={handleEnterDemo}
        onBackToLanding={() => setEntryStage("LANDING")}
        hasActiveDemoSession={enteredDemo}
      />
    );
  }

  // Also allow authenticated users to visit LandingPage if they explicitly clicked brand logo
  if (user && entryStage === "LANDING") {
    return (
      <LandingPage
        onLaunchDashboard={() => setEntryStage("DASHBOARD")}
        onEnterGuestDemo={() => setEntryStage("DASHBOARD")}
      />
    );
  }

  const handleOpenDayDrawer = (isoDate: string) => {
    setEditingEntry(null);
    setDrawerDate(isoDate);
    setDrawerTab("TRADE");
    setDrawerOpen(true);
  };

  const handleOpenQuickTrade = () => {
    setEditingEntry(null);
    setDrawerDate(todayIST);
    setDrawerTab("TRADE");
    setDrawerOpen(true);
  };

  const handleOpenCapitalModal = () => {
    setEditingEntry(null);
    setDrawerDate(todayIST);
    setDrawerTab("CAPITAL");
    setDrawerOpen(true);
  };

  const handleEditEntry = (entry: EnrichedLedgerEntry) => {
    setEditingEntry(entry);
    setDrawerDate(entry.entry_date);
    setDrawerOpen(true);
  };

  const handleSaveEntry = async (input: NewEntryInput, editId?: string) => {
    if (editId) {
      await updateEntry(editId, input);
    } else {
      await addEntry(input);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] bg-light-dot-grid text-[#0F172A] transition-colors duration-200 dark:bg-[#090B0F] dark:bg-none dark:text-[#E6E9EF]">
      <HeaderBar
        activeFilter={activeFilter}
        onFilterChange={setActiveFilter}
        activeView={activeView}
        onViewChange={setActiveView}
        user={user}
        isDemoMode={isDemoMode}
        onOpenSyncGroww={() => setSyncGrowwOpen(true)}
        onOpenQuickTrade={handleOpenQuickTrade}
        onOpenCapitalModal={handleOpenCapitalModal}
        onOpenImportModal={() => setImportModalOpen(true)}
        onOpenAuthScreen={() => setEntryStage("AUTH")}
        onBackToLanding={() => setEntryStage("LANDING")}
        onSignOut={async () => {
          await signOut();
          setEntryStage("LANDING");
        }}
      />

      <main className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 sm:px-6">
        {statusBanner && (
          <div
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs ${
              statusBanner.type === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-[#00D09C]/35 dark:bg-[#00D09C]/10 dark:text-[#86F2D4]"
                : statusBanner.type === "error"
                ? "border-red-200 bg-red-50 text-red-800 dark:border-red-500/35 dark:bg-red-500/10 dark:text-red-200"
                : "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-500/35 dark:bg-indigo-500/10 dark:text-indigo-200"
            }`}
          >
            <div className="flex items-center gap-2">
              {statusBanner.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-[#00D09C]" />
              ) : statusBanner.type === "error" ? (
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
              ) : (
                <Info className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
              )}
              <span>{statusBanner.message}</span>
            </div>
            <button
              onClick={clearBanner}
              className="rounded p-1 opacity-70 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {dataLoading && (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600 shadow-sm dark:border-[#1C212C] dark:bg-[#10131A] dark:text-slate-400 dark:shadow-none">
            Syncing ledger with Supabase...
          </div>
        )}

        {activeView !== "LEDGER" && (
          <KpiSummaryStrip
            kpi={kpi}
            brokerStats={brokerStats}
            activeFilter={activeFilter}
          />
        )}

        {activeView === "OVERVIEW" && (
          <>
            <BrokerMatrix
              stats={brokerStats}
              activeFilter={activeFilter}
              onSelectBroker={setActiveFilter}
              onUpdateMargin={updateBrokerMargin}
            />

            <TradingCalendar
              year={calYear}
              month={calMonth}
              onMonthChange={(y, m) => {
                setCalYear(y);
                setCalMonth(m);
              }}
              dailyMap={dailyMap}
              activeFilter={activeFilter}
              selectedDate={drawerOpen ? drawerDate : null}
              onSelectDate={handleOpenDayDrawer}
            />

            <AnalyticsCharts
              equityCurve={equityCurve}
              monthlyPnl={monthlyPnl}
              segmentBreakdown={segmentBreakdown}
              brokerStats={brokerStats}
              activeFilter={activeFilter}
            />

            <LedgerTable
              enrichedEntries={enrichedEntries}
              activeFilter={activeFilter}
              onEditEntry={handleEditEntry}
              onDeleteEntry={deleteEntry}
            />
          </>
        )}

        {activeView === "CALENDAR" && (
          <TradingCalendar
            year={calYear}
            month={calMonth}
            onMonthChange={(y, m) => {
              setCalYear(y);
              setCalMonth(m);
            }}
            dailyMap={dailyMap}
            activeFilter={activeFilter}
            selectedDate={drawerOpen ? drawerDate : null}
            onSelectDate={handleOpenDayDrawer}
          />
        )}

        {activeView === "ANALYTICS" && (
          <>
            <BrokerMatrix
              stats={brokerStats}
              activeFilter={activeFilter}
              onSelectBroker={setActiveFilter}
              onUpdateMargin={updateBrokerMargin}
            />
            <AnalyticsCharts
              equityCurve={equityCurve}
              monthlyPnl={monthlyPnl}
              segmentBreakdown={segmentBreakdown}
              brokerStats={brokerStats}
              activeFilter={activeFilter}
            />
          </>
        )}

        {activeView === "LEDGER" && (
          <LedgerTable
            enrichedEntries={enrichedEntries}
            activeFilter={activeFilter}
            onEditEntry={handleEditEntry}
            onDeleteEntry={deleteEntry}
          />
        )}
      </main>

      <DayDetailDrawer
        isOpen={drawerOpen}
        date={drawerDate}
        initialTab={drawerTab}
        editingEntry={editingEntry}
        brokers={brokers}
        primaryBrokerId={primaryBroker?.id ?? brokers[0]?.id ?? ""}
        daySummary={dailyMap.get(drawerDate)}
        onClose={() => {
          setDrawerOpen(false);
          setEditingEntry(null);
        }}
        onDateChange={setDrawerDate}
        onSaveEntry={handleSaveEntry}
        onDeleteEntry={deleteEntry}
        onToggleHoliday={toggleHoliday}
      />

      <ImportBackupModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        brokers={brokers}
        entries={entries}
        enrichedEntries={enrichedEntries}
        isDemoMode={isDemoMode}
        onBulkImport={bulkImportEntries}
        onRestoreBackup={restoreBackupJSON}
        onResetDemo={resetDemoData}
      />

      <SyncGrowwModal
        isOpen={syncGrowwOpen}
        onClose={() => setSyncGrowwOpen(false)}
        entries={entries}
        growwStats={brokerStats.find((s) => s.broker.broker_name === "Groww")}
        onBulkImport={bulkImportEntries}
        onSaveSnapshot={saveGrowwSnapshot}
      />
    </div>
  );
}

export default App;
