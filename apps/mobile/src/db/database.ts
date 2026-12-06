import * as SQLite from "expo-sqlite";

import { fromExpoDatabase } from "./expo-database";
import { runMigrations } from "./migrations";
import type { SqlDatabase } from "./sql-database";

const DATABASE_NAME = "vidar.db";

let databasePromise: Promise<SqlDatabase> | null = null;

/** Opens the local database once and runs pending migrations. */
export function getDatabase(): Promise<SqlDatabase> {
  if (!databasePromise) {
    databasePromise = SQLite.openDatabaseAsync(DATABASE_NAME).then(async (db) => {
      const database = fromExpoDatabase(db);
      await runMigrations(database);
      return database;
    });
  }
  return databasePromise;
}

/** Only used by tests and by the "erase local data" logout path. */
export async function closeDatabase(): Promise<void> {
  databasePromise = null;
}

/**
 * Deletes every synced entity and user-owned table. Catalog rows are part of
 * the local cache too, so a logout leaves no account data behind.
 */
export async function clearDatabase(db: SqlDatabase): Promise<void> {
  await db.withTransactionAsync(async () => {
    const tables = [
      "session_set_segments",
      "session_sets",
      "sessions",
      "routines",
      "workout_templates",
      "exercise_favorites",
      "exercise_variants",
      "exercise_muscles",
      "exercises",
      "user_settings",
      "app_settings",
      "media_cache",
      "sync_operations",
      "sync_state",
    ];
    for (const table of tables) {
      await db.runAsync(`DELETE FROM ${table}`);
    }
  });
}
