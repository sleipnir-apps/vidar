import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { API_PREFIX } from "../config/api-prefix";
import { buildApp } from "../test/helpers/build-app";
import { seedUser } from "../test/helpers/seed";

describe("Media files", () => {
  let app: FastifyInstance;
  let accessToken: string;

  beforeAll(async () => {
    app = await buildApp();
  });

  beforeEach(async () => {
    await app.db.collection("users").deleteMany({});
    const user = await seedUser(app, { email: "media@example.com" });
    ({ accessToken } = app.signTokens({ id: user.id, email: user.email, role: user.role }));
  });

  afterAll(async () => {
    await app.close();
  });

  const authHeader = () => ({ Authorization: `Bearer ${accessToken}` });

  it("serves media to an authenticated client with immutable cache headers", async () => {
    const { env } = await import("../config/env");
    await mkdir(join(env.MEDIA_DIR, "images"), { recursive: true });
    await Bun.write(join(env.MEDIA_DIR, "images", "cache-test.jpg"), "image");

    const res = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/media/images/cache-test.jpg`,
      headers: authHeader(),
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toContain("immutable");
    expect(res.headers["cache-control"]).toContain("max-age=31536000");
    expect(res.headers.etag).toBeString();
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.body).toBe("image");
  });

  it("returns 304 when If-None-Match matches the ETag", async () => {
    const { env } = await import("../config/env");
    await mkdir(join(env.MEDIA_DIR, "images"), { recursive: true });
    await Bun.write(join(env.MEDIA_DIR, "images", "etag-test.jpg"), "etag-image");

    const first = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/media/images/etag-test.jpg`,
      headers: authHeader(),
    });
    expect(first.statusCode).toBe(200);

    const second = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/media/images/etag-test.jpg`,
      headers: { ...authHeader(), "If-None-Match": first.headers.etag as string },
    });
    expect(second.statusCode).toBe(304);
  });

  it("returns 401 without a token", async () => {
    const res = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/media/images/cache-test.jpg`,
    });
    expect(res.statusCode).toBe(401);
  });

  it("returns 404 for an unknown file", async () => {
    const res = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/media/images/unknown.jpg`,
      headers: authHeader(),
    });
    expect(res.statusCode).toBe(404);
  });

  it("downloads a gifUrl returned by GET /exercises", async () => {
    const { env } = await import("../config/env");
    await mkdir(join(env.MEDIA_DIR, "videos"), { recursive: true });
    await Bun.write(join(env.MEDIA_DIR, "videos", "media-test.gif"), "gif-data");

    const now = new Date();
    await app.db.collection<Record<string, unknown> & { _id: string }>("exercises").insertOne({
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
      gifPath: "videos/media-test.gif",
      attribution: null,
      trackingType: "weight_reps",
      duplicateOf: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      serverUpdatedAt: now,
      schemaVersion: 1,
    });

    const exerciseRes = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/exercises/0001`,
      headers: authHeader(),
    });
    expect(exerciseRes.statusCode).toBe(200);
    const gifUrl = exerciseRes.json().gifUrl as string;
    expect(gifUrl).toBe(`${API_PREFIX}/media/videos/media-test.gif`);

    const gif = await app.inject({
      method: "GET",
      url: gifUrl,
      headers: authHeader(),
    });
    expect(gif.statusCode).toBe(200);
    expect(gif.body).toBe("gif-data");
  });
});
