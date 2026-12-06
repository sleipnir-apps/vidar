import { useSyncExternalStore } from "react";

import { SyncStateRepository } from "@/data/sync-state.repository";
import type { SqlDatabase } from "@/db/sql-database";
import { SyncQueueRepository } from "@/sync/sync-queue.repository";
import type { SyncErrorView } from "@/sync/sync-types";
import { getNetworkState } from "./network.store";

export type SyncPhase = "idle" | "syncing" | "offline" | "error";

export interface SyncStatusState {
  phase: SyncPhase;
  pending: number;
  errors: SyncErrorView[];
  lastSyncAt: string | null;
  lastError: string | null;
}

let state: SyncStatusState = {
  phase: "idle",
  pending: 0,
  errors: [],
  lastSyncAt: null,
  lastError: null,
};
const listeners = new Set<() => void>();

function emit(next: Partial<SyncStatusState>): void {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

export function setSyncing(): void {
  emit({ phase: "syncing" });
}

export async function refreshSyncStatus(
  db: SqlDatabase,
  userId: string,
  syncing = false
): Promise<void> {
  const queue = new SyncQueueRepository(db);
  const syncState = new SyncStateRepository(db);
  const [pending, errors, row] = await Promise.all([
    queue.countPending(userId),
    queue.listErrors(userId),
    syncState.get(userId),
  ]);
  const online = getNetworkState().online;

  let phase: SyncPhase = "idle";
  if (online === false) phase = "offline";
  else if (syncing) phase = "syncing";
  else if (errors.length > 0 || row.last_error) phase = "error";

  emit({
    phase,
    pending,
    errors,
    lastSyncAt: row.last_sync_at,
    lastError: row.last_error,
  });
}

export const syncStatusStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getSnapshot(): SyncStatusState {
    return state;
  },
};

export function useSyncStatus(): SyncStatusState {
  return useSyncExternalStore(
    syncStatusStore.subscribe,
    syncStatusStore.getSnapshot,
    syncStatusStore.getSnapshot
  );
}

export function resetSyncStatus(): void {
  emit({ phase: "idle", pending: 0, errors: [], lastSyncAt: null, lastError: null });
}
