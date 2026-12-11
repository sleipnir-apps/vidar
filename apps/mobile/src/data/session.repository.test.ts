import type { SessionDto } from "@template/contracts";
import { beforeEach, expect, test } from "bun:test";

import { RoutineRepository } from "@/data/routine.repository";
import { LiveSessionError, SessionRepository, SessionStartError } from "@/data/session.repository";
import { WorkoutTemplateRepository } from "@/data/workout-template.repository";
import { dayKey } from "@/domain/calendar";
import { buildPlan, buildPlanFor } from "@/domain/session-plan";
import { runMigrations } from "@/db/migrations";
import { routineData, templateData } from "@/test/fixtures";
import { createTestDatabase, type TestDatabase } from "@/test/sqlite-test-database";

const USER_ID = "user-1";

let db: TestDatabase;
let sessions: SessionRepository;
let templates: WorkoutTemplateRepository;
let routines: RoutineRepository;

beforeEach(async () => {
  db = createTestDatabase();
  await runMigrations(db);
  sessions = new SessionRepository(db);
  templates = new WorkoutTemplateRepository(db);
  routines = new RoutineRepository(db);
});

test("startWorkoutFromTemplate freezes an independent snapshot", async () => {
  const template = await templates.create(USER_ID, templateData({ name: "Push" }));
  const session = await sessions.startWorkoutFromTemplate(USER_ID, template.id);

  expect(session.status).toBe("in_progress");
  expect(session.templateId).toBe(template.id);
  expect(session.loopId).toBeNull();
  expect(session.snapshot.name).toBe("Push");
  expect(session.snapshot.blocks).toHaveLength(1);
  expect(session.snapshot.blocks[0].id).not.toBe(template.blocks[0].id);
  expect(session.snapshot.blocks[0].items[0].id).not.toBe(template.blocks[0].items[0].id);
  expect(session.snapshot.blocks[0].items[0].sets[0].id).not.toBe(
    template.blocks[0].items[0].sets[0].id
  );
});

test("editing or deleting the template never changes a performed session", async () => {
  const template = await templates.create(USER_ID, templateData({ name: "Push" }));
  const session = await sessions.startWorkoutFromTemplate(USER_ID, template.id);
  const frozen = JSON.stringify(session.snapshot);

  const edited = templateData({ name: "Push modifié" });
  edited.blocks[0].items[0].sets[0].target.reps = 1;
  await templates.update(USER_ID, template.id, edited);

  const afterEdit = await sessions.getById(USER_ID, session.id);
  expect(afterEdit?.snapshot.name).toBe("Push");
  expect(afterEdit?.snapshot.blocks[0].items[0].sets[0].target.reps).toBe(10);
  expect(JSON.stringify(afterEdit?.snapshot)).toBe(frozen);

  await templates.delete(USER_ID, template.id);
  const afterDelete = await sessions.getById(USER_ID, session.id);
  expect(JSON.stringify(afterDelete?.snapshot)).toBe(frozen);
});

test("starting from the active loop records its current entry", async () => {
  const first = await templates.create(USER_ID, templateData({ name: "Séance A" }));
  const second = await templates.create(USER_ID, templateData({ name: "Séance B" }));
  const loop = await routines.create(
    USER_ID,
    routineData([first.id, second.id], { cursorIndex: 1 }),
    { activate: true }
  );

  const session = await sessions.startWorkoutFromTemplate(USER_ID, second.id, loop.id);
  expect(session.loopId).toBe(loop.id);
  expect(session.loopEntryId).toBe(loop.entries[1].id);

  // Removing the entry from the loop leaves the session untouched.
  await routines.update(USER_ID, loop.id, routineData([first.id], { status: "active" }), {
    activate: true,
  });
  const stored = await sessions.getById(USER_ID, session.id);
  expect(stored?.loopEntryId).toBe(loop.entries[1].id);
  expect(stored?.snapshot.name).toBe("Séance B");
});

test("starting refuses a missing or empty template", async () => {
  await expect(sessions.startWorkoutFromTemplate(USER_ID, "missing")).rejects.toMatchObject({
    code: "templateNotFound",
  });

  const empty = await templates.create(USER_ID, {
    name: "Vide",
    note: null,
    blocks: [],
  });
  await expect(sessions.startWorkoutFromTemplate(USER_ID, empty.id)).rejects.toBeInstanceOf(
    SessionStartError
  );
});

