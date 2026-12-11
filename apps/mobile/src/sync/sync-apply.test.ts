import type { ExerciseDto, SessionDto, SyncPullResponse } from "@template/contracts";
import { beforeEach, expect, test } from "bun:test";

import { SessionRepository } from "@/data/session.repository";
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

test("a finished session is never resurrected by a newer in-progress copy", async () => {
  const sessions = new SessionRepository(db);
  const finished = sessionDto("s1", "2026-01-01T10:00:10.000Z", "completed");
  await sessions.applyPull(USER_ID, finished, finished.updatedAt, null);

  const incoming = sessionDto("s1", "2026-01-01T10:00:20.000Z", "in_progress");
  expect(
    await shouldApplyChange(db, USER_ID, "session", "s1", incoming.updatedAt, incoming.status)
  ).toBe(false);

  const completedAgain = sessionDto("s1", "2026-01-01T10:00:30.000Z", "completed");
  expect(
    await shouldApplyChange(
      db,
      USER_ID,
      "session",
      "s1",
      completedAgain.updatedAt,
      completedAgain.status
    )
  ).toBe(true);
});

function sessionDto(id: string, updatedAt: string, status: SessionDto["status"]): SessionDto {
  return {
    id,
    templateId: null,
    loopId: null,
    loopEntryId: null,
    status,
    startedAt: "2026-01-01T09:00:00.000Z",
    endedAt: status === "in_progress" ? null : updatedAt,
    countedInLoop: false,
    snapshot: { templateId: null, name: `Séance ${id}`, note: null, blocks: [] },
    performed: [],
    notes: null,
    restEndsAt: null,
    currentStepIndex: 0,
    pendingRating: null,
    restDurationSec: null,
    restStepIndex: null,
    pausedMs: 0,
    skippedExerciseIds: [],
    createdAt: "2026-01-01T09:00:00.000Z",
    updatedAt,
    deletedAt: null,
  };
}
