import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import type { FastifyInstance } from "fastify";
import type { ExerciseDocument } from "../exercises/exercise.repository";
import type { WorkoutTemplateDocument } from "../workout-templates/workout-template.repository";
import { API_PREFIX } from "../../config/api-prefix";
import { buildApp } from "../../test/helpers/build-app";
import { seedUser } from "../../test/helpers/seed";
import type { ApiTokenDocument } from "./api-token.repository";
import { hashSecret } from "./api-token.service";

describe("API tokens", () => {
  let app: FastifyInstance;
  let accessToken: string;
  let otherAccessToken: string;
  let userId: string;

  beforeAll(async () => {
    app = await buildApp();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await app.db.collection("users").deleteMany({});
    await app.db.collection("sessions").deleteMany({});
    await app.db.collection<ApiTokenDocument>("api_tokens").deleteMany({});
    await app.db.collection("workout_templates").deleteMany({});
    await app.db.collection<ExerciseDocument>("exercises").deleteMany({});

    const user = await seedUser(app, { email: "tokens@example.com" });
    const other = await seedUser(app, { email: "other-tokens@example.com" });
    userId = user.id;
    ({ accessToken } = app.signTokens({ id: user.id, email: user.email, role: user.role }));
    ({ accessToken: otherAccessToken } = app.signTokens({
      id: other.id,
      email: other.email,
      role: other.role,
    }));
  });

  async function createToken(
    payload: Record<string, unknown> = { name: "MCP", scopes: ["workouts:read"] }
  ) {
    return app.inject({
      method: "POST",
      url: `${API_PREFIX}/auth/api-tokens`,
      headers: { authorization: `Bearer ${accessToken}` },
      payload,
    });
  }

  function bearer(secret: string) {
    return { authorization: `Bearer ${secret}` };
  }

  it("creates a token, returns the secret once and stores only its hash", async () => {
    const response = await createToken({
      name: "Claude Desktop",
      scopes: ["workouts:read", "workouts:create", "exercises:read"],
    });
    expect(response.statusCode).toBe(201);
    const body = response.json();

    expect(body.secret.startsWith("vidar_")).toBe(true);
    expect(body.token.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.token.name).toBe("Claude Desktop");
    expect(body.token.scopes).toEqual(["workouts:read", "workouts:create", "exercises:read"]);
    expect(body.token.expiresAt).toBeNull();
    expect(body.token.revokedAt).toBeNull();
    expect(body.token).not.toHaveProperty("hash");
    expect(body.token).not.toHaveProperty("secret");

    const stored = await app.db
      .collection<ApiTokenDocument>("api_tokens")
      .findOne({ _id: body.token.id });
    expect(stored?.hash).toBe(hashSecret(body.secret));
    expect(stored?.hash).not.toContain(body.secret);
    expect(JSON.stringify(stored)).not.toContain(body.secret);
  });

  it("lists only the caller's tokens, without secrets", async () => {
    const created = await createToken();
    await app.inject({
      method: "POST",
      url: `${API_PREFIX}/auth/api-tokens`,
      headers: bearer(otherAccessToken),
      payload: { name: "Autre", scopes: ["workouts:read"] },
    });

    const list = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/auth/api-tokens`,
      headers: bearer(accessToken),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().data).toHaveLength(1);
    expect(list.json().data[0].id).toBe(created.json().token.id);
    expect(list.json().data[0]).not.toHaveProperty("secret");
    expect(list.json().data[0]).not.toHaveProperty("hash");
  });

  it("rejects invalid creation payloads", async () => {
    const noScopes = await createToken({ name: "MCP", scopes: [] });
    expect(noScopes.statusCode).toBe(400);

    const pastExpiry = await createToken({
      name: "MCP",
      scopes: ["workouts:read"],
      expiresAt: "2020-01-01T00:00:00.000Z",
    });
    expect(pastExpiry.statusCode).toBe(400);
    expect(pastExpiry.json().error.message).toContain("futur");
  });

  it("accepts a valid token on read and create routes within its scopes", async () => {
    await app.db.collection<WorkoutTemplateDocument>("workout_templates").insertOne({
      _id: "template-from-rest",
      userId,
      name: "Push",
      nameNormalized: "push",
      note: null,
      blocks: [],
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      serverUpdatedAt: new Date(),
      schemaVersion: 1,
    });

    const created = await createToken({
      name: "MCP",
      scopes: ["workouts:read", "workouts:create", "exercises:read"],
    });
    const secret = created.json().secret;

    const list = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/workout-templates`,
      headers: bearer(secret),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json().data.map((template: { id: string }) => template.id)).toContain(
      "template-from-rest"
    );

    const detail = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/workout-templates/template-from-rest`,
      headers: bearer(secret),
    });
    expect(detail.statusCode).toBe(200);

    const exercises = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/exercises`,
      headers: bearer(secret),
    });
    expect(exercises.statusCode).toBe(200);

    await app.db.collection<ExerciseDocument>("exercises").insertOne({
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

    const create = await app.inject({
      method: "POST",
      url: `${API_PREFIX}/workout-templates`,
      headers: bearer(secret),
      payload: {
        name: "Séance via jeton",
        blocks: [
          {
            kind: "single",
            items: [{ exerciseId: "0001", sets: [{ kind: "work", targetReps: 10 }] }],
          },
        ],
      },
    });
    expect(create.statusCode).toBe(201);
  });

  it("updates lastUsedAt on each authenticated call", async () => {
    const created = await createToken({ name: "MCP", scopes: ["workouts:read"] });
    const secret = created.json().secret;

    const before = await app.db
      .collection<ApiTokenDocument>("api_tokens")
      .findOne({ _id: created.json().token.id });
    expect(before?.lastUsedAt).toBeNull();

    await app.inject({
      method: "GET",
      url: `${API_PREFIX}/workout-templates`,
      headers: bearer(secret),
    });

    const after = await app.db
      .collection<ApiTokenDocument>("api_tokens")
      .findOne({ _id: created.json().token.id });
    expect(after?.lastUsedAt).toBeInstanceOf(Date);
  });

  it("rejects a wrong scope with 403", async () => {
    const created = await createToken({ name: "Lecture", scopes: ["workouts:read"] });
    const secret = created.json().secret;

    const response = await app.inject({
      method: "POST",
      url: `${API_PREFIX}/workout-templates`,
      headers: bearer(secret),
      payload: {
        name: "Séance",
        blocks: [
          {
            kind: "single",
            items: [{ exerciseId: "0001", sets: [{ kind: "work", targetReps: 10 }] }],
          },
        ],
      },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().error.message).toContain("workouts:create");
  });

  it("rejects a revoked token", async () => {
    const created = await createToken({ name: "MCP", scopes: ["workouts:read"] });
    const { token, secret } = created.json();

    const revoke = await app.inject({
      method: "DELETE",
      url: `${API_PREFIX}/auth/api-tokens/${token.id}`,
      headers: bearer(accessToken),
    });
    expect(revoke.statusCode).toBe(204);

    const response = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/workout-templates`,
      headers: bearer(secret),
    });
    expect(response.statusCode).toBe(401);

    const list = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/auth/api-tokens`,
      headers: bearer(accessToken),
    });
    expect(list.json().data[0].revokedAt).not.toBeNull();
  });

  it("rejects an expired token", async () => {
    const created = await createToken({ name: "MCP", scopes: ["workouts:read"] });
    const { token, secret } = created.json();
    await app.db
      .collection<ApiTokenDocument>("api_tokens")
      .updateOne({ _id: token.id }, { $set: { expiresAt: new Date("2020-01-01T00:00:00.000Z") } });

    const response = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/workout-templates`,
      headers: bearer(secret),
    });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.message).toContain("expiré");
  });

  it("cannot mint another token nor call admin or sync routes", async () => {
    const created = await createToken({
      name: "MCP",
      scopes: ["workouts:read", "workouts:create", "exercises:read"],
    });
    const secret = created.json().secret;

    const mint = await app.inject({
      method: "POST",
      url: `${API_PREFIX}/auth/api-tokens`,
      headers: bearer(secret),
      payload: { name: "Autre", scopes: ["workouts:read"] },
    });
    expect(mint.statusCode).toBe(401);

    const admin = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/admin/users`,
      headers: bearer(secret),
    });
    expect(admin.statusCode).toBe(401);

    const push = await app.inject({
      method: "POST",
      url: `${API_PREFIX}/sync/push`,
      headers: bearer(secret),
      payload: { clientId: "mcp", operations: [] },
    });
    expect(push.statusCode).toBe(401);
  });

  it("does not let a user revoke someone else's token", async () => {
    const created = await createToken();
    const { token } = created.json();

    const response = await app.inject({
      method: "DELETE",
      url: `${API_PREFIX}/auth/api-tokens/${token.id}`,
      headers: bearer(otherAccessToken),
    });
    expect(response.statusCode).toBe(404);
  });
});
