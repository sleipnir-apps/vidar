import { AppState } from "react-native";

import { ensureCatalogSynced } from "@/features/exercises/catalog-sync.service";
import {
  downloadFavoriteGifs,
  downloadPinnedGifs,
  enforceCacheLimit,
  refreshMediaPins,
} from "@/features/media/media-cache.service";
import { localWriteEvents } from "@/lib/local-write-events";
import { getNetworkState, isOnline, onNetworkOnline } from "@/store/network.store";
import { refreshSyncStatus, setSyncing } from "@/store/sync-status.store";
import type { SqlDatabase } from "@/db/sql-database";
import { runSync, type SyncRunResult } from "@/sync/sync-engine";
import { httpSyncApi } from "@/sync/sync-api";
import { SyncQueueRepository } from "@/sync/sync-queue.repository";

const LOCAL_WRITE_DEBOUNCE_MS = 500;
/** Keeps an open app in step with edits made on another device. */
const PERIODIC_PULL_MS = 30_000;

let stopCurrent: (() => void) | null = null;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Wires every sync trigger: startup, foreground, network return, local write
 * (short debounce), a periodic pull and the manual button. Only one cycle runs
 * at a time, which `runSync` enforces.
 */
export function startSyncScheduler(db: SqlDatabase, userId: string): () => void {
  stopCurrent?.();
  let stopped = false;

  const cycle = (): void => {
    if (stopped) return;
    void runSyncCycle(db, userId);
  };

  void refreshSyncStatus(db, userId);
  void enforceCacheLimit(db, userId);
  cycle();
  void ensureCatalogSynced(db, userId);

  const stopNetwork = onNetworkOnline(() => {
    cycle();
    void ensureCatalogSynced(db, userId);
    void refreshMediaPins(db, userId).then(() =>
      Promise.all([
        downloadFavoriteGifs(db, userId, getNetworkState().isWifi),
        downloadPinnedGifs(db, userId, isOnline()),
      ])
    );
  });

  const appState = AppState.addEventListener("change", (next) => {
    if (next === "active") cycle();
  });

  const unsubscribeWrites = localWriteEvents.subscribe((options) => {
    if (debounceTimer) clearTimeout(debounceTimer);
    const delay = options.delayMs ?? LOCAL_WRITE_DEBOUNCE_MS;
    debounceTimer = delay <= 0 ? null : setTimeout(cycle, delay);
    if (delay <= 0) cycle();
  });

  const pollTimer = setInterval(cycle, PERIODIC_PULL_MS);

  const stop = (): void => {
    stopped = true;
    stopNetwork();
    appState.remove();
    unsubscribeWrites();
    clearInterval(pollTimer);
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = null;
    if (stopCurrent === stop) stopCurrent = null;
  };
  stopCurrent = stop;
  return stop;
}

export async function runSyncCycle(
  db: SqlDatabase,
  userId: string,
  options: { force?: boolean } = {}
): Promise<SyncRunResult> {
  setSyncing();
  await refreshSyncStatus(db, userId, true);
  const result = await runSync(db, userId, httpSyncApi, {
    isOnline: isOnline(),
    force: options.force,
  });
  await refreshMediaPins(db, userId);
  await downloadFavoriteGifs(db, userId, getNetworkState().isWifi);
  await downloadPinnedGifs(db, userId, isOnline());
  await refreshSyncStatus(db, userId, false);
  return result;
}

/** Manual retry: failed operations become pending again, then a cycle runs. */
export async function syncNow(db: SqlDatabase, userId: string): Promise<SyncRunResult> {
  await new SyncQueueRepository(db).retryErrors(userId);
  return runSyncCycle(db, userId, { force: true });
}
