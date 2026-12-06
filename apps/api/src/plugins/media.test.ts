import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { API_PREFIX } from "../config/api-prefix";
import { buildApp } from "../test/helpers/build-app";

describe("Media files", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    app = await buildApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it("serves media with immutable cache headers", async () => {
    const { env } = await import("../config/env");
    await mkdir(join(env.MEDIA_DIR, "images"), { recursive: true });
    await Bun.write(join(env.MEDIA_DIR, "images", "cache-test.jpg"), "image");

    const res = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/media/images/cache-test.jpg`,
    });

    expect(res.statusCode).toBe(200);
    expect(res.headers["cache-control"]).toContain("immutable");
    expect(res.headers["cache-control"]).toContain("max-age=31536000");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("returns 404 for an unknown file", async () => {
    const res = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/media/images/unknown.jpg`,
    });
    expect(res.statusCode).toBe(404);
  });
});
