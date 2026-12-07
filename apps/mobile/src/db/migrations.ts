import type { SqlDatabase } from "./sql-database";

export interface Migration {
  version: number;
  name: string;
  statements: string[];
}

/**
 * The local schema, versioned. A migration is append-only: never edit an
 * applied migration, add a new one.
 *
 * Dates are ISO-8601 strings, JSON payloads are JSON text, and booleans are
 * integers (0/1), matching what SQLite can index and compare reliably.
 */
export const migrations: Migration[] = [
  {
    version: 1,
    name: "initial",
    statements: [
      `CREATE TABLE exercises (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        source TEXT NOT NULL CHECK (source IN ('catalog', 'custom')),
        name TEXT NOT NULL,
        search_text TEXT NOT NULL,
        type TEXT NOT NULL,
        body_part TEXT NOT NULL,
        equipment TEXT NOT NULL,
        target TEXT NOT NULL,
        muscle_group TEXT NOT NULL,
        secondary_muscles TEXT NOT NULL,
        instructions TEXT NOT NULL,
        instruction_steps TEXT NOT NULL,
        tracking_type TEXT NOT NULL,
        image TEXT,
        gif_url TEXT,
        attribution TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        sync_state TEXT NOT NULL DEFAULT 'synced',
        sync_error TEXT,
        synced_at TEXT,
        server_updated_at TEXT
      )`,
      `CREATE INDEX exercises_source_idx ON exercises (user_id, source)`,
      `CREATE INDEX exercises_body_part_idx ON exercises (body_part)`,
      `CREATE INDEX exercises_equipment_idx ON exercises (equipment)`,
      `CREATE INDEX exercises_target_idx ON exercises (target)`,
      `CREATE INDEX exercises_tracking_idx ON exercises (tracking_type)`,
      `CREATE INDEX exercises_updated_idx ON exercises (updated_at)`,

      `CREATE TABLE exercise_muscles (
        exercise_id TEXT NOT NULL,
        muscle TEXT NOT NULL,
        is_secondary INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (exercise_id, muscle, is_secondary)
      )`,
      `CREATE INDEX exercise_muscles_muscle_idx ON exercise_muscles (muscle)`,

      `CREATE TABLE exercise_variants (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        exercise_id TEXT NOT NULL,
        linked_exercise_id TEXT,
        label TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        sync_state TEXT NOT NULL DEFAULT 'synced',
        sync_error TEXT,
        synced_at TEXT,
        server_updated_at TEXT
      )`,
      `CREATE INDEX exercise_variants_exercise_idx ON exercise_variants (user_id, exercise_id)`,

      `CREATE TABLE exercise_favorites (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        exercise_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        sync_state TEXT NOT NULL DEFAULT 'synced',
        sync_error TEXT,
        synced_at TEXT,
        server_updated_at TEXT
      )`,
      `CREATE UNIQUE INDEX exercise_favorites_active_idx
        ON exercise_favorites (user_id, exercise_id) WHERE deleted_at IS NULL`,

      `CREATE TABLE workout_templates (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        sync_state TEXT NOT NULL DEFAULT 'synced',
        sync_error TEXT,
        synced_at TEXT,
        server_updated_at TEXT
      )`,
      `CREATE INDEX workout_templates_user_idx ON workout_templates (user_id)`,

      `CREATE TABLE routines (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        status TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        sync_state TEXT NOT NULL DEFAULT 'synced',
        sync_error TEXT,
        synced_at TEXT,
        server_updated_at TEXT
      )`,
      `CREATE INDEX routines_user_idx ON routines (user_id)`,

      `CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        template_id TEXT,
        routine_id TEXT,
        status TEXT NOT NULL,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        data TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        sync_state TEXT NOT NULL DEFAULT 'synced',
        sync_error TEXT,
        synced_at TEXT,
        server_updated_at TEXT
      )`,
      `CREATE INDEX sessions_user_started_idx ON sessions (user_id, started_at DESC)`,

      `CREATE TABLE session_sets (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        exercise_id TEXT NOT NULL,
        block_id TEXT NOT NULL,
        set_index INTEGER NOT NULL,
        kind TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX session_sets_session_idx ON session_sets (session_id, set_index)`,

      `CREATE TABLE session_set_segments (
        id TEXT PRIMARY KEY,
        set_id TEXT NOT NULL,
        segment_index INTEGER NOT NULL,
        data TEXT NOT NULL
      )`,
      `CREATE INDEX session_segments_set_idx ON session_set_segments (set_id, segment_index)`,

      `CREATE TABLE user_settings (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL UNIQUE,
        theme_mode TEXT NOT NULL DEFAULT 'system',
        media_budget_mb INTEGER NOT NULL DEFAULT 150,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        sync_state TEXT NOT NULL DEFAULT 'synced',
        sync_error TEXT,
        synced_at TEXT,
        server_updated_at TEXT
      )`,

      `CREATE TABLE app_settings (
        user_id TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        PRIMARY KEY (user_id, key)
      )`,

      `CREATE TABLE media_cache (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        exercise_id TEXT NOT NULL,
        remote_path TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('image', 'gif')),
        local_uri TEXT,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending',
        pinned INTEGER NOT NULL DEFAULT 0,
        last_used_at TEXT NOT NULL,
        downloaded_at TEXT,
        UNIQUE (user_id, remote_path)
      )`,
      `CREATE INDEX media_cache_lru_idx ON media_cache (pinned, last_used_at)`,

      `CREATE TABLE sync_operations (
        operation_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        entity_type TEXT NOT NULL,
        entity_id TEXT NOT NULL,
        action TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete')),
        payload TEXT,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        attempts INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'error')),
        last_error TEXT,
        next_attempt_at TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE INDEX sync_operations_pending_idx
        ON sync_operations (user_id, status, created_at)`,
      `CREATE INDEX sync_operations_entity_idx
        ON sync_operations (user_id, entity_type, entity_id)`,

      `CREATE TABLE sync_state (
        user_id TEXT PRIMARY KEY,
        cursor TEXT,
        last_sync_at TEXT,
        last_error TEXT,
        catalog_total INTEGER,
        catalog_page INTEGER NOT NULL DEFAULT 1,
        catalog_synced_at TEXT
      )`,
    ],
  },
  {
    version: 2,
    name: "templates_and_loops",
    statements: [
      // Templates gain a note and normalized block/item/set children. The
      // `data` JSON column is kept as a readable aggregate for older rows.
      `ALTER TABLE workout_templates ADD COLUMN note TEXT NOT NULL DEFAULT ''`,

      `CREATE TABLE workout_blocks (
        id TEXT PRIMARY KEY,
        template_id TEXT NOT NULL,
        position INTEGER NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('single', 'superset', 'circuit')),
        rounds INTEGER NOT NULL DEFAULT 1,
        rest_after_block_sec INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE INDEX workout_blocks_template_idx ON workout_blocks (template_id, position)`,

      `CREATE TABLE workout_items (
        id TEXT PRIMARY KEY,
        block_id TEXT NOT NULL,
        position INTEGER NOT NULL,
        exercise_id TEXT NOT NULL,
        fallback_variant_id TEXT,
        note TEXT,
        rest_sec INTEGER
      )`,
      `CREATE INDEX workout_items_block_idx ON workout_items (block_id, position)`,
      `CREATE INDEX workout_items_exercise_idx ON workout_items (exercise_id)`,

      `CREATE TABLE workout_sets (
        id TEXT PRIMARY KEY,
        item_id TEXT NOT NULL,
        position INTEGER NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('warmup', 'work')),
        rest_sec INTEGER,
        target_reps INTEGER,
        target_weight_kg REAL,
        target_duration_sec INTEGER,
        target_distance_m REAL
      )`,
      `CREATE INDEX workout_sets_item_idx ON workout_sets (item_id, position)`,

      // Loops: ordered entries with stable ids (sessions reference an entry),
      // an explicit cursor and a completed state for finite loops.
      `ALTER TABLE routines ADD COLUMN is_cyclic INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE routines ADD COLUMN cursor_index INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE routines ADD COLUMN cycle_count INTEGER NOT NULL DEFAULT 0`,
      `CREATE TABLE routine_entries (
        id TEXT PRIMARY KEY,
        routine_id TEXT NOT NULL,
        position INTEGER NOT NULL,
        workout_template_id TEXT NOT NULL
      )`,
      `CREATE INDEX routine_entries_routine_idx ON routine_entries (routine_id, position)`,

      // Sessions: link to the loop entry they were launched for.
      `ALTER TABLE sessions ADD COLUMN loop_id TEXT`,
      `ALTER TABLE sessions ADD COLUMN loop_entry_id TEXT`,
      `ALTER TABLE sessions ADD COLUMN counted_in_loop INTEGER NOT NULL DEFAULT 0`,
      `CREATE INDEX sessions_calendar_idx ON sessions (user_id, status, started_at)`,
      `CREATE INDEX sessions_loop_idx ON sessions (user_id, loop_id)`,
    ],
  },
  {
    version: 3,
    name: "live_session",
    statements: [
      // Performed sets need their position inside the exercise to replay the
      // same slot next time; the old `set_index` was global to the session.
      `ALTER TABLE session_sets ADD COLUMN exercise_set_index INTEGER`,
      `CREATE INDEX session_sets_exercise_idx ON session_sets (exercise_id)`,
      `CREATE INDEX session_sets_session_exercise_idx
        ON session_sets (session_id, exercise_id)`,
      // Pre-fill, records and comparison all walk finished sessions newest
      // first, optionally for one template or one exercise.
      `CREATE INDEX sessions_finished_idx ON sessions (user_id, status, finished_at DESC)`,
      `CREATE INDEX sessions_template_idx ON sessions (user_id, template_id, started_at DESC)`,
    ],
  },
];