test("calendar counts finished sessions per local day, excluding in-progress", async () => {
  const started = localIso(2026, 2, 10, 10);
  const sameDay = localIso(2026, 2, 10, 18);
  const otherDay = localIso(2026, 2, 12, 9);
  const inProgress = localIso(2026, 2, 11, 8);

  await sessions.applyPull(USER_ID, sessionDto("s1", started, "completed"), started, null);
  await sessions.applyPull(USER_ID, sessionDto("s2", sameDay, "ended_early"), sameDay, null);
  await sessions.applyPull(USER_ID, sessionDto("s3", otherDay, "completed"), otherDay, null);
  await sessions.applyPull(
    USER_ID,
    sessionDto("s4", inProgress, "in_progress", null),
    inProgress,
    null
  );

  const counts = await sessions.calendar(USER_ID, "2026-02-01", "2026-02-28");
  expect(counts[dayKey(new Date(started))]).toBe(2);
  expect(counts[dayKey(new Date(otherDay))]).toBe(1);
  expect(counts[dayKey(new Date(inProgress))]).toBeUndefined();

  const day = await sessions.listForDay(USER_ID, dayKey(new Date(started)));
  expect(day.map((session) => session.id)).toEqual(["s2", "s1"]);
});

test("a pulled tombstone hides the session from lists", async () => {
  const started = localIso(2026, 2, 10, 10);
  const dto = sessionDto("s1", started, "completed");
  await sessions.applyPull(USER_ID, dto, started, null);
  expect(await sessions.count(USER_ID)).toBe(1);

  await sessions.applyPull(USER_ID, dto, dto.updatedAt, "2026-02-10T12:00:00.000Z");
  expect(await sessions.count(USER_ID)).toBe(0);
  expect(await sessions.getById(USER_ID, "s1")).toBeNull();
});

test("live validation, rating and correction are persisted for the next read", async () => {
  const template = await templates.create(USER_ID, templateData({ name: "Push" }));
  const session = await sessions.startWorkoutFromTemplate(USER_ID, template.id);
  const firstStep = buildPlan(session.snapshot)[0];

  const validated = await sessions.validateStep(
    USER_ID,
    session.id,
    0,
    { segments: [segment(10, 40)] },
    "Développé couché"
  );
  expect(validated.pendingRating).toBe(0);
  expect(validated.restEndsAt).not.toBeNull();
  expect(validated.performed[0].sets[0].id).toBe(firstStep.id);
  expect(await sessions.pastSetsForSession(USER_ID, session.id)).toHaveLength(1);

  const rated = await sessions.applyRating(
    USER_ID,
    session.id,
    0,
    { segments: [segment(11, 42)], feeling: 4, rpe: 8 },
    "Développé couché"
  );
  expect(rated.pendingRating).toBeNull();
  expect(rated.currentStepIndex).toBe(1);
  expect(rated.performed[0].sets[0].feeling).toBe(4);
  expect(rated.performed[0].sets[0].rpe).toBe(8);

  const corrected = await sessions.correctSet(USER_ID, session.id, firstStep.id, {
    segments: [segment(12, 44)],
    feeling: 5,
    rpe: 9,
  });
  expect(corrected.performed[0].sets[0].segments[0].reps).toBe(12);
  expect(corrected.performed[0].sets[0].feeling).toBe(5);

  const reloaded = await sessions.getById(USER_ID, session.id);
  expect(reloaded?.performed[0].sets[0].segments[0].weightKg).toBe(44);
});

test("a session with no validated set can never be finished", async () => {
  const template = await templates.create(USER_ID, templateData());
  const session = await sessions.startWorkoutFromTemplate(USER_ID, template.id);

  await expect(
    sessions.finish(USER_ID, session.id, { early: false, countInLoop: true })
  ).rejects.toMatchObject({ code: "noSets" });
  const stored = await sessions.getById(USER_ID, session.id);
  expect(stored?.status).toBe("in_progress");
});

test("finishing advances the loop only when the session counts", async () => {
  const first = await templates.create(USER_ID, templateData({ name: "Séance A" }));
  const second = await templates.create(USER_ID, templateData({ name: "Séance B" }));
  const loop = await routines.create(USER_ID, routineData([first.id, second.id]), {
    activate: true,
  });

  const uncounted = await sessions.startWorkoutFromTemplate(USER_ID, first.id, loop.id);
  await sessions.validateStep(USER_ID, uncounted.id, 0, { segments: [segment()] }, "Nom");
  const early = await sessions.finish(USER_ID, uncounted.id, {
    early: true,
    countInLoop: false,
  });
  expect(early.status).toBe("ended_early");
  expect(early.countedInLoop).toBe(false);
  expect((await routines.getById(USER_ID, loop.id))?.cursorIndex).toBe(0);

  const counted = await sessions.startWorkoutFromTemplate(USER_ID, first.id, loop.id);
  await sessions.validateStep(USER_ID, counted.id, 0, { segments: [segment()] }, "Nom");
  const completed = await sessions.finish(USER_ID, counted.id, {
    early: false,
    countInLoop: true,
  });
  expect(completed.status).toBe("completed");
  expect(completed.countedInLoop).toBe(true);
  expect((await routines.getById(USER_ID, loop.id))?.cursorIndex).toBe(1);
});

