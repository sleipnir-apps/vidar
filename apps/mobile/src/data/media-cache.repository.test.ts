import { beforeEach, expect, test } from "bun:test";

import { MediaCacheRepository, mediaCacheId } from "@/data/media-cache.repository";
import { runMigrations } from "@/db/migrations";
import { createTestDatabase, type TestDatabase } from "@/test/sqlite-test-database";

const USER_ID = "user-1";

let db: TestDatabase;
let cache: MediaCacheRepository;

beforeEach(async () => {
  db = createTestDatabase();
  await runMigrations(db);
  cache = new MediaCacheRepository(db);
});

async function seed(path: string, exerciseId: string, size: number, lastUsed: string) {
  await cache.registerPending(USER_ID, exerciseId, path, "image");
  const id = mediaCacheId(path);
  await cache.markReady(id, `file:///cache/${id}`, size);
  await db.runAsync("UPDATE media_cache SET last_used_at = ? WHERE id = ?", [lastUsed, id]);
  return id;
}

test("cache usage sums ready entries", async () => {
  await seed("/media/a.jpg", "e1", 100, "2026-01-01T10:00:00.000Z");
  await seed("/media/b.jpg", "e2", 250, "2026-01-01T10:00:01.000Z");
  expect(await cache.totalSize(USER_ID)).toBe(350);
});

test("eviction candidates are unpinned and least recently used first", async () => {
  await seed("/media/a.jpg", "e1", 100, "2026-01-01T10:00:02.000Z");
  await seed("/media/b.jpg", "e2", 100, "2026-01-01T10:00:00.000Z");
  await seed("/media/c.jpg", "e3", 100, "2026-01-01T10:00:01.000Z");

  await cache.setPins(USER_ID, ["e1"]);

  const candidates = await cache.evictionCandidates(USER_ID);
  expect(candidates.map((row) => row.exercise_id)).toEqual(["e2", "e3"]);
});

test("unpinning makes an entry eligible again", async () => {
  await seed("/media/a.jpg", "e1", 100, "2026-01-01T10:00:00.000Z");
  await cache.setPins(USER_ID, ["e1"]);
  expect(await cache.evictionCandidates(USER_ID)).toHaveLength(0);

  await cache.setPins(USER_ID, []);
  expect(await cache.evictionCandidates(USER_ID)).toHaveLength(1);
});

test("pinnedExerciseIds lists the exercises the pin query keeps cached", async () => {
  await seed("/media/a.jpg", "e1", 100, "2026-01-01T10:00:00.000Z");
  await seed("/media/b.jpg", "e2", 100, "2026-01-01T10:00:00.000Z");
  await cache.setPins(USER_ID, ["e1", "e2"]);
  expect((await cache.pinnedExerciseIds(USER_ID)).sort()).toEqual(["e1", "e2"]);

  await cache.setPins(USER_ID, ["e2"]);
  expect(await cache.pinnedExerciseIds(USER_ID)).toEqual(["e2"]);
});
