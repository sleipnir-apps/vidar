import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import type { FastifyInstance } from "fastify";
import { API_PREFIX } from "../../config/api-prefix";
import { buildApp } from "../../test/helpers/build-app";

const catalogDocument = (id: string, overrides: Record<string, unknown> = {}) => ({
  _id: id,
  ownerId: null,
  deletedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

describe("Health route", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    app = await buildApp();
    await app.db.collection<Record<string, unknown> & { _id: string }>("exercises").deleteMany({});
  });

  afterEach(async () => {
    await app.close();
  });

  it("returns 200 with database connected", async () => {
    await app.db
      .collection<Record<string, unknown> & { _id: string }>("exercises")
      .insertOne(catalogDocument("catalog-1"));

    const res = await app.inject({ method: "GET", url: "/health" });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.status).toBe("ok");
    expect(body.database).toBe("connected");
    expect(body.catalogExercises).toBe(1);
    expect(body.timestamp).toBeString();
  });

  it("counts catalog exercises and ignores custom or deleted ones", async () => {
    await app.db
      .collection<Record<string, unknown> & { _id: string }>("exercises")
      .insertMany([
        catalogDocument("catalog-1"),
        catalogDocument("catalog-2"),
        catalogDocument("catalog-3", { deletedAt: new Date() }),
        catalogDocument("custom-1", { ownerId: "user-1" }),
      ]);

    const res = await app.inject({ method: "GET", url: "/health" });

    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe("ok");
    expect(res.json().catalogExercises).toBe(2);
  });

  it("reports an empty catalog as degraded", async () => {
    const res = await app.inject({ method: "GET", url: "/health" });

    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe("degraded");
    expect(res.json().catalogExercises).toBe(0);
  });

  it("serves the same status at the origin root (monitoring probes)", async () => {
    await app.db
      .collection<Record<string, unknown> & { _id: string }>("exercises")
      .insertOne(catalogDocument("catalog-1"));

    const root = await app.inject({ method: "GET", url: "/health" });
    const prefixed = await app.inject({ method: "GET", url: `${API_PREFIX}/health` });

    expect(root.statusCode).toBe(200);
    expect(root.json()).toMatchObject({ status: "ok", database: "connected" });
    expect({ status: prefixed.json().status, database: prefixed.json().database }).toEqual({
      status: root.json().status,
      database: root.json().database,
    });
  });
});
