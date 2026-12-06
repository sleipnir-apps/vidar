import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import type { FastifyInstance } from "fastify";
import { API_PREFIX } from "../../config/api-prefix";
import { buildApp } from "../../test/helpers/build-app";
import { seedUser } from "../../test/helpers/seed";
import { baseNameKey, normalizeText } from "../catalog/catalog.normalizer";
import type { ExerciseDocument } from "./exercise.repository";

const CUSTOM_EXERCISE = {
  name: "Développé haltères",
  type: "force",
  bodyPart: "poitrine",
  equipment: "Bande élastique",
  target: "Pectoraux",
  muscleGroup: "Pectoraux",
  secondaryMuscles: ["Triceps"],
  instructions: "Pousser.",
  instructionSteps: ["S'allonger.", "Pousser."],
  trackingType: "weight_reps",
} as const;

function catalogDocument(
  overrides: Partial<ExerciseDocument> & Pick<ExerciseDocument, "_id" | "name">
): ExerciseDocument {
  const now = new Date("2024-01-01T00:00:00.000Z");
  const { _id, name, ...rest } = overrides;
  return {
    _id,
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
    imagePath: "images/0001.jpg",
    gifPath: "videos/0001.gif",
    attribution: "Source",
    trackingType: "weight_reps",
    duplicateOf: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    serverUpdatedAt: now,
    schemaVersion: 1,
    ...rest,
  };
}

