import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import type { FastifyInstance } from "fastify";
import type { TrackingType } from "@template/contracts";
import { API_PREFIX } from "../../config/api-prefix";
import { buildApp } from "../../test/helpers/build-app";
import { seedUser } from "../../test/helpers/seed";
import { baseNameKey, normalizeText } from "../catalog/catalog.normalizer";
import type { ExerciseDocument } from "../exercises/exercise.repository";
import type { WorkoutTemplateDocument } from "./workout-template.repository";

function catalogExercise(
  id: string,
  trackingType: TrackingType,
  name = `Exercice ${id}`
): ExerciseDocument {
  const now = new Date("2026-01-01T00:00:00.000Z");
  return {
    _id: id,
    ownerId: null,
    isCustom: false,
    name,
    nameNormalized: normalizeText(name),
    baseNameNormalized: baseNameKey(name),
    type: "force",
    bodyPart: "poitrine",
    equipment: "barre",
    equipmentRaw: "Barre",
    target: "Pectoraux",
    muscleGroup: "Pectoraux",
    muscleGroupRaw: "Pectoraux",
    secondaryMuscles: [],
    secondaryMusclesRaw: [],
    instructions: "",
    instructionSteps: [],
    imagePath: null,
    gifPath: null,
    attribution: null,
    trackingType,
    duplicateOf: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    serverUpdatedAt: now,
    schemaVersion: 1,
  };
}

function set(target: Record<string, unknown> = {}): Record<string, unknown> {
  return { kind: "work", ...target };
}

