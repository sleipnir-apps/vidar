import {
  ExerciseDtoSchema,
  ExerciseFavoriteDtoSchema,
  ExerciseVariantDtoSchema,
  RoutineDtoSchema,
  SessionDtoSchema,
  UserSettingsDtoSchema,
  WorkoutTemplateDtoSchema,
  type SyncPullResponse,
} from "@template/contracts";

import { FavoriteRepository } from "@/data/favorite.repository";
import { ExerciseRepository } from "@/data/exercise.repository";
import { RoutineRepository } from "@/data/routine.repository";
import { SessionRepository } from "@/data/session.repository";
import { SettingsRepository } from "@/data/settings.repository";
import { SyncStateRepository } from "@/data/sync-state.repository";
import { VariantRepository } from "@/data/variant.repository";
import { WorkoutTemplateRepository } from "@/data/workout-template.repository";
import type { SqlDatabase } from "@/db/sql-database";
import { labels } from "@/i18n/labels.fr";
import { remoteChangeEvents } from "@/lib/remote-change-events";
import { ENTITY_TABLES } from "./sync-types";

interface LocalVersion {
  updated_at: string;
  sync_state: string;
  status?: string;
}

/** Last-write-wins: never overwrite a strictly newer local edit. */
export async function shouldApplyChange(
  db: SqlDatabase,
  userId: string,
  entityType: keyof typeof ENTITY_TABLES,
  id: string,
  incomingUpdatedAt: string,
  incomingStatus?: string
): Promise<boolean> {
  const table = ENTITY_TABLES[entityType];
  const local = await db.getFirstAsync<LocalVersion>(
    `SELECT updated_at, sync_state${entityType === "session" ? ", status" : ""} FROM ${table} WHERE id = ? ${
      entityType === "exercise" ? "AND (user_id = ? OR source = 'catalog')" : "AND user_id = ?"
    }`,
    [id, userId]
  );
  if (!local) return true;
  // A finished workout is final on this device: an older in-progress copy can
  // never resurrect it.
  if (
    entityType === "session" &&
    incomingStatus === "in_progress" &&
    local.status !== "in_progress"
  ) {
    return false;
  }
  if (local.updated_at > incomingUpdatedAt) return false;
  if (local.updated_at === incomingUpdatedAt && local.sync_state !== "synced") return false;
  return true;
}

/**
 * Applies every change of one pull page. Throws on invalid payloads so the
 * caller's transaction (and the cursor) rolls back instead of acknowledging
 * data it could not store.
 */
export async function applyPullPage(
  db: SqlDatabase,
  userId: string,
  changes: SyncPullResponse["changes"]
): Promise<void> {
  const exercises = new ExerciseRepository(db);
  const variants = new VariantRepository(db);
  const favorites = new FavoriteRepository(db);
  const templates = new WorkoutTemplateRepository(db);
  const routines = new RoutineRepository(db);
  const sessions = new SessionRepository(db);
  const settings = new SettingsRepository(db);

  for (const change of changes.exercise) {
    const exercise = ExerciseDtoSchema.parse(change.data);
    if (exercise.source !== "custom") continue;
    if (!(await shouldApplyChange(db, userId, "exercise", change.id, exercise.updatedAt))) continue;
    await exercises.applyPull(userId, exercise, change.serverUpdatedAt, change.deletedAt);
  }

  for (const change of changes.exerciseVariant) {
    const variant = ExerciseVariantDtoSchema.parse(change.data);
    if (!(await shouldApplyChange(db, userId, "exerciseVariant", change.id, variant.updatedAt))) {
      continue;
    }
    await variants.applyPull(userId, variant, change.serverUpdatedAt, change.deletedAt);
  }

  for (const change of changes.exerciseFavorite) {
    const favorite = ExerciseFavoriteDtoSchema.parse(change.data);
    if (!(await shouldApplyChange(db, userId, "exerciseFavorite", change.id, favorite.updatedAt))) {
      continue;
    }
    await favorites.applyPull(userId, favorite, change.serverUpdatedAt, change.deletedAt);
  }

  for (const change of changes.workoutTemplate) {
    const template = WorkoutTemplateDtoSchema.parse(change.data);
    if (!(await shouldApplyChange(db, userId, "workoutTemplate", change.id, template.updatedAt))) {
      continue;
    }
    await templates.applyPull(userId, template, change.serverUpdatedAt, change.deletedAt);
  }

  for (const change of changes.routine) {
    const routine = RoutineDtoSchema.parse(change.data);
    if (!(await shouldApplyChange(db, userId, "routine", change.id, routine.updatedAt))) continue;
    await routines.applyPull(userId, routine, change.serverUpdatedAt, change.deletedAt);
  }

  for (const change of changes.session) {
    const session = SessionDtoSchema.parse(change.data);
    if (
      !(await shouldApplyChange(
        db,
        userId,
        "session",
        change.id,
        session.updatedAt,
        session.status
      ))
    ) {
      continue;
    }
    await sessions.applyPull(userId, session, change.serverUpdatedAt, change.deletedAt);
  }

  for (const change of changes.settings) {
    const value = UserSettingsDtoSchema.parse(change.data);
    if (!(await shouldApplyChange(db, userId, "settings", change.id, value.updatedAt))) continue;
    await settings.applyPull(userId, value, change.serverUpdatedAt, change.deletedAt);
  }
}

/**
 * Pulls pages until `hasMore` is false. Each page is applied and its cursor
 * saved in one transaction.
 */
export async function pullAll(
  db: SqlDatabase,
  userId: string,
  pull: (cursor: string | undefined, limit: number) => Promise<SyncPullResponse>,
  limit = 500
): Promise<number> {
  const state = new SyncStateRepository(db);
  let cursor = (await state.get(userId)).cursor ?? undefined;
  let applied = 0;

  for (;;) {
    const response = await pull(cursor, limit);
    await db.withTransactionAsync(async () => {
      await applyPullPage(db, userId, response.changes);
      if (response.nextCursor) {
        await state.setCursor(userId, response.nextCursor);
      }
    });
    applied += countChanges(response);
    if (!response.hasMore) break;
    if (!response.nextCursor || response.nextCursor === cursor) {
      throw new Error(labels.sync.paginationStuck);
    }
    cursor = response.nextCursor;
  }

  // Two devices may each have activated a loop. Keep the most recently updated
  // active one and archive the others, queuing the resolution for the server.
  await db.withTransactionAsync(async () => {
    await new RoutineRepository(db).reconcileActiveRoutines(userId);
  });

  if (applied > 0) remoteChangeEvents.emit();
  return applied;
}

function countChanges(response: SyncPullResponse): number {
  return Object.values(response.changes).reduce((total, list) => total + list.length, 0);
}