describe("Exercise routes", () => {
  let app: FastifyInstance;
  let accessToken: string;
  let otherAccessToken: string;
  let userId: string;
  let otherUserId: string;

  beforeAll(async () => {
    app = await buildApp();
  });

  beforeEach(async () => {
    await app.db.collection<ExerciseDocument>("exercises").deleteMany({});
    await app.db.collection("exercise_variants").deleteMany({});
    await app.db.collection("users").deleteMany({});

    const user = await seedUser(app, { email: "exercises@example.com" });
    const other = await seedUser(app, { email: "other@example.com" });
    userId = user.id;
    otherUserId = other.id;
    ({ accessToken } = app.signTokens({ id: user.id, email: user.email, role: user.role }));
    ({ accessToken: otherAccessToken } = app.signTokens({
      id: other.id,
      email: other.email,
      role: other.role,
    }));

    await app.db.collection<ExerciseDocument>("exercises").insertMany([
      catalogDocument({ _id: "0001", name: "Développé couché" }),
      catalogDocument({
        _id: "0002",
        name: "Développé incliné",
        target: "Épaules",
        secondaryMuscles: ["Triceps"],
        equipment: "barre",
      }),
      catalogDocument({
        _id: "0003",
        name: "Squat",
        bodyPart: "jambes",
        target: "Quadriceps",
        muscleGroup: "Quadriceps",
        equipment: "barre",
      }),
      catalogDocument({
        _id: "0004",
        name: "Course",
        type: "cardio",
        trackingType: "duration",
        bodyPart: "cardio",
        target: "Cardio",
        muscleGroup: "Cardio",
        equipment: "aucun",
      }),
      catalogDocument({
        _id: "0005",
        name: "Développé couché (variante)",
        duplicateOf: "0001",
      }),
    ]);
  });

  afterAll(async () => {
    await app.close();
  });

  const authHeader = () => ({ Authorization: `Bearer ${accessToken}` });
  const otherHeader = () => ({ Authorization: `Bearer ${otherAccessToken}` });

  describe("GET /exercises", () => {
    it("returns catalog exercises without duplicates by default", async () => {
      const res = await app.inject({
        method: "GET",
        url: `${API_PREFIX}/exercises`,
        headers: authHeader(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      // total counts the matching catalog (duplicates included); data hides them.
      expect(body.meta.total).toBe(5);
      expect(body.data).toHaveLength(4);
      expect(body.data.map((exercise: { id: string }) => exercise.id)).not.toContain("0005");
    });

    it("includes duplicates when asked", async () => {
      const res = await app.inject({
        method: "GET",
        url: `${API_PREFIX}/exercises?includeDuplicates=true`,
        headers: authHeader(),
      });

      expect(res.statusCode).toBe(200);
      expect(res.json().meta.total).toBe(5);
      expect(res.json().data).toHaveLength(5);
    });

    it("filters by body part, target, muscle, equipment and type", async () => {
      const cases: Array<[string, number]> = [
        ["bodyPart=poitrine", 3],
        ["target=Quadriceps", 1],
        ["secondaryMuscle=Triceps", 1],
        ["muscle=Triceps", 1],
        ["equipment=barre", 4],
        ["type=cardio", 1],
        ["trackingType=duration", 1],
      ];

      for (const [query, expected] of cases) {
        const res = await app.inject({
          method: "GET",
          url: `${API_PREFIX}/exercises?${query}`,
          headers: authHeader(),
        });
        expect(res.statusCode).toBe(200);
        expect(res.json().meta.total).toBe(expected);
      }
    });

    it("filters by source", async () => {
      await app.db
        .collection<ExerciseDocument>("exercises")
        .insertOne(
          catalogDocument({ _id: "custom-source", name: "Perso source", ownerId: otherUserId })
        );

      const catalog = await app.inject({
        method: "GET",
        url: `${API_PREFIX}/exercises?source=catalog`,
        headers: authHeader(),
      });
      expect(catalog.json().meta.total).toBe(5);

      const custom = await app.inject({
        method: "GET",
        url: `${API_PREFIX}/exercises?source=custom`,
        headers: authHeader(),
      });
      expect(custom.json().meta.total).toBe(0);

      const all = await app.inject({
        method: "GET",
        url: `${API_PREFIX}/exercises?source=all`,
        headers: authHeader(),
      });
      expect(all.json().meta.total).toBe(5);
    });

    it("searches accents and case insensitively", async () => {
      const res = await app.inject({
        method: "GET",
        url: `${API_PREFIX}/exercises?search=developpe`,
        headers: authHeader(),
      });

      expect(res.statusCode).toBe(200);
      // 0001, 0002 and the known duplicate 0005 all match "développé".
      expect(res.json().meta.total).toBe(3);
      expect(res.json().data).toHaveLength(2);
    });

    it("paginates", async () => {
      const res = await app.inject({
        method: "GET",
        url: `${API_PREFIX}/exercises?limit=2&page=2`,
        headers: authHeader(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data).toHaveLength(2);
      expect(body.meta).toMatchObject({ page: 2, limit: 2, total: 5, totalPages: 3 });
    });

    it("rejects out-of-range pagination", async () => {
      const res = await app.inject({
        method: "GET",
        url: `${API_PREFIX}/exercises?page=0`,
        headers: authHeader(),
      });
      expect(res.statusCode).toBe(400);
    });

    it("exposes relative media URLs", async () => {
      const res = await app.inject({
        method: "GET",
        url: `${API_PREFIX}/exercises/0001`,
        headers: authHeader(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.source).toBe("catalog");
      expect(body.image).toBe(`${API_PREFIX}/media/images/0001.jpg`);
      expect(body.gifUrl).toBe(`${API_PREFIX}/media/videos/0001.gif`);
    });

    it("lists distinct filter values with counts", async () => {
      const res = await app.inject({
        method: "GET",
        url: `${API_PREFIX}/exercises/filters`,
        headers: authHeader(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.bodyPart).toContainEqual({ value: "poitrine", count: 2 });
      expect(body.equipment).toContainEqual({ value: "barre", count: 3 });
      expect(body.muscle).toContainEqual({ value: "Triceps", count: 1 });
      expect(body.type).toContainEqual({ value: "force", count: 3 });
      expect(body.trackingType).toContainEqual({ value: "weight_reps", count: 3 });
    });

    it("returns 401 without a token", async () => {
      const res = await app.inject({ method: "GET", url: `${API_PREFIX}/exercises` });
      expect(res.statusCode).toBe(401);
    });
  });

  describe("custom exercises", () => {
    it("creates a custom exercise and normalizes it", async () => {
      const res = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/exercises`,
        headers: authHeader(),
        payload: CUSTOM_EXERCISE,
      });

      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.source).toBe("custom");
      expect(body.equipment).toBe("élastique");
      const stored = await app.db
        .collection<ExerciseDocument>("exercises")
        .findOne({ _id: body.id });
      expect(stored?.ownerId).toBe(userId);
      expect(stored?.isCustom).toBe(true);
    });

    it("lists only the user's own custom exercises under source=custom", async () => {
      await app.db.collection<ExerciseDocument>("exercises").insertOne(
        catalogDocument({
          _id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
          name: "Perso autre",
          ownerId: otherUserId,
          isCustom: true,
        })
      );

      await app.inject({
        method: "POST",
        url: `${API_PREFIX}/exercises`,
        headers: authHeader(),
        payload: CUSTOM_EXERCISE,
      });

      const res = await app.inject({
        method: "GET",
        url: `${API_PREFIX}/exercises?source=custom`,
        headers: authHeader(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.meta.total).toBe(1);
      expect(body.data[0].source).toBe("custom");
    });

    it("updates a custom exercise without resetting omitted fields", async () => {
      const created = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/exercises`,
        headers: authHeader(),
        payload: CUSTOM_EXERCISE,
      });
      const id = created.json().id;

      const res = await app.inject({
        method: "PATCH",
        url: `${API_PREFIX}/exercises/${id}`,
        headers: authHeader(),
        payload: { name: "Nouveau nom" },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.name).toBe("Nouveau nom");
      expect(body.secondaryMuscles).toEqual(["Triceps"]);
      expect(body.instructions).toBe("Pousser.");
    });

    it("rejects updates and deletes on catalog or foreign exercises", async () => {
      const catalogRes = await app.inject({
        method: "PATCH",
        url: `${API_PREFIX}/exercises/0001`,
        headers: authHeader(),
        payload: { name: "Hack" },
      });
      expect(catalogRes.statusCode).toBe(403);

      const foreign = await app.db.collection<ExerciseDocument>("exercises").insertOne(
        catalogDocument({
          _id: "ffffffff-ffff-ffff-ffff-ffffffffffff",
          name: "Perso autre",
          ownerId: otherUserId,
          isCustom: true,
        })
      );
      expect(foreign.acknowledged).toBe(true);

      const foreignRes = await app.inject({
        method: "DELETE",
        url: `${API_PREFIX}/exercises/ffffffff-ffff-ffff-ffff-ffffffffffff`,
        headers: authHeader(),
      });
      expect(foreignRes.statusCode).toBe(404);
    });

    it("soft-deletes a custom exercise", async () => {
      const created = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/exercises`,
        headers: authHeader(),
        payload: CUSTOM_EXERCISE,
      });
      const id = created.json().id;

      const deleted = await app.inject({
        method: "DELETE",
        url: `${API_PREFIX}/exercises/${id}`,
        headers: authHeader(),
      });
      expect(deleted.statusCode).toBe(204);

      const fetched = await app.inject({
        method: "GET",
        url: `${API_PREFIX}/exercises/${id}`,
        headers: authHeader(),
      });
      expect(fetched.statusCode).toBe(404);

      const stored = await app.db.collection<ExerciseDocument>("exercises").findOne({ _id: id });
      expect(stored?.deletedAt).toBeInstanceOf(Date);
    });
  });

  describe("similar exercises", () => {
    it("ranks exercises sharing the movement first", async () => {
      const res = await app.inject({
        method: "GET",
        url: `${API_PREFIX}/exercises/0001/similar`,
        headers: authHeader(),
      });

      expect(res.statusCode).toBe(200);
      const body = res.json();
      expect(body.data.length).toBeGreaterThan(0);
      expect(body.data[0].id).toBe("0002");
    });
  });

  describe("variants", () => {
    it("creates, lists, updates and deletes a variant", async () => {
      const created = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/exercises/0001/variants`,
        headers: authHeader(),
        payload: { label: "Prise serrée", linkedExerciseId: "0002" },
      });
      expect(created.statusCode).toBe(201);
      const variant = created.json();
      expect(variant.exerciseId).toBe("0001");

      const listed = await app.inject({
        method: "GET",
        url: `${API_PREFIX}/exercises/0001/variants`,
        headers: authHeader(),
      });
      expect(listed.json().data).toHaveLength(1);

      const updated = await app.inject({
        method: "PATCH",
        url: `${API_PREFIX}/variants/${variant.id}`,
        headers: authHeader(),
        payload: { label: "Prise large" },
      });
      expect(updated.statusCode).toBe(200);
      expect(updated.json().label).toBe("Prise large");

      const deleted = await app.inject({
        method: "DELETE",
        url: `${API_PREFIX}/variants/${variant.id}`,
        headers: authHeader(),
      });
      expect(deleted.statusCode).toBe(204);
    });

    it("hides variants from another user", async () => {
      const created = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/exercises/0001/variants`,
        headers: authHeader(),
        payload: { label: "Perso" },
      });

      const res = await app.inject({
        method: "PATCH",
        url: `${API_PREFIX}/variants/${created.json().id}`,
        headers: otherHeader(),
        payload: { label: "Volé" },
      });
      expect(res.statusCode).toBe(404);
    });

    it("rejects a variant for an unknown linked exercise", async () => {
      const res = await app.inject({
        method: "POST",
        url: `${API_PREFIX}/exercises/0001/variants`,
        headers: authHeader(),
        payload: { label: "Lien cassé", linkedExerciseId: "9999" },
      });
      expect(res.statusCode).toBe(404);
    });
  });
});
