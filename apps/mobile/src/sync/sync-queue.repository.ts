import type { SyncEntity } from "@template/contracts";

import { nextBackoffDelayMs, nowIso } from "@/db/rows";
import type { SqlDatabase } from "@/db/sql-database";
import { ENTITY_TABLES, type QueueOperation, type SyncErrorView } from "./sync-types";

/** Persisted sync queue. One pending operation per entity at most. */
export class SyncQueueRepository {
  constructor(private readonly db: SqlDatabase) {}

  /** Oldest pending operations whose backoff has elapsed. */
  async takeBatch(userId: string, limit: number, now = new Date()): Promise<QueueOperation[]> {
    return this.db.getAllAsync<QueueOperation>(
      `SELECT * FROM sync_operations
        WHERE user_id = ? AND status = 'pending'
          AND (next_attempt_at IS NULL OR next_attempt_at <= ?)
        ORDER BY created_at ASC, rowid ASC
        LIMIT ?`,
      [userId, now.toISOString(), limit]
    );
  }

  /** Deletes an accepted operation and marks its entity as synced. */
  async markApplied(
    operation: Pick<QueueOperation, "operation_id" | "user_id" | "entity_type" | "entity_id">,
    serverUpdatedAt?: string
  ): Promise<void> {
    const table = ENTITY_TABLES[operation.entity_type as SyncEntity];
    await this.db.runAsync("DELETE FROM sync_operations WHERE operation_id = ?", [
      operation.operation_id,
    ]);
    // A newer accepted write makes older failures for the same entity moot.
    await this.db.runAsync(
      `DELETE FROM sync_operations
        WHERE user_id = ? AND entity_type = ? AND entity_id = ? AND status = 'error'`,
      [operation.user_id, operation.entity_type, operation.entity_id]
    );
    await this.markEntity(operation.user_id, table, operation.entity_id, "synced", null);
    if (serverUpdatedAt) {
      await this.db.runAsync(
        `UPDATE ${table} SET server_updated_at = ?, synced_at = ? WHERE id = ?`,
        [serverUpdatedAt, nowIso(), operation.entity_id]
      );
    }
  }

  async markStale(operation: QueueOperation): Promise<void> {
    await this.markApplied(operation);
  }

  async markRejected(operationId: string, reason: string): Promise<void> {
    const row = await this.db.getFirstAsync<QueueOperation>(
      "SELECT * FROM sync_operations WHERE operation_id = ?",
      [operationId]
    );
    if (!row) return;
    const table = ENTITY_TABLES[row.entity_type];
    await this.db.runAsync(
      `UPDATE sync_operations
        SET status = 'error', attempts = attempts + 1, last_error = ?, next_attempt_at = NULL
        WHERE operation_id = ?`,
      [reason, operationId]
    );
    await this.markEntity(row.user_id, table, row.entity_id, "error", reason);
  }

  /** Network / 5xx: keep the operation, back off, retry later. */
  async markTransportFailure(
    operations: QueueOperation[],
    reason: string,
    now = new Date()
  ): Promise<void> {
    for (const operation of operations) {
      const attempts = operation.attempts + 1;
      const nextAttempt = new Date(now.getTime() + nextBackoffDelayMs(attempts)).toISOString();
      await this.db.runAsync(
        `UPDATE sync_operations
          SET attempts = ?, last_error = ?, next_attempt_at = ?
          WHERE operation_id = ?`,
        [attempts, reason, nextAttempt, operation.operation_id]
      );
    }
  }

  async countPending(userId: string): Promise<number> {
    const row = await this.db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) AS count FROM sync_operations WHERE user_id = ? AND status = 'pending'",
      [userId]
    );
    return row?.count ?? 0;
  }

  async listErrors(userId: string): Promise<SyncErrorView[]> {
    const rows = await this.db.getAllAsync<QueueOperation>(
      `SELECT * FROM sync_operations
        WHERE user_id = ? AND status = 'error'
        ORDER BY created_at DESC`,
      [userId]
    );
    return rows.map((row) => ({
      operationId: row.operation_id,
      entityType: row.entity_type,
      action: row.action,
      entityId: row.entity_id,
      reason: row.last_error ?? "",
      attempts: row.attempts,
    }));
  }

  async listPending(userId: string): Promise<QueueOperation[]> {
    return this.db.getAllAsync<QueueOperation>(
      `SELECT * FROM sync_operations
        WHERE user_id = ? AND status = 'pending'
        ORDER BY created_at ASC`,
      [userId]
    );
  }

  /** Moves every failed operation back to pending. */
  async retryErrors(userId: string): Promise<void> {
    const failed = await this.db.getAllAsync<QueueOperation>(
      "SELECT * FROM sync_operations WHERE user_id = ? AND status = 'error'",
      [userId]
    );
    await this.db.withTransactionAsync(async () => {
      for (const row of failed) {
        await this.db.runAsync(
          `UPDATE sync_operations
            SET status = 'pending', attempts = 0, last_error = NULL, next_attempt_at = NULL
            WHERE operation_id = ?`,
          [row.operation_id]
        );
        await this.markEntity(
          userId,
          ENTITY_TABLES[row.entity_type],
          row.entity_id,
          "pending",
          null
        );
      }
    });
  }

  private async markEntity(
    userId: string,
    table: string,
    entityId: string,
    state: "pending" | "synced" | "error",
    error: string | null
  ): Promise<void> {
    await this.db.runAsync(
      `UPDATE ${table} SET sync_state = ?, sync_error = ? WHERE id = ? AND user_id = ?`,
      [state, error, entityId, userId]
    );
  }
}
