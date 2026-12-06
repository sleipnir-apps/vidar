import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import type { FastifyInstance } from "fastify";
import type { SyncOperation } from "@template/contracts";
import { API_PREFIX } from "../../config/api-prefix";
import { buildApp } from "../../test/helpers/build-app";
import { seedUser } from "../../test/helpers/seed";

interface StoredExercise {
  _id: string;
  name?: string;
  [key: string]: unknown;
}

function iso(offsetMs = 0): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

function newId(): string {
  return crypto.randomUUID();
}

function exerciseOperation(
  id: string,
  updatedAt: string,
  overrides: { name?: string; deletedAt?: string | null } = {}
): SyncOperation {
  return {
    entity: "exercise",
    op: "upsert",
    id,
    updatedAt,
    deletedAt: overrides.deletedAt ?? null,
    data: {
      name: overrides.name ?? "Exercice perso",
      type: "force",
      bodyPart: "poitrine",
      equipment: "haltère",
      target: "Pectoraux",
      muscleGroup: "Pectoraux",
      secondaryMuscles: [],
      instructions: "",
      instructionSteps: [],
      trackingType: "weight_reps",
      createdAt: iso(-60_000),
    },
  };
}

function templateOperation(id: string, updatedAt: string, exerciseId: string): SyncOperation {
  return {
    entity: "workoutTemplate",
    op: "upsert",
    id,
    updatedAt,
    deletedAt: null,
    data: {
      name: "Séance A",
      blocks: [
        {
          id: "block-1",
          kind: "single",
          rounds: 1,
          exercises: [
            {
              id: "template-exercise-1",
              exerciseId,
              note: null,
              restSec: 90,
              fallbackVariantId: null,
              sets: [
                {
                  id: "set-1",
                  kind: "work",
                  target: { reps: 10, weightKg: 40, durationSec: null, distanceM: null },
                },
              ],
            },
          ],
        },
      ],
      createdAt: iso(-60_000),
    },
  };
}

function routineOperation(id: string, updatedAt: string, templateId: string): SyncOperation {
  return {
    entity: "routine",
    op: "upsert",
    id,
    updatedAt,
    deletedAt: null,
    data: {
      name: "Boucle A",
      status: "active",
      isCyclic: false,
      templateIds: [templateId],
      nextIndex: 0,
      createdAt: iso(-60_000),
    },
  };
}

function favoriteOperation(
  id: string,
  updatedAt: string,
  exerciseId: string,
  deletedAt: string | null = null
): SyncOperation {
  return {
    entity: "exerciseFavorite",
    op: "upsert",
    id,
    updatedAt,
    deletedAt,
    data: { exerciseId, createdAt: iso(-60_000) },
  };
}

function sessionOperation(id: string, updatedAt: string): SyncOperation {
  return {
    entity: "session",
    op: "upsert",
    id,
    updatedAt,
    deletedAt: null,
    data: {
      templateId: null,
      routineId: null,
      status: "completed",
      startedAt: iso(-120_000),
      finishedAt: iso(-60_000),
      countedInRoutine: false,
      snapshot: { templateId: null, name: "Séance libre", blocks: [] },
      performed: [],
      notes: null,
      restEndsAt: null,
      createdAt: iso(-120_000),
    },
  };
}

