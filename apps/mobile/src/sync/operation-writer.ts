import type { SyncAction, SyncEntity } from "@template/contracts";

import { newId, nowIso } from "@/db/rows";
import type { SqlDatabase } from "@/db/sql-database";

export interface EnqueueOperationInput {
  userId: string;
  entityType: SyncEntity;
  entityId: string;
  action: SyncAction;
  /** Full entity payload, serialised as-is. Null for a delete. */
  payload: unknown;
  updatedAt?: string;
  deletedAt?: string | null;
}

interface ExistingRow {
  action: SyncAction;
}

/**
 * Writes one sync operation. Must be called inside the same transaction as
 * the local write it describes.
 *
 * Collapses repeated writes on the same entity: a create followed by updates
 * stays one `create` carrying the latest payload, and a delete supersedes
 * every pending operation for that entity. That keeps the queue short and
 * makes an offline editing burst a single round-trip.
 */
export async function enqueueOperation(
  db: SqlDatabase,
  input: EnqueueOperationInput
): Promise<string> {
  const existing = await db.getAllAsync<ExistingRow>(
    `SELECT action FROM sync_operations
      WHERE user_id = ? AND entity_type = ? AND entity_id = ? AND status = 'pending'`,
    [input.userId, input.entityType, input.entityId]
  );

  let action: SyncAction = input.action;
  if (input.action !== "delete" && existing.some((row) => row.action === "create")) {
    action = "create";
  }

  await db.runAsync(
    `DELETE FROM sync_operations
      WHERE user_id = ? AND entity_type = ? AND entity_id = ? AND status = 'pending'`,
    [input.userId, input.entityType, input.entityId]
  );

  const operationId = newId();
  const createdAt = nowIso();
  await db.runAsync(
    `INSERT INTO sync_operations
      (operation_id, user_id, entity_type, entity_id, action, payload, updated_at,
       deleted_at, attempts, status, last_error, next_attempt_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'pending', NULL, NULL, ?)`,
    [
      operationId,
      input.userId,
      input.entityType,
      input.entityId,
      action,
      input.payload === null || input.payload === undefined ? null : JSON.stringify(input.payload),
      input.updatedAt ?? createdAt,
      input.deletedAt ?? null,
      createdAt,
    ]
  );

  return operationId;
}
