import type { ExerciseDto, SyncPullResponse } from "@template/contracts";
import { beforeEach, expect, test } from "bun:test";

import { runMigrations } from "@/db/migrations";
import { SyncStateRepository } from "@/data/sync-state.repository";
import { pullAll, shouldApplyChange } from "@/sync/sync-apply";
import { createTestDatabase, type TestDatabase } from "@/test/sqlite-test-database";

const USER_ID = "user-1";

let db: TestDatabase;

beforeEach(async () => {
  db = createTestDatabase();
  await runMigrations(db);
});

function customExercise(id: string, updatedAt: string): ExerciseDto {
  return {
    id,
    source: "custom",
    name: `Exercice ${id}`,
    type: "force",
    bodyPart: "pectoraux",
    equipment: "barre",
    target: "pectoraux",
    muscleGroup: "pectoraux",
    secondaryMuscles: [],
    instructions: "",
    instructionSteps: [],
    trackingType: "weight_reps",
    image: null,
    gifUrl: null,
    attribution: null,
    createdAt: updatedAt,
    updatedAt,
  };
}

function pullPage(
  exercises: SyncPullResponse["changes"]["exercise"],
  nextCursor: string | null,
  hasMore: boolean
): SyncPullResponse {
  return {
    changes: {
      exercise: exercises,
      exerciseVariant: [],
      workoutTemplate: [],
      routine: [],
      exerciseFavorite: [],
      session: [],
      settings: [],
    },
    nextCursor,
    hasMore,
    limit: 10,
  };
}

function change(exercise: ExerciseDto) {
  return {
    id: exercise.id,
    data: exercise,
    deletedAt: null,
    serverUpdatedAt: exercise.updatedAt,
  };
}

test("pull applies every page and stores the final cursor", async () => {
  const e1 = customExercise("e1", "2026-01-01T10:00:00.000Z");
  const e2 = customExercise("e2", "2026-01-01T10:00:01.000Z");
  const pages = [pullPage([change(e1)], "c1", true), pullPage([change(e2)], "c2", false)];

  const applied = await pullAll(db, USER_ID, async () => {
    const page = pages.shift();
    if (!page) throw new Error("No page left");
    return page;
  });

  expect(applied).toBe(2);
  const stored = await db.getAllAsync<{ id: string }>(
    "SELECT id FROM exercises WHERE source = 'custom' ORDER BY id"
  );
  expect(stored.map((row) => row.id)).toEqual(["e1", "e2"]);

  const state = await new SyncStateRepository(db).get(USER_ID);
  expect(state.cursor).toBe("c2");
});

test("a failing page does not advance the cursor", async () => {
  const e1 = customExercise("e1", "2026-01-01T10:00:00.000Z");
  const pages = [
    pullPage([change(e1)], "c1", true),
    pullPage(
      [{ id: "broken", data: { id: "broken" }, deletedAt: null, serverUpdatedAt: e1.updatedAt }],
      "c2",
      false
    ),
  ];

  await expect(
    pullAll(db, USER_ID, async () => {
      const page = pages.shift();
      if (!page) throw new Error("No page left");
      return page;
    })
  ).rejects.toThrow();

  const state = await new SyncStateRepository(db).get(USER_ID);
  expect(state.cursor).toBe("c1");
  const stored = await db.getAllAsync<{ id: string }>(
    "SELECT id FROM exercises WHERE source = 'custom'"
  );
  expect(stored.map((row) => row.id)).toEqual(["e1"]);
});

test("last-write-wins never overwrites a strictly newer local edit", async () => {
  const local = customExercise("e1", "2026-01-01T10:00:05.000Z");
  await pullAll(db, USER_ID, async () => pullPage([change(local)], "c1", false));

  const newer = await shouldApplyChange(db, USER_ID, "exercise", "e1", "2026-01-01T10:00:04.000Z");
  expect(newer).toBe(false);

  const older = await shouldApplyChange(db, USER_ID, "exercise", "e1", "2026-01-01T10:00:06.000Z");
  expect(older).toBe(true);
});
