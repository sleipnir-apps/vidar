import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import type { FastifyInstance } from "fastify";
import { API_PREFIX } from "../../config/api-prefix";
import { buildApp } from "../../test/helpers/build-app";
import { seedUser } from "../../test/helpers/seed";

/**
 * Integration test against the real shipped dataset (no media copy).
 * Guards the "empty catalog" regression: after import the API must serve
 * all 1324 exercises.
 */
describe("Exercise catalog integration", () => {
  let app: FastifyInstance;
  let accessToken: string;

  beforeAll(async () => {
    app = await buildApp();
  });

  beforeEach(async () => {
    await app.db.collection("exercises").deleteMany({});
    await app.db.collection("catalog_meta").deleteMany({});
    await app.db.collection("users").deleteMany({});

    const user = await seedUser(app, { email: "catalog-integration@example.com" });
    ({ accessToken } = app.signTokens({ id: user.id, email: user.email, role: user.role }));
  });

  afterAll(async () => {
    await app.close();
  });

  const authHeader = () => ({ Authorization: `Bearer ${accessToken}` });

  async function importRealCatalog() {
    const { importCatalog } = await import("../catalog/catalog.importer");
    const { env } = await import("../../config/env");
    return importCatalog(app.db, {
      datasetDir: env.DATASET_DIR,
      mediaDir: env.MEDIA_DIR,
      skipMedia: true,
    });
  }

  it("serves 20 items and meta.total = 1324 after the real import", async () => {
    const imported = await importRealCatalog();
    expect(imported.read).toBe(1324);
    expect(imported.inserted).toBe(1324);

    const res = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/exercises?limit=20`,
      headers: authHeader(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data).toHaveLength(20);
    expect(body.meta.total).toBe(1324);
    expect(body.meta.totalPages).toBe(67);
  });

  it("is idempotent: a second import inserts nothing", async () => {
    await importRealCatalog();
    const second = await importRealCatalog();

    expect(second.inserted).toBe(0);
    expect(second.updated).toBe(0);
    expect(second.unchanged).toBe(1324);
    expect(await app.db.collection("exercises").countDocuments({ ownerId: null })).toBe(1324);
  });

  it("finds accented names from an unaccented search", async () => {
    await importRealCatalog();

    const res = await app.inject({
      method: "GET",
      url: `${API_PREFIX}/exercises?search=developpe&limit=5`,
      headers: authHeader(),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.meta.total).toBeGreaterThan(0);
    for (const exercise of body.data) {
      expect(exercise.name.toLowerCase()).toContain("développé");
    }
  });
});
