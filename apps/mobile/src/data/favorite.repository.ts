import type { ExerciseFavoriteDto } from "@template/contracts";

import { newId, nowIso } from "@/db/rows";
import type { SqlDatabase } from "@/db/sql-database";
import { enqueueOperation } from "@/sync/operation-writer";

interface FavoriteRow {
  id: string;
  user_id: string;
  exercise_id: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  server_updated_at: string | null;
}

export class FavoriteRepository {
  constructor(private readonly db: SqlDatabase) {}

  async isFavorite(userId: string, exerciseId: string): Promise<boolean> {
    const row = await this.db.getFirstAsync<{ id: string }>(
      `SELECT id FROM exercise_favorites
        WHERE user_id = ? AND exercise_id = ? AND deleted_at IS NULL`,
      [userId, exerciseId]
    );
    return row !== null;
  }

  async ids(userId: string): Promise<string[]> {
    const rows = await this.db.getAllAsync<{ exercise_id: string }>(
      "SELECT exercise_id FROM exercise_favorites WHERE user_id = ? AND deleted_at IS NULL",
      [userId]
    );
    return rows.map((row) => row.exercise_id);
  }

  /** Optimistic UI calls this; the local write and the sync op are atomic. */
  async toggle(userId: string, exerciseId: string): Promise<boolean> {
    const existing = await this.db.getFirstAsync<FavoriteRow>(
      `SELECT * FROM exercise_favorites
        WHERE user_id = ? AND exercise_id = ? AND deleted_at IS NULL`,
      [userId, exerciseId]
    );
    const timestamp = nowIso();

    if (existing) {
      await this.db.withTransactionAsync(async () => {
        await this.db.runAsync(
          `UPDATE exercise_favorites
            SET deleted_at = ?, updated_at = ?, sync_state = 'pending', sync_error = NULL
            WHERE id = ?`,
          [timestamp, timestamp, existing.id]
        );
        await enqueueOperation(this.db, {
          userId,
          entityType: "exerciseFavorite",
          entityId: existing.id,
          action: "delete",
          payload: null,
          updatedAt: timestamp,
          deletedAt: timestamp,
        });
      });
      return false;
    }

    const id = newId();
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `INSERT INTO exercise_favorites
          (id, user_id, exercise_id, created_at, updated_at, deleted_at, sync_state)
         VALUES (?, ?, ?, ?, ?, NULL, 'pending')`,
        [id, userId, exerciseId, timestamp, timestamp]
      );
      await enqueueOperation(this.db, {
        userId,
        entityType: "exerciseFavorite",
        entityId: id,
        action: "create",
        payload: { exerciseId, createdAt: timestamp },
        updatedAt: timestamp,
      });
    });
    return true;
  }

  /** Applies a pulled favorite or tombstone. Caller enforces LWW. */
  async applyPull(
    userId: string,
    favorite: ExerciseFavoriteDto,
    serverUpdatedAt: string,
    deletedAt: string | null
  ): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      if (deletedAt === null) {
        // An active favorite is unique per exercise: a pulled create replaces
        // a previously deleted local row for the same exercise.
        await this.db.runAsync(
          `UPDATE exercise_favorites SET deleted_at = updated_at
            WHERE user_id = ? AND exercise_id = ? AND id != ? AND deleted_at IS NULL`,
          [userId, favorite.exerciseId, favorite.id]
        );
      }
      await this.db.runAsync(
        `INSERT INTO exercise_favorites
          (id, user_id, exercise_id, created_at, updated_at, deleted_at,
           sync_state, sync_error, synced_at, server_updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'synced', NULL, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           exercise_id = excluded.exercise_id,
           created_at = excluded.created_at,
           updated_at = excluded.updated_at,
           deleted_at = excluded.deleted_at,
           sync_state = 'synced',
           sync_error = NULL,
           synced_at = excluded.synced_at,
           server_updated_at = excluded.server_updated_at`,
        [
          favorite.id,
          userId,
          favorite.exerciseId,
          favorite.createdAt,
          favorite.updatedAt,
          deletedAt,
          nowIso(),
          serverUpdatedAt,
        ]
      );
    });
  }
}
