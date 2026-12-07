import type { ExerciseDto } from "@template/contracts";
import { beforeEach, expect, test } from "bun:test";

import { ExerciseRepository } from "@/data/exercise.repository";
import { runMigrations } from "@/db/migrations";
import { buildExerciseSearchText, normalizeText } from "@/db/rows";
import { createTestDatabase, type TestDatabase } from "@/test/sqlite-test-database";

const USER_ID = "user-1";
const TIMESTAMP = "2026-01-01T10:00:00.000Z";

function catalogExercise({
  id,
  name,
  ...overrides
}: Partial<ExerciseDto> & Pick<ExerciseDto, "id" | "name">): ExerciseDto {
  return {
    id,
    source: "catalog",
    name,
    type: "force",
    bodyPart: "pectoraux",
    equipment: "barre",
    target: "pectoraux",
    muscleGroup: "pectoraux",
    secondaryMuscles: ["triceps"],
    instructions: "",
    instructionSteps: [],
    trackingType: "weight_reps",
    image: null,
    gifUrl: null,
    attribution: null,
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
    ...overrides,
  };
}

const DATA: ExerciseDto[] = [
  catalogExercise({ id: "e1", name: "Développé couché" }),
  catalogExercise({
    id: "e2",
    name: "Squat",
    bodyPart: "jambes",
    equipment: "barre",
    target: "quadriceps",
    muscleGroup: "quadriceps",
    secondaryMuscles: ["fessiers"],
  }),
  catalogExercise({
    id: "e3",
    name: "Pompes",
    bodyPart: "pectoraux",
    equipment: "poids du corps",
    target: "pectoraux",
    muscleGroup: "pectoraux",
    secondaryMuscles: [],
    trackingType: "bodyweight_reps",
  }),
];

let db: TestDatabase;
let repository: ExerciseRepository;

beforeEach(async () => {
  db = createTestDatabase();
  await runMigrations(db);
  repository = new ExerciseRepository(db);
  await repository.upsertCatalog(DATA);
});

test("search ignores accents and case", async () => {
  const page = await repository.list(USER_ID, { search: "DEVELOPPE", page: 1, limit: 20 });
  expect(page.data.map((exercise) => exercise.id)).toEqual(["e1"]);
  expect(page.total).toBe(1);
});

test("normalized search text strips diacritics", () => {
  expect(normalizeText("Développé Couché")).toBe("developpe couche");
  expect(
    buildExerciseSearchText({
      name: "Développé",
      bodyPart: "Pectoraux",
      equipment: "Barre",
      target: "Pectoraux",
      muscleGroup: "Pectoraux",
      secondaryMuscles: ["Triceps"],
      type: "force",
    })
  ).toContain("developpe");
});

test("combined filters are ANDed", async () => {
  const page = await repository.list(USER_ID, {
    bodyPart: ["pectoraux"],
    equipment: ["barre"],
    page: 1,
    limit: 20,
  });
  expect(page.data.map((exercise) => exercise.id)).toEqual(["e1"]);
});

test("muscle filter matches target or secondary muscles", async () => {
  const page = await repository.list(USER_ID, {
    muscle: ["triceps"],
    page: 1,
    limit: 20,
  });
  expect(page.data.map((exercise) => exercise.id)).toEqual(["e1"]);
});

test("several values in one facet are ORed", async () => {
  const page = await repository.list(USER_ID, {
    bodyPart: ["pectoraux", "jambes"],
    page: 1,
    limit: 20,
  });
  expect(page.data.map((exercise) => exercise.id)).toEqual(["e1", "e3", "e2"]);
});

test("facets stay ANDed when they have several values", async () => {
  const page = await repository.list(USER_ID, {
    bodyPart: ["pectoraux", "jambes"],
    equipment: ["barre"],
    page: 1,
    limit: 20,
  });
  expect(page.data.map((exercise) => exercise.id)).toEqual(["e1", "e2"]);
});

test("muscle filter accepts several muscles", async () => {
  const page = await repository.list(USER_ID, {
    muscle: ["triceps", "fessiers"],
    page: 1,
    limit: 20,
  });
  expect(page.data.map((exercise) => exercise.id)).toEqual(["e1", "e2"]);
});

function countsByValue(values: Array<{ value: string; count: number }>): Record<string, number> {
  return Object.fromEntries(values.map((entry) => [entry.value, entry.count]));
}

test("facet counts follow the other active filters", async () => {
  const values = await repository.getFilterValues(USER_ID, { bodyPart: ["pectoraux"] });

  expect(countsByValue(values.muscle)).toEqual({
    pectoraux: 2,
    triceps: 1,
    quadriceps: 0,
    fessiers: 0,
  });
  expect(countsByValue(values.equipment)).toEqual({
    barre: 1,
    "poids du corps": 1,
  });
});

test("facet counts ignore the facet's own selection", async () => {
  const values = await repository.getFilterValues(USER_ID, { bodyPart: ["jambes"] });

  expect(countsByValue(values.bodyPart)).toEqual({
    jambes: 1,
    pectoraux: 2,
  });
});

test("facet counts follow the search", async () => {
  const values = await repository.getFilterValues(USER_ID, { search: "squat" });

  expect(countsByValue(values.bodyPart)).toEqual({
    jambes: 1,
    pectoraux: 0,
  });
});

test("list is paginated", async () => {
  const first = await repository.list(USER_ID, { page: 1, limit: 2 });
  expect(first.data).toHaveLength(2);
  expect(first.total).toBe(3);
  expect(first.totalPages).toBe(2);

  const second = await repository.list(USER_ID, { page: 2, limit: 2 });
  expect(second.data).toHaveLength(1);
});
