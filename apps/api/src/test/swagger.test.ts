import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import type { FastifyInstance } from "fastify";
import { buildApp } from "./helpers/build-app";

type Operation = {
  summary?: string;
  description?: string;
  tags?: string[];
  security?: unknown[];
  parameters?: Array<{ name?: string; in: string; description?: string }>;
  requestBody?: { description?: string };
  responses?: Record<string, { description?: string }>;
};

/**
 * Guards the contract promised by the project rules: Swagger must describe
 * every endpoint (summary + description + tag), every parameter, every
 * request body and every response, and protected routes must document 401.
 */
describe("OpenAPI documentation", () => {
  let app: FastifyInstance;
  let paths: Record<string, Record<string, Operation>>;

  beforeAll(async () => {
    app = await buildApp();
    paths = (app.swagger() as { paths: Record<string, Record<string, Operation>> }).paths;
  });

  afterAll(async () => {
    await app.close();
  });

  it("documents at least every public module", () => {
    const routes = Object.keys(paths);
    expect(routes).toContain("/api/v1/health");
    expect(routes).toContain("/api/v1/auth/register");
    expect(routes).toContain("/api/v1/admin/users");
    expect(routes).toContain("/api/v1/exercises");
    expect(routes).toContain("/api/v1/exercises/filters");
    expect(routes).toContain("/api/v1/exercises/{id}");
    expect(routes).toContain("/api/v1/exercises/{id}/similar");
    expect(routes).toContain("/api/v1/exercises/{id}/variants");
    expect(routes).toContain("/api/v1/variants/{id}");
    expect(routes).toContain("/api/v1/sync/push");
    expect(routes).toContain("/api/v1/sync/pull");
    expect(routes).toContain("/api/v1/export");
    expect(routes).toContain("/api/v1/media/{*}");
    expect(routes).toContain("/api/v1/auth/api-tokens");
    expect(routes).toContain("/api/v1/auth/api-tokens/{id}");
    expect(routes).toContain("/api/v1/workout-templates");
    expect(routes).toContain("/api/v1/workout-templates/{id}");
    expect(routes).toContain("/api/v1/loops");
  });

  it("gives every operation a tag, a summary and a description", () => {
    for (const [path, methods] of Object.entries(paths)) {
      for (const [method, operation] of Object.entries(methods)) {
        expect({ route: `${method} ${path}`, tags: operation.tags?.length ?? 0 }).toEqual({
          route: `${method} ${path}`,
          tags: expect.any(Number),
        });
        expect(operation.tags?.length ?? 0).toBeGreaterThan(0);
        expect(operation.summary?.length ?? 0).toBeGreaterThan(0);
        expect(operation.description?.length ?? 0).toBeGreaterThan(0);
      }
    }
  });

  it("describes every parameter", () => {
    for (const [path, methods] of Object.entries(paths)) {
      for (const [method, operation] of Object.entries(methods)) {
        for (const parameter of operation.parameters ?? []) {
          expect({
            route: `${method} ${path}`,
            parameter: parameter.name,
            described: (parameter.description?.length ?? 0) > 0,
          }).toEqual({
            route: `${method} ${path}`,
            parameter: parameter.name,
            described: true,
          });
        }
      }
    }
  });

  it("describes every request body", () => {
    for (const [path, methods] of Object.entries(paths)) {
      for (const [method, operation] of Object.entries(methods)) {
        if (!operation.requestBody) continue;
        expect({
          route: `${method} ${path}`,
          described: (operation.requestBody.description?.length ?? 0) > 0,
        }).toEqual({ route: `${method} ${path}`, described: true });
      }
    }
  });

  it("describes every response", () => {
    for (const [path, methods] of Object.entries(paths)) {
      for (const [method, operation] of Object.entries(methods)) {
        const responses = Object.entries(operation.responses ?? {});
        expect({ route: `${method} ${path}`, responses: responses.length }).toEqual({
          route: `${method} ${path}`,
          responses: expect.any(Number),
        });
        expect(responses.length).toBeGreaterThan(0);
        for (const [status, response] of responses) {
          expect({
            route: `${method} ${path}`,
            status,
            described: (response.description?.length ?? 0) > 0,
          }).toEqual({ route: `${method} ${path}`, status, described: true });
        }
      }
    }
  });

  it("documents 401 on every protected operation", () => {
    for (const [path, methods] of Object.entries(paths)) {
      for (const [method, operation] of Object.entries(methods)) {
        if (!operation.security) continue;
        expect({
          route: `${method} ${path}`,
          has401: Boolean(operation.responses?.["401"]),
        }).toEqual({ route: `${method} ${path}`, has401: true });
      }
    }
  });
});
