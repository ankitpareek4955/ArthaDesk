import type { NewEntryInput } from "../hooks/useTradeLedger";
import { computeTradeImportFingerprint } from "./importParsers";

export interface QueuedOfflineEntry {
  queueId: string;
  queuedAt: string;
  fingerprint: string;
  input: NewEntryInput;
}

const queueStorageKey = (userId?: string | null) =>
  `arthadesk_offline_queue_${userId || "guest"}`;

export function loadOfflineTradeQueue(
  userId?: string | null,
): QueuedOfflineEntry[] {
  try {
    const raw = localStorage.getItem(queueStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedOfflineEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveOfflineTradeQueue(
  items: QueuedOfflineEntry[],
  userId?: string | null,
): void {
  try {
    if (items.length === 0) {
      localStorage.removeItem(queueStorageKey(userId));
    } else {
      localStorage.setItem(queueStorageKey(userId), JSON.stringify(items));
    }
  } catch {
    // Ignore storage quota limits
  }
}

export function enqueueOfflineTrade(
  userId: string | undefined,
  brokerName: string,
  input: NewEntryInput,
): QueuedOfflineEntry {
  const existing = loadOfflineTradeQueue(userId);
  const fingerprint =
    input.external_ref ||
    computeTradeImportFingerprint({
      brokerName,
      symbol: input.notes || input.segment || input.entry_type,
      side: input.entry_type,
      timestampOrDate: `${input.entry_date}T${new Date().toISOString().slice(11, 19)}`,
      quantity: Number(input.tax_breakdown?.qty ?? 0),
      price: input.gross_amount,
    });

  const deduped = existing.filter((item) => item.fingerprint !== fingerprint);
  const item: QueuedOfflineEntry = {
    queueId: `offline-${crypto.randomUUID()}`,
    queuedAt: new Date().toISOString(),
    fingerprint,
    input: {
      ...input,
      external_ref: input.external_ref || fingerprint,
    },
  };
  saveOfflineTradeQueue([...deduped, item], userId);
  return item;
}

export function removeOfflineQueueItem(
  userId: string | undefined,
  queueId: string,
): QueuedOfflineEntry[] {
  const next = loadOfflineTradeQueue(userId).filter(
    (item) => item.queueId !== queueId,
  );
  saveOfflineTradeQueue(next, userId);
  return next;
}

export function clearOfflineTradeQueue(userId?: string | null): void {
  saveOfflineTradeQueue([], userId);
}
