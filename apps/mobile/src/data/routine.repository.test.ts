import type { RoutineDto } from "@template/contracts";
import { beforeEach, expect, test } from "bun:test";

import { RoutineRepository } from "@/data/routine.repository";
import { WorkoutTemplateRepository } from "@/data/workout-template.repository";
import { runMigrations } from "@/db/migrations";
import { routineData } from "@/test/fixtures";
import { createTestDatabase, type TestDatabase } from "@/test/sqlite-test-database";

const USER_ID = "user-1";

let db: TestDatabase;
let routines: RoutineRepository;
let templateIds: string[];

beforeEach(async () => {
  db = createTestDatabase();
  await runMigrations(db);
  routines = new RoutineRepository(db);
  const templates = new WorkoutTemplateRepository(db);
  templateIds = [];
  for (let index = 0; index < 3; index += 1) {
    const template = await templates.create(USER_ID, {
      name: `Séance ${index + 1}`,
      note: null,
      blocks: [
        {
          id: `block-${index}`,
          kind: "single",
          rounds: 1,
          restAfterBlockSec: 0,
          items: [
            {
              id: `item-${index}`,
              exerciseId: `exercise-${index}`,
              note: null,
              restSec: null,
              fallbackVariantId: null,
              sets: [
                {
                  id: `set-${index}`,
                  kind: "work",
                  restSec: null,
                  target: { reps: 10, weightKg: null, durationSec: null, distanceM: null },
                },
              ],
            },
          ],
        },
      ],
    });
    templateIds.push(template.id);
  }
});

test("creating an active loop archives the previous one atomically", async () => {
  const first = await routines.create(USER_ID, routineData([templateIds[0]]), {
    activate: true,
  });
  const second = await routines.create(USER_ID, routineData([templateIds[1]]), {
    activate: true,
  });

  expect((await routines.getById(USER_ID, first.id))?.status).toBe("archived");
  expect((await routines.getById(USER_ID, second.id))?.status).toBe("active");
  expect((await routines.getActive(USER_ID))?.id).toBe(second.id);
});

test("a loop created as active without the flag is stored archived", async () => {
  const routine = await routines.create(
    USER_ID,
    routineData([templateIds[0]], { status: "active" })
  );
  expect(routine.status).toBe("archived");
});

test("activate archives the other active loop", async () => {
  const first = await routines.create(USER_ID, routineData([templateIds[0]]), {
    activate: true,
  });
  const second = await routines.create(USER_ID, routineData([templateIds[1]]));

  await routines.activate(USER_ID, second.id);

  expect((await routines.getById(USER_ID, first.id))?.status).toBe("archived");
  expect((await routines.getById(USER_ID, second.id))?.status).toBe("active");
  expect(await routines.reconcileActiveRoutines(USER_ID)).toBe(0);
});

test("advance persists the cursor, the cycle count and the completion", async () => {
  const cyclic = await routines.create(
    USER_ID,
    routineData([templateIds[0]], { isCyclic: true, cursorIndex: 0 }),
    { activate: true }
  );

  // A single-entry cyclic loop wraps; the cycle count must still be persisted.
  expect(await routines.advance(USER_ID, cyclic.id)).toEqual({
    cursorIndex: 0,
    cycleCount: 1,
    status: "active",
  });
  expect((await routines.getById(USER_ID, cyclic.id))?.cycleCount).toBe(1);

  const finite = await routines.create(
    USER_ID,
    routineData([templateIds[1], templateIds[2]], { isCyclic: false }),
    { activate: true }
  );
  expect((await routines.advance(USER_ID, finite.id)).cursorIndex).toBe(1);
  const completed = await routines.advance(USER_ID, finite.id);
  expect(completed).toEqual({ cursorIndex: 1, cycleCount: 1, status: "completed" });

  const stored = await routines.getById(USER_ID, finite.id);
  expect(stored?.status).toBe("completed");
  expect(stored?.cycleCount).toBe(1);
});

test("setCursor clamps to the entries", async () => {
  const routine = await routines.create(USER_ID, routineData([templateIds[0], templateIds[1]]));
  await routines.setCursor(USER_ID, routine.id, 99);
  expect((await routines.getById(USER_ID, routine.id))?.cursorIndex).toBe(1);
  await routines.setCursor(USER_ID, routine.id, -3);
  expect((await routines.getById(USER_ID, routine.id))?.cursorIndex).toBe(0);
});

test("duplicate copies entries with new ids and stays archived", async () => {
  const source = await routines.create(
    USER_ID,
    routineData([templateIds[0], templateIds[1]], { name: "Force", isCyclic: true }),
    { activate: true }
  );
  const copy = await routines.duplicate(USER_ID, source.id);

  expect(copy.name).toBe("Force (copie)");
  expect(copy.status).toBe("archived");
  expect(copy.cursorIndex).toBe(0);
  expect(copy.cycleCount).toBe(0);
  expect(copy.entries.map((entry) => entry.workoutTemplateId)).toEqual([
    templateIds[0],
    templateIds[1],
  ]);
  expect(copy.entries.map((entry) => entry.id)).not.toEqual(
    source.entries.map((entry) => entry.id)
  );
});

test("templateIds lists the distinct templates used by loops", async () => {
  await routines.create(USER_ID, routineData([templateIds[0], templateIds[1]]));
  await routines.create(USER_ID, routineData([templateIds[1]]));
  expect((await routines.templateIds(USER_ID)).sort()).toEqual(
    [templateIds[0], templateIds[1]].sort()
  );
});

test("reconciliation after a pull keeps the newest active loop", async () => {
  const older = dto("older", "2026-01-01T10:00:00.000Z", "active");
  const newer = dto("newer", "2026-01-02T10:00:00.000Z", "active");
  await routines.applyPull(USER_ID, older, older.updatedAt, null);
  await routines.applyPull(USER_ID, newer, newer.updatedAt, null);
  expect((await routines.list(USER_ID)).filter((r) => r.status === "active")).toHaveLength(2);

  expect(await routines.reconcileActiveRoutines(USER_ID)).toBe(1);
  expect((await routines.getActive(USER_ID))?.id).toBe("newer");
  expect((await routines.getById(USER_ID, "older"))?.status).toBe("archived");

  const queued = await db.getAllAsync<{ entity_id: string; action: string }>(
    "SELECT entity_id, action FROM sync_operations WHERE entity_type = 'routine' AND status = 'pending'"
  );
  expect(queued).toEqual([{ entity_id: "older", action: "update" }]);
});

function dto(id: string, updatedAt: string, status: RoutineDto["status"]): RoutineDto {
  return {
    id,
    name: id,
    status,
    isCyclic: true,
    entries: [{ id: `${id}-entry`, workoutTemplateId: templateIds[0] }],
    cursorIndex: 0,
    cycleCount: 0,
    createdAt: "2026-01-01T09:00:00.000Z",
    updatedAt,
    deletedAt: null,
  };
}
