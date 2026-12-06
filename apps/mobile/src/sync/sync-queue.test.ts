import { beforeEach, expect, test } from "bun:test";

import { runMigrations } from "@/db/migrations";
import { nextBackoffDelayMs } from "@/db/rows";
import { enqueueOperation } from "@/sync/operation-writer";
import { SyncQueueRepository } from "@/sync/sync-queue.repository";
import { createTestDatabase, type TestDatabase } from "@/test/sqlite-test-database";

const USER_ID = "user-1";

let db: TestDatabase;
let queue: SyncQueueRepository;

beforeEach(async () => {
  db = createTestDatabase();
  await runMigrations(db);
  queue = new SyncQueueRepository(db);
});

async function enqueue(entityId: string, action: "create" | "update" | "delete", at: string) {
  return enqueueOperation(db, {
    userId: USER_ID,
    entityType: "exercise",
    entityId,
    action,
    payload: action === "delete" ? null : { name: entityId },
    updatedAt: at,
  });
}

test("pending operations are taken oldest first", async () => {
  await enqueue("a", "create", "2026-01-01T10:00:00.000Z");
  await enqueue("b", "create", "2026-01-01T10:00:01.000Z");

  const batch = await queue.takeBatch(USER_ID, 10);
  expect(batch.map((operation) => operation.entity_id)).toEqual(["a", "b"]);
});

test("a second update collapses into the pending operation", async () => {
  await enqueue("a", "create", "2026-01-01T10:00:00.000Z");
  await enqueue("a", "update", "2026-01-01T10:00:01.000Z");

  const pending = await queue.listPending(USER_ID);
  expect(pending).toHaveLength(1);
  expect(pending[0]?.action).toBe("create");
  expect(pending[0]?.updated_at).toBe("2026-01-01T10:00:01.000Z");
});

test("a delete supersedes every pending operation for the entity", async () => {
  await enqueue("a", "create", "2026-01-01T10:00:00.000Z");
  await enqueue("a", "delete", "2026-01-01T10:00:02.000Z");

  const pending = await queue.listPending(USER_ID);
  expect(pending).toHaveLength(1);
  expect(pending[0]?.action).toBe("delete");
  expect(pending[0]?.payload).toBeNull();
});

test("transport failures back off and are not taken before the delay", async () => {
  await enqueue("a", "create", "2026-01-01T10:00:00.000Z");
  const [operation] = await queue.takeBatch(USER_ID, 10);
  if (!operation) throw new Error("Expected one operation");

  const now = new Date("2026-01-01T10:00:10.000Z");
  await queue.markTransportFailure([operation], "network", now);

  expect(await queue.takeBatch(USER_ID, 10, now)).toHaveLength(0);

  const later = new Date(now.getTime() + nextBackoffDelayMs(1) + 1);
  const retried = await queue.takeBatch(USER_ID, 10, later);
  expect(retried).toHaveLength(1);
  expect(retried[0]?.attempts).toBe(1);
});

test("backoff grows exponentially and is capped at one hour", () => {
  expect(nextBackoffDelayMs(1)).toBe(30_000);
  expect(nextBackoffDelayMs(2)).toBe(60_000);
  expect(nextBackoffDelayMs(3)).toBe(120_000);
  expect(nextBackoffDelayMs(20)).toBe(3_600_000);
});
