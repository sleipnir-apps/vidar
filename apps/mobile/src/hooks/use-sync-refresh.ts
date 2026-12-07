import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";

import { getDatabase } from "@/db/database";
import { useSession } from "@/store/session.store";
import { syncNow } from "@/sync/sync-scheduler";

/**
 * Pull-to-refresh for list screens: forces a sync cycle (so edits made on
 * another device show up immediately), then refreshes every local query.
 */
export function useSyncRefresh(): { refreshing: boolean; onRefresh: () => Promise<void> } {
  const queryClient = useQueryClient();
  const { user } = useSession();
  const userId = user?.id ?? "";
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback(async () => {
    if (!userId) return;
    setRefreshing(true);
    try {
      const db = await getDatabase();
      await syncNow(db, userId);
      await queryClient.invalidateQueries();
    } finally {
      setRefreshing(false);
    }
  }, [queryClient, userId]);

  return { refreshing, onRefresh };
}
