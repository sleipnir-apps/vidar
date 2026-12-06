import { useMutation, useQueryClient } from "@tanstack/react-query";

import { logout as requestLogout } from "../../api/endpoints/auth.api";
import { clearDatabase, getDatabase } from "@/db/database";
import { clearSession } from "@/store/session.store";

/**
 * Ends the session. When `eraseLocalData` is true (the user confirmed the
 * warning about unsynced operations) every local table is cleared, so the
 * next account cannot see the previous user's data.
 */
export function useLogout() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, { eraseLocalData: boolean }>({
    mutationFn: async ({ eraseLocalData }) => {
      try {
        await requestLogout();
      } catch {
        // Offline logout must still work: tokens are cleared locally below.
      }
      if (eraseLocalData) {
        const db = await getDatabase();
        await clearDatabase(db);
      }
      await clearSession();
    },
    onSettled: () => {
      queryClient.clear();
    },
  });
}