test("plan edits keep validated steps and refuse to delete the last validated set", async () => {
  const template = await templates.create(USER_ID, templateData());
  const session = await sessions.startWorkoutFromTemplate(USER_ID, template.id);
  const plan = buildPlan(session.snapshot);

  await sessions.validateStep(USER_ID, session.id, 1, { segments: [segment()] }, "Nom");
  await expect(
    sessions.removeStep(USER_ID, session.id, 1, { permanent: false })
  ).rejects.toBeInstanceOf(LiveSessionError);

  const added = await sessions.addStep(USER_ID, session.id, 0, { permanent: false });
  const rebuilt = buildPlan(added.snapshot);
  expect(rebuilt).toHaveLength(3);
  expect(rebuilt.some((step) => step.id === plan[1].id)).toBe(true);
  expect(added.performed[0].sets.some((value) => value.id === plan[1].id)).toBe(true);

  // The snapshot change is session-only unless the caller asks for permanence.
  const storedTemplate = await templates.getById(USER_ID, template.id);
  expect(storedTemplate?.blocks[0].items[0].sets).toHaveLength(2);
});

test("skipping an exercise hides it from the plan but keeps the snapshot", async () => {
  const template = await templates.create(USER_ID, templateData());
  const session = await sessions.startWorkoutFromTemplate(USER_ID, template.id);
  const frozen = JSON.stringify(session.snapshot);

  const skipped = await sessions.skipExercise(USER_ID, session.id, 0);

  expect(skipped.skippedExerciseIds).toEqual(["exercise-1"]);
  expect(JSON.stringify(skipped.snapshot)).toBe(frozen);
  expect(buildPlanFor(skipped.snapshot, skipped.skippedExerciseIds)).toEqual([]);

  const stored = await sessions.getById(USER_ID, session.id);
  expect(stored?.skippedExerciseIds).toEqual(["exercise-1"]);
});

test("permanent plan edits also update the source template", async () => {
  const template = await templates.create(USER_ID, templateData());
  const session = await sessions.startWorkoutFromTemplate(USER_ID, template.id);

  await sessions.addStep(USER_ID, session.id, 0, { permanent: true });
  const afterAdd = await templates.getById(USER_ID, template.id);
  expect(afterAdd?.blocks[0].items[0].sets).toHaveLength(3);

  await sessions.setFallbackVariant(
    USER_ID,
    session.id,
    session.snapshot.blocks[0].id,
    session.snapshot.blocks[0].items[0].id,
    "variant-1",
    {
      permanent: true,
    }
  );
  const afterVariant = await templates.getById(USER_ID, template.id);
  expect(afterVariant?.blocks[0].items[0].fallbackVariantId).toBe("variant-1");

  const added = await sessions.addExercise(
    USER_ID,
    session.id,
    { id: "exercise-2", name: "Tractions", trackingType: "bodyweight_reps" },
    { permanent: true, afterBlockIndex: null }
  );
  expect(added.snapshot.blocks).toHaveLength(2);
  const afterExercise = await templates.getById(USER_ID, template.id);
  expect(afterExercise?.blocks).toHaveLength(2);
  expect(afterExercise?.blocks[1].items[0].exerciseId).toBe("exercise-2");
});

function segment(reps = 10, weightKg: number | null = 40) {
  return { variantId: null, reps, weightKg, durationSec: null, distanceM: null };
}

function localIso(year: number, month: number, day: number, hour: number): string {
  return new Date(year, month - 1, day, hour).toISOString();
}

function sessionDto(
  id: string,
  startedAt: string,
  status: SessionDto["status"],
  endedAt: string | null = startedAt
): SessionDto {
  return {
    id,
    templateId: null,
    loopId: null,
    loopEntryId: null,
    status,
    startedAt,
    endedAt: status === "in_progress" ? null : endedAt,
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
    createdAt: startedAt,
    updatedAt: startedAt,
    deletedAt: null,
  };
}