describe("Sync routes", () => {
  let app: FastifyInstance;
  let accessToken: string;
  let otherAccessToken: string;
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
      "sync_log",
    ]) {
      await app.db.collection(collection).deleteMany({});
    }

    const user = await seedUser(app, { email: "sync@example.com" });
    const other = await seedUser(app, { email: "sync-other@example.com" });
    userId = user.id;
    ({ accessToken } = app.signTokens({ id: user.id, email: user.email, role: user.role }));
    ({ accessToken: otherAccessToken } = app.signTokens({
      id: other.id,
      email: other.email,
      role: other.role,
    }));

    await app.db.collection<StoredExercise>("exercises").insertOne({
      _id: "0001",
      ownerId: null,
      isCustom: false,
      name: "Développé couché",
      nameNormalized: "developpe couche",
      baseNameNormalized: "developpe couche",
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
      trackingType: "weight_reps",
      duplicateOf: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      serverUpdatedAt: new Date(),
      schemaVersion: 1,
    });
  });

  afterAll(async () => {
    await app.close();
  });

  const push = (operations: SyncOperation[], token = accessToken) =>
    app.inject({
      method: "POST",
      url: `${API_PREFIX}/sync/push`,
      headers: { Authorization: `Bearer ${token}` },
      payload: { clientId: "test-device", operations },
    });

  const pull = (cursor?: string, limit?: number, token = accessToken) => {
    const params = new URLSearchParams();
    if (cursor) params.set("cursor", cursor);
    if (limit) params.set("limit", String(limit));
    const query = params.toString();
    return app.inject({
      method: "GET",
      url: `${API_PREFIX}/sync/pull${query ? `?${query}` : ""}`,
      headers: { Authorization: `Bearer ${token}` },
    });
  };

  it("applies an operation then reports a replay as stale without duplicating", async () => {
    const id = newId();
    const updatedAt = iso();

    const first = await push([exerciseOperation(id, updatedAt)]);
    expect(first.statusCode).toBe(200);
    expect(first.json().results[0].status).toBe("applied");

    const replay = await push([exerciseOperation(id, updatedAt)]);
    expect(replay.statusCode).toBe(200);
    const result = replay.json().results[0];
    expect(result.status).toBe("stale");
    expect(result.current.id).toBe(id);
    expect(await app.db.collection<StoredExercise>("exercises").countDocuments({ _id: id })).toBe(
      1
    );
  });

  it("keeps the newer version when an older update arrives", async () => {
    const id = newId();
    const newer = iso();

    await push([exerciseOperation(id, newer, { name: "Version serveur" })]);

    const res = await push([exerciseOperation(id, iso(-10_000), { name: "Version ancienne" })]);
    expect(res.json().results[0].status).toBe("stale");

    const stored = await app.db.collection<StoredExercise>("exercises").findOne({ _id: id });
    expect(stored?.name).toBe("Version serveur");
  });

  it("applies an update with a newer timestamp", async () => {
    const id = newId();

    await push([exerciseOperation(id, iso(-10_000), { name: "Avant" })]);
    const res = await push([exerciseOperation(id, iso(), { name: "Après" })]);

    expect(res.json().results[0].status).toBe("applied");
    const stored = await app.db.collection<StoredExercise>("exercises").findOne({ _id: id });
    expect(stored?.name).toBe("Après");
  });

  it("rejects catalog ids and exercises owned by another user", async () => {
    const catalog = await push([exerciseOperation("0001", iso())]);
    expect(catalog.json().results[0].status).toBe("rejected");

    const id = newId();
    await push([exerciseOperation(id, iso())]);

    const foreign = await push(
      [exerciseOperation(id, iso(10_000), { name: "Vol" })],
      otherAccessToken
    );
    expect(foreign.json().results[0].status).toBe("rejected");

    const stored = await app.db.collection<StoredExercise>("exercises").findOne({ _id: id });
    expect(stored?.name).toBe("Exercice perso");
  });

  it("applies a batch in dependency order regardless of input order", async () => {
    const exerciseId = newId();
    const templateId = newId();
    const updatedAt = iso();

    const res = await push([
      templateOperation(templateId, updatedAt, exerciseId),
      exerciseOperation(exerciseId, updatedAt),
    ]);

    expect(res.statusCode).toBe(200);
    const results = res.json().results;
    expect(results.every((result: { status: string }) => result.status === "applied")).toBe(true);
    expect(await app.db.collection("workout_templates").countDocuments()).toBe(1);
  });

  it("rejects references to entities the user cannot see", async () => {
    const templateId = newId();
    const res = await push([templateOperation(templateId, iso(), "9999")]);

    expect(res.json().results[0].status).toBe("rejected");
    expect(await app.db.collection("workout_templates").countDocuments()).toBe(0);
  });

  it("rejects a routine whose templates are missing", async () => {
    const res = await push([routineOperation(newId(), iso(), "missing")]);
    expect(res.json().results[0].status).toBe("rejected");
  });

  it("enforces one active favorite per exercise", async () => {
    const first = await push([favoriteOperation(newId(), iso(), "0001")]);
    expect(first.json().results[0].status).toBe("applied");

    const second = await push([favoriteOperation(newId(), iso(1000), "0001")]);
    expect(second.json().results[0].status).toBe("stale");
    expect(await app.db.collection("exercise_favorites").countDocuments()).toBe(1);
  });

  it("accepts a second favorite once the first is deleted", async () => {
    const firstId = newId();
    await push([favoriteOperation(firstId, iso(-10_000), "0001")]);
    await push([favoriteOperation(firstId, iso(-5_000), "0001", iso(-5_000))]);

    const second = await push([favoriteOperation(newId(), iso(), "0001")]);
    expect(second.json().results[0].status).toBe("applied");
  });

  it("applies sessions and writes an audit log", async () => {
    const id = newId();
    const res = await push([sessionOperation(id, iso())]);

    expect(res.json().results[0].status).toBe("applied");
    expect(await app.db.collection<{ _id: string }>("sessions").countDocuments({ _id: id })).toBe(
      1
    );

    const log = await app.db
      .collection("sync_log")
      .findOne({ userId, entityId: id, status: "applied" });
    expect(log).not.toBeNull();
  });

  it("returns 400 for an invalid operation batch", async () => {
    const res = await app.inject({
      method: "POST",
      url: `${API_PREFIX}/sync/push`,
      headers: { Authorization: `Bearer ${accessToken}` },
      payload: { clientId: "test-device", operations: [{ entity: "exercise" }] },
    });
    expect(res.statusCode).toBe(400);
  });

  it("pulls changes page by page, including tombstones", async () => {
    const exerciseId = newId();
    const favoriteId = newId();
    const sessionId = newId();

    await push([
      exerciseOperation(exerciseId, iso(-3000)),
      favoriteOperation(favoriteId, iso(-2000), "0001"),
      sessionOperation(sessionId, iso(-1000)),
    ]);
    await push([favoriteOperation(favoriteId, iso(), "0001", iso())]);

    // The catalog is shared by every user; drop it so the assertions only see
    // the freshly synced user entities.
    await app.db.collection<StoredExercise>("exercises").deleteMany({ ownerId: null });

    const first = await pull(undefined, 2);
    expect(first.statusCode).toBe(200);
    const firstBody = first.json();
    expect(firstBody.changes).toHaveLength(2);
    expect(firstBody.hasMore).toBe(true);
    expect(firstBody.nextCursor).toBeString();

    const second = await pull(firstBody.nextCursor, 2);
    const secondBody = second.json();
    expect(secondBody.changes).toHaveLength(1);
    expect(secondBody.hasMore).toBe(false);

    const third = await pull(secondBody.nextCursor, 2);
    expect(third.json().changes).toHaveLength(0);

    const all = [...firstBody.changes, ...secondBody.changes];
    const entities = new Set(all.map((change: { entity: string }) => change.entity));
    expect(entities).toEqual(new Set(["exercise", "exerciseFavorite", "session"]));
  });

  it("does not leak another user's changes", async () => {
    await push([exerciseOperation(newId(), iso())]);
    await app.db.collection<StoredExercise>("exercises").deleteMany({ ownerId: null });

    const res = await pull(undefined, 100, otherAccessToken);
    expect(res.json().changes).toHaveLength(0);
  });

  it("returns 400 for an invalid cursor", async () => {
    const res = await pull("not-a-cursor");
    expect(res.statusCode).toBe(400);
  });
});
