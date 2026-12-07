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

interface OperationOptions {
  operationId?: string;
  action?: "create" | "update" | "delete";
  deletedAt?: string | null;
}

function operation(
  entityType: SyncOperation["entityType"],
  entityId: string,
  payload: unknown,
  updatedAt: string,
  options: OperationOptions = {}
): SyncOperation {
  return {
    operationId: options.operationId ?? newId(),
    entityType,
    entityId,
    action: options.action ?? "create",
    updatedAt,
    deletedAt: options.deletedAt ?? null,
    payload,
  } as SyncOperation;
}

function exerciseOperation(
  id: string,
  updatedAt: string,
  overrides: {
    name?: string;
    deletedAt?: string | null;
    action?: "create" | "update" | "delete";
  } = {}
): SyncOperation {
  return operation(
    "exercise",
    id,
    overrides.action === "delete"
      ? null
      : {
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
    updatedAt,
    { deletedAt: overrides.deletedAt, action: overrides.action }
  );
}

function templateOperation(id: string, updatedAt: string, exerciseId: string): SyncOperation {
  return operation(
    "workoutTemplate",
    id,
    {
      name: "Séance A",
      note: null,
      blocks: [
        {
          id: "block-1",
          kind: "single",
          rounds: 1,
          restAfterBlockSec: 0,
          items: [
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
                  restSec: null,
                  target: { reps: 10, weightKg: 40, durationSec: null, distanceM: null },
                },
              ],
            },
          ],
        },
      ],
      createdAt: iso(-60_000),
    },
    updatedAt
  );
}

function routineOperation(id: string, updatedAt: string, templateId: string): SyncOperation {
  return operation(
    "routine",
    id,
    {
      name: "Boucle A",
      status: "active",
      isCyclic: false,
      entries: [{ id: "entry-1", workoutTemplateId: templateId }],
      cursorIndex: 0,
      cycleCount: 0,
      createdAt: iso(-60_000),
    },
    updatedAt
  );
}

function favoriteOperation(
  id: string,
  updatedAt: string,
  exerciseId: string,
  deletedAt: string | null = null,
  action: "create" | "update" | "delete" = "create"
): SyncOperation {
  return operation(
    "exerciseFavorite",
    id,
    action === "delete" ? null : { exerciseId, createdAt: iso(-60_000) },
    updatedAt,
    { deletedAt, action }
  );
}

function sessionOperation(
  id: string,
  updatedAt: string,
  options: { status?: "in_progress" | "completed" | "ended_early"; endedAt?: string | null } = {}
): SyncOperation {
  const status = options.status ?? "completed";
  return operation(
    "session",
    id,
    {
      templateId: null,
      loopId: null,
      loopEntryId: null,
      status,
      startedAt: iso(-120_000),
      endedAt: status === "in_progress" ? null : (options.endedAt ?? iso(-60_000)),
      countedInLoop: false,
      snapshot: { templateId: null, name: "Séance libre", note: null, blocks: [] },
      performed: [],
      notes: null,
      restEndsAt: status === "in_progress" ? iso(60_000) : null,
      createdAt: iso(-120_000),
    },
    updatedAt
  );
}

