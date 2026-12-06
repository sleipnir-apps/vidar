import type {
  RoutineSyncData,
  SessionSyncData,
  SyncPullResponse,
  WorkoutTemplateSyncData,
} from "@template/contracts";
import { beforeEach, expect, test } from "bun:test";

import { RoutineRepository } from "@/data/routine.repository";
import { SessionRepository } from "@/data/session.repository";
import { WorkoutTemplateRepository } from "@/data/workout-template.repository";
import { runMigrations } from "@/db/migrations";
import { routineData, templateData } from "@/test/fixtures";
import { pullAll } from "@/sync/sync-apply";
import { SyncQueueRepository } from "@/sync/sync-queue.repository";
import type { QueueOperation } from "@/sync/sync-types";
import { createTestDatabase, type TestDatabase } from "@/test/sqlite-test-database";

const USER_ID = "user-1";

let clientA: TestDatabase;
let clientB: TestDatabase;

beforeEach(async () => {
  clientA = createTestDatabase();
  clientB = createTestDatabase();
  await runMigrations(clientA);
  await runMigrations(clientB);
});

/**
 * Offline round-trip: everything created on client A is queued locally, then
 * served to a virgin client B through the normal pull path.
 */
test("a template, loop and session round-trip to a virgin client", async () => {
  const templates = new WorkoutTemplateRepository(clientA);
  const routines = new RoutineRepository(clientA);
  const sessions = new SessionRepository(clientA);

  const template = await templates.create(USER_ID, templateData({ name: "Push hors ligne" }));
  const loop = await routines.create(USER_ID, routineData([template.id]), {
    activate: true,
  });
  const session = await sessions.startWorkoutFromTemplate(USER_ID, template.id, loop.id);

  const queue = new SyncQueueRepository(clientA);
  const operations = await queue.listPending(USER_ID);
  expect(operations.map((operation) => operation.entity_type).sort()).toEqual([
    "routine",
    "session",
    "workoutTemplate",
  ]);
  expect(operations.every((operation) => operation.action === "create")).toBe(true);

  // The server would echo the accepted payloads back; model that page.
  const page: SyncPullResponse = {
    changes: {
      exercise: [],
      exerciseVariant: [],
      workoutTemplate: operations
        .filter((operation) => operation.entity_type === "workoutTemplate")
        .map((operation) =>
          change(operation, {
            id: operation.entity_id,
            ...(JSON.parse(operation.payload ?? "null") as WorkoutTemplateSyncData),
            updatedAt: operation.updated_at,
            deletedAt: null,
          })
        ),
      routine: operations
        .filter((operation) => operation.entity_type === "routine")
        .map((operation) =>
          change(operation, {
            id: operation.entity_id,
            ...(JSON.parse(operation.payload ?? "null") as RoutineSyncData),
            updatedAt: operation.updated_at,
            deletedAt: null,
          })
        ),
      session: operations
        .filter((operation) => operation.entity_type === "session")
        .map((operation) =>
          change(operation, {
            id: operation.entity_id,
            ...(JSON.parse(operation.payload ?? "null") as SessionSyncData),
            updatedAt: operation.updated_at,
            deletedAt: null,
          })
        ),
      exerciseFavorite: [],
      settings: [],
    },
    nextCursor: "server-cursor-1",
    hasMore: false,
    limit: 500,
  };

  const applied = await pullAll(clientB, USER_ID, async () => page);
  expect(applied).toBe(3);

  const templatesB = new WorkoutTemplateRepository(clientB);
  const [templateB] = await templatesB.list(USER_ID);
  expect(templateB.id).toBe(template.id);
  expect(templateB.name).toBe("Push hors ligne");
  expect(templateB.blocks[0].items[0].sets[0].target.reps).toBe(10);

  const loopB = await new RoutineRepository(clientB).getActive(USER_ID);
  expect(loopB?.id).toBe(loop.id);
  expect(loopB?.entries[0].workoutTemplateId).toBe(template.id);
  expect(loopB?.cursorIndex).toBe(0);

  const sessionB = await new SessionRepository(clientB).getById(USER_ID, session.id);
  expect(sessionB?.snapshot.name).toBe("Push hors ligne");
  expect(sessionB?.snapshot.blocks[0].items[0].exerciseId).toBe("exercise-1");
  expect(sessionB?.loopId).toBe(loop.id);

  // Pulling never creates new local work.
  expect(await new SyncQueueRepository(clientB).countPending(USER_ID)).toBe(0);
});

function change(operation: QueueOperation, data: unknown) {
  return {
    id: operation.entity_id,
    data,
    deletedAt: operation.deleted_at,
    serverUpdatedAt: operation.updated_at,
  };
}
