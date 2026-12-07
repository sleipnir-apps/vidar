import { beforeEach, expect, test } from "bun:test";

import { TemplateInUseError, WorkoutTemplateRepository } from "@/data/workout-template.repository";
import { RoutineRepository } from "@/data/routine.repository";
import { runMigrations } from "@/db/migrations";
import { routineData, templateData } from "@/test/fixtures";
import { createTestDatabase, type TestDatabase } from "@/test/sqlite-test-database";

const USER_ID = "user-1";

let db: TestDatabase;
let templates: WorkoutTemplateRepository;

beforeEach(async () => {
  db = createTestDatabase();
  await runMigrations(db);
  templates = new WorkoutTemplateRepository(db);
});

test("creates and reads a template with ordered blocks, items and sets", async () => {
  const data = templateData({ name: "Haut du corps", note: "Semaine 1" });
  const created = await templates.create(USER_ID, data);

  expect(created.name).toBe("Haut du corps");
  expect(created.note).toBe("Semaine 1");
  expect(created.blocks).toHaveLength(1);
  expect(created.blocks[0].items).toHaveLength(1);
  expect(created.blocks[0].items[0].sets.map((set) => set.target.reps)).toEqual([10, 8]);

  const listed = await templates.list(USER_ID);
  expect(listed.map((template) => template.id)).toEqual([created.id]);
  expect((await templates.getById(USER_ID, created.id))?.name).toBe("Haut du corps");
});

test("update replaces children instead of appending them", async () => {
  const created = await templates.create(USER_ID, templateData());
  const data = templateData({ name: "Bas du corps" });
  data.blocks[0].items[0].sets = [data.blocks[0].items[0].sets[0]];

  const updated = await templates.update(USER_ID, created.id, data);
  expect(updated.name).toBe("Bas du corps");
  expect(updated.blocks[0].items[0].sets).toHaveLength(1);

  const blockCount = await db.getFirstAsync<{ count: number }>(
    "SELECT COUNT(*) AS count FROM workout_blocks WHERE template_id = ?",
    [created.id]
  );
  expect(blockCount?.count).toBe(1);
});

test("delete is refused while a loop references the template", async () => {
  const created = await templates.create(USER_ID, templateData());
  const routines = new RoutineRepository(db);
  const routine = await routines.create(USER_ID, routineData([created.id]), {
    activate: true,
  });

  await expect(templates.delete(USER_ID, created.id)).rejects.toBeInstanceOf(TemplateInUseError);
  try {
    await templates.delete(USER_ID, created.id);
  } catch (error) {
    expect((error as TemplateInUseError).loops.map((loop) => loop.name)).toEqual([routine.name]);
  }
  expect(await templates.list(USER_ID)).toHaveLength(1);

  await routines.delete(USER_ID, routine.id);
  await templates.delete(USER_ID, created.id);
  expect(await templates.list(USER_ID)).toHaveLength(0);
  expect(await templates.getById(USER_ID, created.id)).toBeNull();
});

test("duplicate deep-copies every child with new identifiers", async () => {
  const created = await templates.create(USER_ID, templateData({ name: "Push" }));
  const copy = await templates.duplicate(USER_ID, created.id);

  expect(copy.name).toBe("Push (copie)");
  expect(copy.id).not.toBe(created.id);
  expect(copy.blocks[0].id).not.toBe(created.blocks[0].id);
  expect(copy.blocks[0].items[0].id).not.toBe(created.blocks[0].items[0].id);
  expect(copy.blocks[0].items[0].sets.map((set) => set.id)).not.toEqual(
    created.blocks[0].items[0].sets.map((set) => set.id)
  );
  expect(copy.blocks[0].items[0].sets[0].target).toEqual(created.blocks[0].items[0].sets[0].target);

  const listed = await templates.list(USER_ID);
  expect(listed).toHaveLength(2);
});

test("exerciseIds returns distinct exercises of live templates only", async () => {
  const data = templateData();
  const second = data.blocks[0].items[0];
  data.blocks[0].items.push({
    ...second,
    id: "second-item",
    exerciseId: "exercise-2",
    sets: second.sets.map((set) => ({ ...set, id: `${set.id}-copy` })),
  });
  // A single block holds one exercise, so make it a superset.
  data.blocks[0].kind = "superset";

  const created = await templates.create(USER_ID, data);
  expect((await templates.exerciseIds(USER_ID)).sort()).toEqual(["exercise-1", "exercise-2"]);

  const filtered = await templates.exerciseIds(USER_ID, [created.id]);
  expect(filtered.sort()).toEqual(["exercise-1", "exercise-2"]);
  expect(await templates.exerciseIds(USER_ID, [])).toEqual([]);

  await templates.delete(USER_ID, created.id);
  expect(await templates.exerciseIds(USER_ID)).toEqual([]);
});
