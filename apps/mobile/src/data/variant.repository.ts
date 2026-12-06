import {
  CreateExerciseVariantInputSchema,
  type CreateExerciseVariantInput,
  type ExerciseVariantDto,
} from "@template/contracts";

import { newId, nowIso } from "@/db/rows";
import type { SqlDatabase } from "@/db/sql-database";
import { enqueueOperation } from "@/sync/operation-writer";

export interface LocalVariant {
  id: string;
  exerciseId: string;
  linkedExerciseId: string | null;
  label: string;
  createdAt: string;
  updatedAt: string;
}

interface VariantRow {
  id: string;
  exercise_id: string;
  linked_exercise_id: string | null;
  label: string;
  created_at: string;
  updated_at: string;
}

export class VariantRepository {
  constructor(private readonly db: SqlDatabase) {}

  async list(userId: string, exerciseId: string): Promise<LocalVariant[]> {
    const rows = await this.db.getAllAsync<VariantRow>(
      `SELECT id, exercise_id, linked_exercise_id, label, created_at, updated_at
        FROM exercise_variants
        WHERE user_id = ? AND exercise_id = ? AND deleted_at IS NULL
        ORDER BY created_at ASC`,
      [userId, exerciseId]
    );
    return rows.map((row) => ({
      id: row.id,
      exerciseId: row.exercise_id,
      linkedExerciseId: row.linked_exercise_id,
      label: row.label,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  async create(
    userId: string,
    exerciseId: string,
    input: CreateExerciseVariantInput
  ): Promise<LocalVariant> {
    const parsed = CreateExerciseVariantInputSchema.parse(input);
    const id = newId();
    const timestamp = nowIso();

    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `INSERT INTO exercise_variants
          (id, user_id, exercise_id, linked_exercise_id, label, created_at, updated_at,
           deleted_at, sync_state)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 'pending')`,
        [id, userId, exerciseId, parsed.linkedExerciseId, parsed.label, timestamp, timestamp]
      );
      await enqueueOperation(this.db, {
        userId,
        entityType: "exerciseVariant",
        entityId: id,
        action: "create",
        payload: { ...parsed, exerciseId, createdAt: timestamp },
        updatedAt: timestamp,
      });
    });

    return {
      id,
      exerciseId,
      linkedExerciseId: parsed.linkedExerciseId,
      label: parsed.label,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
  }

  async softDelete(userId: string, id: string): Promise<void> {
    const timestamp = nowIso();
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `UPDATE exercise_variants
          SET deleted_at = ?, updated_at = ?, sync_state = 'pending', sync_error = NULL
          WHERE id = ? AND user_id = ?`,
        [timestamp, timestamp, id, userId]
      );
      await enqueueOperation(this.db, {
        userId,
        entityType: "exerciseVariant",
        entityId: id,
        action: "delete",
        payload: null,
        updatedAt: timestamp,
        deletedAt: timestamp,
      });
    });
  }

  async applyPull(
    userId: string,
    variant: ExerciseVariantDto,
    serverUpdatedAt: string,
    deletedAt: string | null
  ): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `INSERT INTO exercise_variants
          (id, user_id, exercise_id, linked_exercise_id, label, created_at, updated_at,
           deleted_at, sync_state, sync_error, synced_at, server_updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'synced', NULL, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           exercise_id = excluded.exercise_id,
           linked_exercise_id = excluded.linked_exercise_id,
           label = excluded.label,
           created_at = excluded.created_at,
           updated_at = excluded.updated_at,
           deleted_at = excluded.deleted_at,
           sync_state = 'synced',
           sync_error = NULL,
           synced_at = excluded.synced_at,
           server_updated_at = excluded.server_updated_at`,
        [
          variant.id,
          userId,
          variant.exerciseId,
          variant.linkedExerciseId,
          variant.label,
          variant.createdAt,
          variant.updatedAt,
          deletedAt,
          nowIso(),
          serverUpdatedAt,
        ]
      );
    });
  }
}