function fullSessionOperation(id: string, updatedAt: string): SyncOperation {
  return operation(
    "session",
    id,
    {
      templateId: null,
      loopId: null,
      loopEntryId: null,
      status: "completed",
      startedAt: "2026-12-06T09:00:00.000Z",
      endedAt: "2026-12-06T10:00:00.000Z",
      countedInLoop: true,
      snapshot: {
        templateId: null,
        name: "Séance du matin",
        note: null,
        blocks: [
          {
            id: "block-1",
            kind: "single",
            rounds: 1,
            restAfterBlockSec: 0,
            items: [
              {
                id: "template-exercise-1",
                exerciseId: "0001",
                note: null,
                restSec: 90,
                fallbackVariantId: null,
                sets: [
                  {
                    id: "set-1",
                    kind: "work",
                    restSec: null,
                    target: { reps: 10, weightKg: 40, durationSec: null, distanceM: null },
                  },
                ],
              },
            ],
          },
        ],
      },
      performed: [
        {
          blockId: "block-1",
          blockIndex: 0,
          exerciseId: "0001",
          exerciseName: "Développé couché",
          position: 0,
          variantId: null,
          note: "Bonne sensation",
          sets: [
            {
              id: "performed-set-1",
              kind: "work",
              segments: [
                { variantId: null, reps: 10, weightKg: 40, durationSec: null, distanceM: null },
                { variantId: null, reps: 8, weightKg: 30, durationSec: null, distanceM: null },
              ],
              feeling: 4,
              rpe: 8,
              completedAt: "2026-12-06T09:10:00.000Z",
            },
          ],
        },
      ],
      notes: "Séance complète",
      restEndsAt: null,
      createdAt: "2026-12-06T09:00:00.000Z",
    },
    updatedAt
  );
}

function settingsOperation(
  id: string,
  updatedAt: string,
  overrides: { themeMode?: "system" | "light" | "dark"; mediaBudgetMb?: number } = {}
): SyncOperation {
  return operation(
    "settings",
    id,
    {
      themeMode: overrides.themeMode ?? "dark",
      mediaBudgetMb: overrides.mediaBudgetMb ?? 2048,
      createdAt: iso(-60_000),
    },
    updatedAt
  );
}

interface Change {
  id: string;
  data: Record<string, unknown>;
  deletedAt: string | null;
  serverUpdatedAt: string;
}