function body(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    name: "Push du lundi",
    blocks: [
      {
        kind: "single",
        items: [
          {
            exerciseId: "0001",
            sets: [set({ targetReps: 10, targetWeightKg: 40 })],
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe("Workout template creation API", () => {
  let app: FastifyInstance;
  let accessToken: string;
  let userId: string;
  let otherAccessToken: string;

  beforeAll(async () => {
    app = await buildApp();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await app.db.collection("users").deleteMany({});
    await app.db.collection("sessions").deleteMany({});
    await app.db.collection<WorkoutTemplateDocument>("workout_templates").deleteMany({});
    await app.db.collection("exercise_variants").deleteMany({});
    await app.db.collection<ExerciseDocument>("exercises").deleteMany({});

    const user = await seedUser(app, { email: "templates@example.com" });
    const other = await seedUser(app, { email: "other-templates@example.com" });
    userId = user.id;
    ({ accessToken } = app.signTokens({ id: user.id, email: user.email, role: user.role }));
    ({ accessToken: otherAccessToken } = app.signTokens({
      id: other.id,
      email: other.email,
      role: other.role,
    }));

    await app.db
      .collection<ExerciseDocument>("exercises")
      .insertMany([
        catalogExercise("0001", "weight_reps", "Développé couché"),
        catalogExercise("0002", "bodyweight_reps", "Pompes"),
        catalogExercise("0003", "reps", "Tractions"),
        catalogExercise("0004", "duration", "Gainage"),
        catalogExercise("0005", "distance", "Course"),
      ]);
  });

  async function create(payload: Record<string, unknown>, token = accessToken) {
    return app.inject({
      method: "POST",
      url: `${API_PREFIX}/workout-templates`,
      headers: { authorization: `Bearer ${token}` },
      payload,
    });
  }

  it("creates a full aggregate with server-generated ids", async () => {
    const response = await create(body());
    expect(response.statusCode).toBe(201);
    const template = response.json();

    expect(template.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(template.name).toBe("Push du lundi");
    expect(template.note).toBeNull();
    expect(template.blocks).toHaveLength(1);
    expect(template.blocks[0].id).toMatch(/^[0-9a-f-]{36}$/);
    expect(template.blocks[0].items[0].id).toMatch(/^[0-9a-f-]{36}$/);
    expect(template.blocks[0].items[0].sets[0].id).toMatch(/^[0-9a-f-]{36}$/);
    expect(template.blocks[0].items[0].sets[0].target).toEqual({
      reps: 10,
      weightKg: 40,
      durationSec: null,
      distanceM: null,
    });
    expect(template.deletedAt).toBeNull();

    const stored = await app.db
      .collection<WorkoutTemplateDocument>("workout_templates")
      .findOne({ _id: template.id });
    expect(stored?.userId).toBe(userId);
    expect(stored?.serverUpdatedAt).toBeInstanceOf(Date);
  });

  it("accepts target values for each tracking type", async () => {
    const cases: Array<{ exerciseId: string; target: Record<string, unknown> }> = [
      { exerciseId: "0001", target: { targetReps: 8, targetWeightKg: 60 } },
      { exerciseId: "0002", target: { targetReps: 12 } },
      { exerciseId: "0003", target: { targetReps: 5 } },
      { exerciseId: "0004", target: { targetDurationSec: 60 } },
      { exerciseId: "0005", target: { targetDistanceM: 1000 } },
    ];

    for (const testCase of cases) {
      const response = await create(
        body({
          name: `Séance ${testCase.exerciseId}`,
          blocks: [
            {
              kind: "single",
              items: [
                {
                  exerciseId: testCase.exerciseId,
                  sets: [set(testCase.target)],
                },
              ],
            },
          ],
        })
      );
      expect({ id: testCase.exerciseId, status: response.statusCode }).toEqual({
        id: testCase.exerciseId,
        status: 201,
      });
    }
  });

  it("accepts superset and circuit blocks", async () => {
    const response = await create(
      body({
        blocks: [
          {
            kind: "superset",
            rounds: 3,
            restAfterBlockSec: 90,
            items: [
              { exerciseId: "0001", sets: [set({ targetReps: 10, targetWeightKg: 40 })] },
              { exerciseId: "0002", sets: [set({ targetReps: 12 })] },
            ],
          },
          {
            kind: "circuit",
            rounds: 2,
            items: [
              { exerciseId: "0003", sets: [set({ targetReps: 5 })] },
              { exerciseId: "0004", sets: [set({ targetDurationSec: 45 })] },
              { exerciseId: "0005", sets: [set({ targetDistanceM: 400 })] },
            ],
          },
        ],
      })
    );
    expect(response.statusCode).toBe(201);
    expect(response.json().blocks).toHaveLength(2);
  });

  it("rejects validation errors with the faulty field path", async () => {
    const emptyName = await create(body({ name: " " }));
    expect(emptyName.statusCode).toBe(422);
    expect(emptyName.json().error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: "name" })])
    );

    const noBlocks = await create(body({ blocks: [] }));
    expect(noBlocks.statusCode).toBe(422);
    expect(noBlocks.json().error.details[0].path).toBe("blocks");

    const singleTwoItems = await create(
      body({
        blocks: [
          {
            kind: "single",
            items: [
              { exerciseId: "0001", sets: [set({ targetReps: 10 })] },
              { exerciseId: "0002", sets: [set({ targetReps: 10 })] },
            ],
          },
        ],
      })
    );
    expect(singleTwoItems.statusCode).toBe(422);
    expect(singleTwoItems.json().error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: "blocks[0].items" })])
    );

    const supersetOne = await create(
      body({
        blocks: [
          {
            kind: "superset",
            items: [{ exerciseId: "0001", sets: [set({ targetReps: 10 })] }],
          },
        ],
      })
    );
    expect(supersetOne.statusCode).toBe(422);

    const circuitTwo = await create(
      body({
        blocks: [
          {
            kind: "circuit",
            items: [
              { exerciseId: "0001", sets: [set({ targetReps: 10 })] },
              { exerciseId: "0002", sets: [set({ targetReps: 10 })] },
            ],
          },
        ],
      })
    );
    expect(circuitTwo.statusCode).toBe(422);
  });

  it("rejects unknown exercises, unknown variants and incoherent targets", async () => {
    const unknown = await create(
      body({
        blocks: [
          {
            kind: "single",
            items: [{ exerciseId: "9999", sets: [set({ targetReps: 10 })] }],
          },
        ],
      })
    );
    expect(unknown.statusCode).toBe(422);
    expect(unknown.json().error.details).toEqual([
      expect.objectContaining({ path: "blocks[0].items[0].exerciseId" }),
    ]);

    const variant = await create(
      body({
        blocks: [
          {
            kind: "single",
            items: [
              {
                exerciseId: "0001",
                fallbackVariantId: "missing-variant",
                sets: [set({ targetReps: 10 })],
              },
            ],
          },
        ],
      })
    );
    expect(variant.statusCode).toBe(422);
    expect(variant.json().error.details).toEqual([
      expect.objectContaining({ path: "blocks[0].items[0].fallbackVariantId" }),
    ]);

    const incoherent = await create(
      body({
        blocks: [
          {
            kind: "single",
            items: [
              {
                exerciseId: "0004", // duration
                sets: [set({ targetReps: 10, targetWeightKg: 20 })],
              },
            ],
          },
        ],
      })
    );
    expect(incoherent.statusCode).toBe(422);
    expect(incoherent.json().error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: "blocks[0].items[0].sets[0].targetReps" }),
        expect.objectContaining({ path: "blocks[0].items[0].sets[0].targetWeightKg" }),
      ])
    );
  });

  it("rejects a work set without a positive target", async () => {
    const response = await create(
      body({
        blocks: [
          {
            kind: "single",
            items: [{ exerciseId: "0001", sets: [set({ targetReps: null, targetWeightKg: 0 })] }],
          },
        ],
      })
    );
    expect(response.statusCode).toBe(422);
    expect(response.json().error.details).toEqual([
      expect.objectContaining({ path: "blocks[0].items[0].sets[0]" }),
    ]);
  });

  it("is idempotent on clientRequestId", async () => {
    const first = await create(body({ clientRequestId: "mcp-push-1" }));
    const second = await create(body({ clientRequestId: "mcp-push-1", name: "Autre nom" }));
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(201);
    expect(second.json().id).toBe(first.json().id);
    expect(second.json().name).toBe("Push du lundi");

    const count = await app.db
      .collection<WorkoutTemplateDocument>("workout_templates")
      .countDocuments({ userId });
    expect(count).toBe(1);
  });

  it("is returned by sync pull and readable by a second client", async () => {
    const created = await create(body());
    const template = created.json();

    const pull = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/sync/pull?limit=100`,
      headers: { authorization: `Bearer ${otherAccessToken}` },
    });
    expect(pull.statusCode).toBe(200);
    // The other user must not see it.
    expect(
      pull
        .json()
        .changes.workoutTemplate.filter((change: { id: string }) => change.id === template.id)
    ).toHaveLength(0);

    const ownPull = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/sync/pull?limit=100`,
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(ownPull.statusCode).toBe(200);
    expect(ownPull.json().changes.workoutTemplate).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: template.id,
          data: expect.objectContaining({ name: "Push du lundi", blocks: expect.any(Array) }),
        }),
      ])
    );

    const list = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/workout-templates?page=1&limit=20`,
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().meta.total).toBe(1);
    expect(list.json().data[0].id).toBe(template.id);

    const detail = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/workout-templates/${template.id}`,
      headers: { authorization: `Bearer ${otherAccessToken}` },
    });
    expect(detail.statusCode).toBe(404);
  });

  it("requires authentication", async () => {
    const response = await app.inject({
      method: "POST",
      url: `${API_PREFIX}/workout-templates`,
      payload: body(),
    });
    expect(response.statusCode).toBe(401);
  });
});
