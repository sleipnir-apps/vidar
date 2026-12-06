import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import type { FastifyInstance } from "fastify";
import { API_PREFIX } from "../../config/api-prefix";
import { buildApp } from "../../test/helpers/build-app";
import { seedUser } from "../../test/helpers/seed";

describe("GET /export", () => {
  let app: FastifyInstance;
  let accessToken: string;
  let userId: string;

  beforeAll(async () => {
    app = await buildApp();
  });

  beforeEach(async () => {
    for (const collection of [
      "users",
      "exercises",
      "exercise_variants",
      "workout_templates",
      "routines",
      "exercise_favorites",
      "sessions",
      "user_settings",
    ]) {
      await app.db.collection(collection).deleteMany({});
    }

    const user = await seedUser(app, { email: "export@example.com" });
    userId = user.id;
    ({ accessToken } = app.signTokens({ id: user.id, email: user.email, role: user.role }));
  });

  afterAll(async () => {
    await app.close();
  });

  it("exports only the user's own data", async () => {
    const exerciseId = crypto.randomUUID();
    const push = await app.inject({
      method: "POST",
      url: `${API_PREFIX}/sync/push`,
      headers: { Authorization: `Bearer ${accessToken}` },
      payload: {
        clientId: "export-test",
        operations: [
          {
            operationId: crypto.randomUUID(),
            entityType: "exercise",
            entityId: exerciseId,
            action: "create",
            updatedAt: new Date().toISOString(),
            deletedAt: null,
            payload: {
              name: "Exercice export",
              type: "force",
              bodyPart: "dos",
              equipment: "barre",
              target: "Dorsaux",
              muscleGroup: "Dorsaux",
              secondaryMuscles: [],
              instructions: "",
              instructionSteps: [],
              trackingType: "weight_reps",
              createdAt: new Date().toISOString(),
            },
          },
        ],
      },
    });
    expect(push.statusCode).toBe(200);

    await app.db.collection<Record<string, unknown> & { _id: string }>("exercises").insertOne({
      _id: "0001",
      ownerId: null,
      isCustom: false,
      name: "Catalogue",
      nameNormalized: "catalogue",
      baseNameNormalized: "catalogue",
      type: "force",
      bodyPart: "dos",
      equipment: "barre",
      equipmentRaw: "Barre",
      target: "Dorsaux",
      muscleGroup: "Dorsaux",
      muscleGroupRaw: "Dorsaux",
      secondaryMuscles: [],
      secondaryMusclesRaw: [],
      instructions: "",
      instructionSteps: [],
      imagePath: null,
      gifPath: null,
      attribution: null,
      trackingType: "weight_reps",
      duplicateOf: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      serverUpdatedAt: new Date(),
      schemaVersion: 1,
    });

    const res = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/export`,
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.schemaVersion).toBe(1);
    expect(body.user.id).toBe(userId);
    expect(body.customExercises.map((exercise: { id: string }) => exercise.id)).toEqual([
      exerciseId,
    ]);
    expect(body.variants).toEqual([]);
    expect(body.workoutTemplates).toEqual([]);
    expect(body.routines).toEqual([]);
    expect(body.favorites).toEqual([]);
    expect(body.sessions).toEqual([]);
    expect(body.settings).toBeNull();
  });

  it("returns 401 without a token", async () => {
    const res = await app.inject({ method: "GET", url: `${API_PREFIX}/export` });
    expect(res.statusCode).toBe(401);
  });
});
