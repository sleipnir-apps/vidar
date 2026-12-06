import { useEffect, useState } from "react";

import { getDatabase } from "@/db/database";
import { startNetworkMonitoring } from "@/store/network.store";
import { initSession, useSession } from "@/store/session.store";
import { loadThemeMode } from "@/store/theme.store";
import { resetSyncStatus } from "@/store/sync-status.store";
import { startSyncScheduler } from "@/sync/sync-scheduler";

/** Opens the database and restores the offline session before first paint. */
export function useAppBootstrap(): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    startNetworkMonitoring();
    void Promise.all([getDatabase(), initSession()]).finally(() => setReady(true));
  }, []);

  return ready;
}

/**
 * Starts the per-user runtime: theme, sync triggers and media maintenance.
 * Called once, inside the providers, after the bootstrap.
 */
export function useSessionRuntime(): void {
  const { status, user } = useSession();

  useEffect(() => {
    if (status !== "authenticated" || !user) {
      resetSyncStatus();
      return;
    }
    let stop: (() => void) | null = null;
    let active = true;
    void loadThemeMode(user.id);
    void getDatabase().then((db) => {
      if (active) stop = startSyncScheduler(db, user.id);
    });
    return () => {
      active = false;
      stop?.();
    };
  }, [status, user]);
}
