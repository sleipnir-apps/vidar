import { expect, test } from "bun:test";

import { LATEST_SCHEMA_VERSION, runMigrations } from "@/db/migrations";
import { createTestDatabase } from "@/test/sqlite-test-database";

test("migrates an empty database to the latest schema", async () => {
  const db = createTestDatabase();
  try {
    const version = await runMigrations(db);
    expect(version).toBe(LATEST_SCHEMA_VERSION);

    const tables = await db.getAllAsync<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table'"
    );
    const names = tables.map((table) => table.name);
    expect(names).toContain("exercises");
    expect(names).toContain("exercise_variants");
    expect(names).toContain("exercise_favorites");
    expect(names).toContain("sync_operations");
    expect(names).toContain("sync_state");
    expect(names).toContain("media_cache");

    const applied = await db.getFirstAsync<{ version: number }>(
      "SELECT MAX(version) AS version FROM schema_version"
    );
    expect(applied?.version).toBe(LATEST_SCHEMA_VERSION);
    const pragma = await db.getFirstAsync<{ user_version: number }>("PRAGMA user_version");
    expect(pragma?.user_version).toBe(LATEST_SCHEMA_VERSION);
  } finally {
    db.close();
  }
});

test("running migrations again is a no-op", async () => {
  const db = createTestDatabase();
  try {
    await runMigrations(db);
    const before = await db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) AS count FROM schema_version"
    );
    await runMigrations(db);
    const after = await db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) AS count FROM schema_version"
    );
    expect(after?.count).toBe(before?.count ?? -1);
  } finally {
    db.close();
  }
});
