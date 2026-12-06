import type { SyncPushInput, SyncPushResponse } from "@template/contracts";
import { beforeEach, expect, test } from "bun:test";

import { runMigrations } from "@/db/migrations";
import { enqueueOperation } from "@/sync/operation-writer";
import { pushQueued } from "@/sync/sync-engine";
import type { SyncApi } from "@/sync/sync-api";
import { SyncQueueRepository } from "@/sync/sync-queue.repository";
import { createTestDatabase, type TestDatabase } from "@/test/sqlite-test-database";

const USER_ID = "user-1";
const TIMESTAMP = "2026-01-01T10:00:00.000Z";

let db: TestDatabase;

beforeEach(async () => {
  db = createTestDatabase();
  await runMigrations(db);
});

function fakeApi(): { api: SyncApi; received: string[]; applied: Set<string> } {
  const received: string[] = [];
  const applied = new Set<string>();
  let failOnce = true;

  const api: SyncApi = {
    async push(input: SyncPushInput): Promise<SyncPushResponse> {
      for (const operation of input.operations) {
        received.push(operation.operationId);
        if (failOnce) {
          failOnce = false;
          throw new Error("network down");
        }
        applied.add(operation.operationId);
      }
      return {
        results: input.operations.map((operation) => ({
          operationId: operation.operationId,
          entityType: operation.entityType,
          entityId: operation.entityId,
          status: "applied",
          serverUpdatedAt: TIMESTAMP,
        })),
        cursor: "c1",
        serverTime: TIMESTAMP,
      };
    },
    async pull() {
      return {
        changes: {
          exercise: [],
          exerciseVariant: [],
          workoutTemplate: [],
          routine: [],
          exerciseFavorite: [],
          session: [],
          settings: [],
        },
        nextCursor: "c1",
        hasMore: false,
        limit: 10,
      };
    },
  };

  return { api, received, applied };
}

test("a retried batch reuses the operationId and creates no duplicate", async () => {
  const operationId = await enqueueOperation(db, {
    userId: USER_ID,
    entityType: "exercise",
    entityId: "exercise-1",
    action: "create",
    payload: {
      name: "Développé couché",
      bodyPart: "pectoraux",
      equipment: "barre",
      target: "pectoraux",
      trackingType: "weight_reps",
      createdAt: TIMESTAMP,
    },
    updatedAt: TIMESTAMP,
  });

  const { api, received, applied } = fakeApi();
  await expect(pushQueued(db, USER_ID, api)).rejects.toThrow("network down");

  // The transport failure keeps the row, with a backoff.
  expect(await new SyncQueueRepository(db).countPending(USER_ID)).toBe(1);
  await db.runAsync("UPDATE sync_operations SET next_attempt_at = NULL");

  await pushQueued(db, USER_ID, api);

  expect(received).toHaveLength(2);
  expect(received[1]).toBe(operationId);
  expect(applied.size).toBe(1);
  expect(await new SyncQueueRepository(db).countPending(USER_ID)).toBe(0);
});
