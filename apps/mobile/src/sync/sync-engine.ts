import { SyncOperationSchema, type SyncOperation } from "@template/contracts";

import { SettingsRepository } from "@/data/settings.repository";
import { SyncStateRepository } from "@/data/sync-state.repository";
import type { SqlDatabase } from "@/db/sql-database";
import { labels } from "@/i18n/labels.fr";
import { pullAll } from "./sync-apply";
import type { SyncApi } from "./sync-api";
import { SyncQueueRepository } from "./sync-queue.repository";
import type { QueueOperation } from "./sync-types";

export const DEFAULT_PUSH_BATCH_SIZE = 50;

export interface SyncRunResult {
  status: "ok" | "offline" | "error";
  pushed: number;
  pulled: number;
  error?: string;
}

export interface RunSyncOptions {
  isOnline: boolean;
  batchSize?: number;
  pullLimit?: number;
  /**
   * Wait for the current cycle, then start a fresh one. A manual refresh must
   * not silently join a cycle that started before the trigger.
   */
  force?: boolean;
}

const running = new Map<string, Promise<SyncRunResult>>();

/** Serialises sync cycles: triggers can fire together, one cycle runs. */
export function runSync(
  db: SqlDatabase,
  userId: string,
  api: SyncApi,
  options: RunSyncOptions
): Promise<SyncRunResult> {
  if (!options.isOnline) {
    return Promise.resolve({ status: "offline", pushed: 0, pulled: 0 });
  }
  const inFlight = running.get(userId);
  if (inFlight) {
    if (!options.force) return inFlight;
    return inFlight.then(() => runSync(db, userId, api, { ...options, force: false }));
  }

  const cycle = executeCycle(db, userId, api, options).finally(() => {
    running.delete(userId);
  });
  running.set(userId, cycle);
  return cycle;
}

async function executeCycle(
  db: SqlDatabase,
  userId: string,
  api: SyncApi,
  options: RunSyncOptions
): Promise<SyncRunResult> {
  const state = new SyncStateRepository(db);
  try {
    const pushed = await pushQueued(db, userId, api, options.batchSize ?? DEFAULT_PUSH_BATCH_SIZE);
    const pulled = await pullAll(
      db,
      userId,
      (cursor, limit) => api.pull(cursor, limit),
      options.pullLimit ?? 500
    );
    await state.markSuccess(userId);
    return { status: "ok", pushed, pulled };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await state.markError(userId, message);
    return { status: "error", pushed: 0, pulled: 0, error: message };
  }
}

/** Pushes every due pending operation, oldest first, in bounded batches. */
export async function pushQueued(
  db: SqlDatabase,
  userId: string,
  api: SyncApi,
  batchSize = DEFAULT_PUSH_BATCH_SIZE
): Promise<number> {
  const queue = new SyncQueueRepository(db);
  const settings = new SettingsRepository(db);
  const clientId = await settings.getClientId(userId);
  let pushed = 0;

  for (let round = 0; round < 100; round += 1) {
    const batch = await queue.takeBatch(userId, Math.min(batchSize, 100));
    if (batch.length === 0) break;

    const valid: Array<{ row: QueueOperation; operation: SyncOperation }> = [];
    for (const row of batch) {
      const candidate = {
        operationId: row.operation_id,
        entityType: row.entity_type,
        entityId: row.entity_id,
        action: row.action,
        updatedAt: row.updated_at,
        deletedAt: row.deleted_at,
        payload: row.payload === null ? null : (JSON.parse(row.payload) as unknown),
      };
      const parsed = SyncOperationSchema.safeParse(candidate);
      if (!parsed.success) {
        await queue.markRejected(row.operation_id, labels.sync.invalidLocal);
        continue;
      }
      valid.push({ row, operation: parsed.data });
    }
    if (valid.length === 0) continue;

    try {
      const response = await api.push({
        clientId,
        operations: valid.map((entry) => entry.operation),
      });
      const byId = new Map(response.results.map((result) => [result.operationId, result]));

      for (const { row, operation } of valid) {
        const result = byId.get(operation.operationId);
        if (!result) {
          throw new Error(labels.sync.notAcknowledged);
        }
        if (result.status === "rejected") {
          await queue.markRejected(row.operation_id, result.reason ?? labels.sync.rejected);
        } else {
          await queue.markApplied(row, result.serverUpdatedAt);
          pushed += 1;
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await queue.markTransportFailure(
        valid.map((entry) => entry.row),
        message
      );
      throw error;
    }
  }

  return pushed;
}
