import type { SyncPushInput, SyncPushResponse, SyncPullResponse } from "@template/contracts";

import { apiClient } from "@/api/client";

export interface SyncApi {
  push(input: SyncPushInput): Promise<SyncPushResponse>;
  pull(cursor: string | undefined, limit: number): Promise<SyncPullResponse>;
}

export const httpSyncApi: SyncApi = {
  push(input) {
    return apiClient<SyncPushResponse>("/sync/push", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },
  pull(cursor, limit) {
    const query = new URLSearchParams({ limit: String(limit) });
    if (cursor) query.set("cursor", cursor);
    return apiClient<SyncPullResponse>(`/sync/pull?${query.toString()}`);
  },
};
