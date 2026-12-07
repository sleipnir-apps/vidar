import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";

import { closeDatabase, getDatabase } from "@/db/database";
import { remoteChangeEvents } from "@/lib/remote-change-events";
import { startNetworkMonitoring } from "@/store/network.store";
import { initSession, useSession } from "@/store/session.store";
import { loadThemeMode } from "@/store/theme.store";
import { resetSyncStatus } from "@/store/sync-status.store";
import { startSyncScheduler } from "@/sync/sync-scheduler";

export interface AppBootstrapState {
  ready: boolean;
  /** True when the local database could not be opened (another tab on web). */
  databaseError: boolean;
  retryDatabase: () => void;
}

/** Opens the database and restores the offline session before first paint. */
export function useAppBootstrap(): AppBootstrapState {
  const [sessionReady, setSessionReady] = useState(false);
  const [databaseStatus, setDatabaseStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    startNetworkMonitoring();
    let active = true;
    void initSession()
      .catch(() => undefined)
      .finally(() => {
        if (active) setSessionReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setDatabaseStatus("loading");
    void getDatabase()
      .then(() => {
        if (active) setDatabaseStatus("ready");
      })
      .catch(() => {
        if (active) setDatabaseStatus("error");
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  const retryDatabase = useCallback(() => {
    // On web a stale OPFS handle can survive the failed open (Fast Refresh or
    // a tab that was just closed); a reload is the only reliable release.
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.location.reload();
      return;
    }
    // Release any half-open handle before retrying natively.
    void closeDatabase()
      .catch(() => undefined)
      .then(() => setAttempt((value) => value + 1));
  }, []);

  return {
    ready: sessionReady && databaseStatus !== "loading",
    databaseError: databaseStatus === "error",
    retryDatabase,
  };
}

/**
 * Starts the per-user runtime: theme, sync triggers and media maintenance.
 * Called once, inside the providers, after the bootstrap.
 */
export function useSessionRuntime(): void {
  const { status, user } = useSession();
  const queryClient = useQueryClient();

  // A pull may have written what any open screen is displaying.
  useEffect(
    () =>
      remoteChangeEvents.subscribe(() => {
        void queryClient.invalidateQueries();
      }),
    [queryClient]
  );

  useEffect(() => {
    if (status !== "authenticated" || !user) {
      resetSyncStatus();
      return;
    }
    let stop: (() => void) | null = null;
    let active = true;
    void loadThemeMode(user.id).catch(() => undefined);
    void getDatabase()
      .then((db) => {
        if (active) stop = startSyncScheduler(db, user.id);
      })
      .catch(() => undefined);
    return () => {
      active = false;
      stop?.();
    };
  }, [status, user]);
}