function flatten(changes: Record<string, Change[]>): Array<Change & { entity: string }> {
  return Object.entries(changes).flatMap(([entity, list]) =>
    list.map((change) => ({ ...change, entity }))
  );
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
      "user_settings",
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

  const push = (operations: SyncOperation[], token = accessToken, clientId = "test-device") =>
    app.inject({
      method: "POST",
      url: `${API_PREFIX}/sync/push`,
      headers: { Authorization: `Bearer ${token}` },
      payload: { clientId, operations },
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

  it("applies an operation then replays it from the same operationId without duplicating", async () => {
    const id = newId();
    const updatedAt = iso();
    const operationId = newId();
    const op = exerciseOperation(id, updatedAt);
    op.operationId = operationId;

    const first = await push([op]);
    expect(first.statusCode).toBe(200);
    expect(first.json().results[0]).toMatchObject({ status: "applied", operationId, entityId: id });
    expect(first.json().cursor).toBeString();

    const replay = await push([op]);
    expect(replay.statusCode).toBe(200);
    expect(replay.json().results[0].status).toBe("applied");
    expect(await app.db.collection<StoredExercise>("exercises").countDocuments({ _id: id })).toBe(
      1
    );
  });

  it("reports a new operation on the same entity as stale when its timestamp is not newer", async () => {
    const id = newId();
    const updatedAt = iso();

    await push([exerciseOperation(id, updatedAt)]);

    const replay = await push([exerciseOperation(id, updatedAt)]);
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

    const res = await push([
      exerciseOperation(id, iso(-10_000), { name: "Version ancienne", action: "update" }),
    ]);
    expect(res.json().results[0].status).toBe("stale");

    const stored = await app.db.collection<StoredExercise>("exercises").findOne({ _id: id });
    expect(stored?.name).toBe("Version serveur");
  });

  it("applies an update with a newer timestamp", async () => {
    const id = newId();

    await push([exerciseOperation(id, iso(-10_000), { name: "Avant" })]);
    const res = await push([exerciseOperation(id, iso(), { name: "Après", action: "update" })]);

    expect(res.json().results[0].status).toBe("applied");
    const stored = await app.db.collection<StoredExercise>("exercises").findOne({ _id: id });
    expect(stored?.name).toBe("Après");
  });

  it("rejects catalog ids and exercises owned by another user", async () => {
    const catalog = await push([exerciseOperation("0001", iso())]);
    expect(catalog.json().results[0].status).toBe("rejected");
    expect(catalog.json().results[0].reason).toContain("catalogue");

    const id = newId();
    await push([exerciseOperation(id, iso())]);

    const foreign = await push(
      [exerciseOperation(id, iso(10_000), { name: "Vol", action: "update" })],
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
    expect(second.json().results[0].reason).toContain("favori");
    expect(await app.db.collection("exercise_favorites").countDocuments()).toBe(1);
  });

  it("accepts a second favorite once the first is deleted", async () => {
    const firstId = newId();
    await push([favoriteOperation(firstId, iso(-10_000), "0001")]);
    await push([favoriteOperation(firstId, iso(-5_000), "0001", iso(-5_000), "delete")]);

    const second = await push([favoriteOperation(newId(), iso(), "0001")]);
    expect(second.json().results[0].status).toBe("applied");
  });

  it("tombstones a deleted custom exercise", async () => {
    const id = newId();
    await push([exerciseOperation(id, iso(-10_000))]);

    const deletion = await push([
      exerciseOperation(id, iso(), { action: "delete", deletedAt: iso() }),
    ]);
    expect(deletion.json().results[0].status).toBe("applied");

    const stored = await app.db.collection<StoredExercise>("exercises").findOne({ _id: id });
    expect(stored?.deletedAt).toBeInstanceOf(Date);

    const res = await pull(undefined, 100);
    const change = flatten(res.json().changes).find((item) => item.id === id);
    expect(change?.deletedAt).toBeString();
  });

  it("applies sessions and writes an audit log", async () => {
    const id = newId();
    const op = sessionOperation(id, iso());
    const res = await push([op]);

    expect(res.json().results[0].status).toBe("applied");
    expect(await app.db.collection<{ _id: string }>("sessions").countDocuments({ _id: id })).toBe(
      1
    );

    const log = await app.db
      .collection("sync_log")
      .findOne({ userId, entityId: id, status: "applied", operationId: op.operationId });
    expect(log).not.toBeNull();
  });

  it("keeps an in-progress session for resume and pulls it back", async () => {
    const id = newId();
    await push([sessionOperation(id, iso(), { status: "in_progress" })]);

    const res = await pull(undefined, 100);
    const change = flatten(res.json().changes).find((item) => item.id === id);
    expect(change?.entity).toBe("session");
    expect(change?.data.status).toBe("in_progress");
    expect(change?.data.endedAt).toBeNull();
    expect(change?.data.restEndsAt).toBeString();
  });

  it("syncs settings once per user", async () => {
    const firstId = newId();
    const applied = await push([settingsOperation(firstId, iso(-10_000))]);
    expect(applied.json().results[0].status).toBe("applied");

    const second = await push([settingsOperation(newId(), iso(), { themeMode: "light" })]);
    expect(second.json().results[0].status).toBe("rejected");
    expect(second.json().results[0].reason).toContain(firstId);

    const update = await push([
      settingsOperation(firstId, iso(), { themeMode: "light", mediaBudgetMb: 4096 }),
    ]);
    expect(update.json().results[0].status).toBe("applied");

    await app.db.collection<StoredExercise>("exercises").deleteMany({ ownerId: null });
    const res = await pull(undefined, 100);
    const settings = res.json().changes.settings;
    expect(settings).toHaveLength(1);
    expect(settings[0].data).toMatchObject({ themeMode: "light", mediaBudgetMb: 4096 });
  });

  it("pushes a complete performed session and pulls it unchanged from a second client", async () => {
    const sessionId = newId();
    const op = fullSessionOperation(sessionId, iso());

    const pushed = await push([op], accessToken, "client-a");
    expect(pushed.json().results[0].status).toBe("applied");

    // Second client: same user, fresh cursor.
    const pulled = await pull(undefined, 100, accessToken);
    const session = pulled.json().changes.session.find((change: Change) => change.id === sessionId);
    expect(session).toBeDefined();
    expect(session.data.status).toBe("completed");
    expect(session.data.countedInLoop).toBe(true);
    expect(session.data.snapshot.name).toBe("Séance du matin");
    expect(session.data.performed).toHaveLength(1);
    expect(session.data.performed[0].sets[0].segments).toHaveLength(2);
    expect(session.data.notes).toBe("Séance complète");

    // Replaying the same push duplicates nothing and does not create a new version.
    const before = await app.db
      .collection<{ _id: string; serverUpdatedAt: Date }>("sessions")
      .findOne({ _id: sessionId });
    const replay = await push([op], accessToken, "client-a");
    expect(replay.statusCode).toBe(200);
    expect(replay.json().results[0].status).toBe("applied");

    expect(await app.db.collection("sessions").countDocuments()).toBe(1);
    const after = await app.db
      .collection<{ _id: string; serverUpdatedAt: Date }>("sessions")
      .findOne({ _id: sessionId });
    expect(after?.serverUpdatedAt.toISOString()).toBe(before?.serverUpdatedAt.toISOString());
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

  it("pulls changes grouped by entity, page by page, including tombstones", async () => {
    const exerciseId = newId();
    const favoriteId = newId();
    const sessionId = newId();

    await push([
      exerciseOperation(exerciseId, iso(-3000)),
      favoriteOperation(favoriteId, iso(-2000), "0001"),
      sessionOperation(sessionId, iso(-1000)),
    ]);
    await push([favoriteOperation(favoriteId, iso(), "0001", iso(), "delete")]);

    // The catalog is shared by every user; drop it so the assertions only see
    // the freshly synced user entities.
    await app.db.collection<StoredExercise>("exercises").deleteMany({ ownerId: null });

    const first = await pull(undefined, 2);
    expect(first.statusCode).toBe(200);
    const firstBody = first.json();
    expect(Object.keys(firstBody.changes).sort()).toEqual(
      [
        "exercise",
        "exerciseFavorite",
        "exerciseVariant",
        "routine",
        "session",
        "settings",
        "workoutTemplate",
      ].sort()
    );
    expect(flatten(firstBody.changes)).toHaveLength(2);
    expect(firstBody.hasMore).toBe(true);
    expect(firstBody.limit).toBe(2);
    expect(firstBody.nextCursor).toBeString();

    const second = await pull(firstBody.nextCursor, 2);
    const secondBody = second.json();
    expect(flatten(secondBody.changes)).toHaveLength(1);
    expect(secondBody.hasMore).toBe(false);

    const third = await pull(secondBody.nextCursor, 2);
    expect(flatten(third.json().changes)).toHaveLength(0);

    const all = [...flatten(firstBody.changes), ...flatten(secondBody.changes)];
    expect(new Set(all.map((change) => change.entity))).toEqual(
      new Set(["exercise", "exerciseFavorite", "session"])
    );
  });

  it("does not leak another user's changes", async () => {
    await push([exerciseOperation(newId(), iso())]);
    await app.db.collection<StoredExercise>("exercises").deleteMany({ ownerId: null });

    const res = await pull(undefined, 100, otherAccessToken);
    expect(flatten(res.json().changes)).toHaveLength(0);
  });

  it("returns 400 for an invalid cursor", async () => {
    const res = await pull("not-a-cursor");
    expect(res.statusCode).toBe(400);
  });

  it("accepts the push cursor and resumes strictly after the pushed batch", async () => {
    const first = await push([exerciseOperation(newId(), iso())]);
    const cursor = first.json().cursor as string;

    const empty = await pull(cursor, 100);
    expect(empty.statusCode).toBe(200);
    expect(flatten(empty.json().changes)).toHaveLength(0);
    expect(empty.json().nextCursor).toBe(cursor);

    await Bun.sleep(5);
    const nextId = newId();
    await push([favoriteOperation(nextId, iso(), "0001")]);

    const resumed = await pull(cursor, 100);
    expect(resumed.statusCode).toBe(200);
    const changes = flatten(resumed.json().changes);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ entity: "exerciseFavorite", id: nextId });
  });
});