export const LATEST_SCHEMA_VERSION = migrations.reduce(
  (latest, migration) => Math.max(latest, migration.version),
  0
);

/**
 * Applies pending migrations in order, then records the version both in
 * `schema_version` (auditable history) and `PRAGMA user_version` (fast check).
 */
export async function runMigrations(db: SqlDatabase): Promise<number> {
  // Another handle (an older app instance, a Fast Refresh, a media worker)
  // may still hold the write lock while the app restarts. Wait for it instead
  // of failing the whole bootstrap with "database is locked".
  await db.execAsync("PRAGMA busy_timeout = 5000;");
  await db.execAsync("PRAGMA journal_mode = WAL;");
  await db.execAsync(
    `CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    )`
  );

  const applied = await db.getFirstAsync<{ version: number | null }>(
    "SELECT MAX(version) AS version FROM schema_version"
  );
  let current = applied?.version ?? 0;

  for (const migration of migrations) {
    if (migration.version <= current) continue;

    await db.withTransactionAsync(async () => {
      for (const statement of migration.statements) {
        await db.execAsync(statement);
      }
      await db.runAsync("INSERT INTO schema_version (version, name, applied_at) VALUES (?, ?, ?)", [
        migration.version,
        migration.name,
        new Date().toISOString(),
      ]);
    });

    current = migration.version;
  }

  await db.execAsync(`PRAGMA user_version = ${LATEST_SCHEMA_VERSION}`);
  return current;
}
