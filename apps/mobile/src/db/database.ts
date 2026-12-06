import * as SQLite from "expo-sqlite";

import { fromExpoDatabase } from "./expo-database";
import { runMigrations } from "./migrations";
import type { SqlDatabase } from "./sql-database";

const DATABASE_NAME = "vidar.db";

let databasePromise: Promise<SqlDatabase> | null = null;
let nativeDatabase: SQLite.SQLiteDatabase | null = null;

/** Opens the local database once and runs pending migrations. */
export function getDatabase(): Promise<SqlDatabase> {
  if (!databasePromise) {
    databasePromise = openDatabase().catch((error: unknown) => {
      // On web, OPFS allows a single open access handle per file and origin.
      // Opening in another tab rejects here; reset so a retry can succeed
      // once that tab is closed instead of caching the rejection forever.
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}

async function openDatabase(): Promise<SqlDatabase> {
  const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
  nativeDatabase = db;
  try {
    const database = fromExpoDatabase(db);
    await runMigrations(database);
    return database;
  } catch (error) {
    // A failed open must not leak the native connection: a later retry would
    // open a second handle and make the migrations fail with "database is
    // locked".
    nativeDatabase = null;
    await db.closeAsync().catch(() => undefined);
    throw error;
  }
}

/**
 * Releases the native connection. On web this frees the OPFS access handle so
 * another tab can open the same database.
 */
export async function closeDatabase(): Promise<void> {
  const pending = databasePromise;
  databasePromise = null;
  if (pending) {
    await pending.catch(() => undefined);
  }
  if (nativeDatabase) {
    await nativeDatabase.closeAsync();
    nativeDatabase = null;
  }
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
