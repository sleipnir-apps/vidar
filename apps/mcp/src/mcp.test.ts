import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { VidarClient } from "./client";
import { createServer, isAuthorized, startHttp } from "./server";
import {
  createWorkoutTemplate,
  getActiveLoop,
  getExercise,
  getWorkoutTemplate,
  listLoops,
  listWorkoutTemplates,
  searchExercises,
} from "./tools";

interface BackendRequest {
  method: string;
  pathname: string;
  search: URLSearchParams;
  body: unknown;
}

const template = {
  id: "template-1",
  name: "Push du lundi",
  note: null,
  blocks: [
    {
      id: "block-1",
      kind: "single",
      rounds: 1,
      restAfterBlockSec: 0,
      items: [
        {
          id: "item-1",
          exerciseId: "0001",
          note: null,
          restSec: null,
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
  createdAt: "2026-12-11T10:00:00.000Z",
  updatedAt: "2026-12-11T10:00:00.000Z",
  deletedAt: null,
};

const exercise = {
  id: "0001",
  name: "Développé couché",
  type: "force",
  bodyPart: "poitrine",
  equipment: "barre",
  target: "Pectoraux",
  muscleGroup: "Pectoraux",
  secondaryMuscles: ["Triceps"],
  trackingType: "weight_reps",
  instructions: "Descendre la barre.",
  instructionSteps: ["Positionner", "Pousser"],
};

const loop = {
  id: "loop-1",
  name: "Push Pull",
  status: "active",
  isCyclic: true,
  entries: [{ id: "entry-1", workoutTemplateId: "template-1" }],
  cursorIndex: 0,
  cycleCount: 3,
};

describe("MCP Vidar tools", () => {
  let backend: ReturnType<typeof Bun.serve>;
  let client: VidarClient;
  const requests: BackendRequest[] = [];

  beforeAll(() => {
    backend = Bun.serve({
      port: 0,
      fetch: async (request) => {
        const url = new URL(request.url);
        const body = request.method === "POST" ? await request.json() : null;
        requests.push({
          method: request.method,
          pathname: url.pathname,
          search: url.searchParams,
          body,
        });

        const json = (value: unknown, status = 200) =>
          new Response(JSON.stringify(value), {
            status,
            headers: { "content-type": "application/json" },
          });

        if (url.pathname === "/exercises") {
          return json({
            data: [
              {
                id: "0001",
                name: "Développé couché",
                trackingType: "weight_reps",
                equipment: "barre",
                muscleGroup: "Pectoraux",
              },
            ],
            meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
          });
        }
        if (url.pathname === "/exercises/0001") return json(exercise);
        if (url.pathname === "/exercises/404") {
          return json({ error: { code: "NOT_FOUND", message: "Exercice introuvable." } }, 404);
        }
        if (url.pathname === "/workout-templates" && request.method === "GET") {
          return json({
            data: [template],
            meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
          });
        }
        if (url.pathname === "/workout-templates" && request.method === "POST") {
          const payload = body as { name?: string };
          if (payload.name === "invalide") {
            return json(
              {
                error: {
                  code: "VALIDATION_ERROR",
                  message: "La séance modèle est invalide.",
                  details: [
                    {
                      path: "blocks[0].items[0].sets[0]",
                      message: "Une série de travail doit avoir au moins une cible positive.",
                    },
                  ],
                },
              },
              422
            );
          }
          return json({ ...template, id: "created-template" }, 201);
        }
        if (url.pathname === "/workout-templates/template-1") return json(template);
        if (url.pathname === "/loops") {
          return json({
            data: [loop],
            meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
          });
        }
        return json({ error: { code: "NOT_FOUND", message: "Introuvable." } }, 404);
      },
    });
    client = new VidarClient(`http://127.0.0.1:${backend.port}`, "vidar_test_secret");
  });

  afterAll(() => {
    backend.stop(true);
  });

  beforeEach(() => {
    requests.length = 0;
  });

  function text(result: CallToolResult): string {
    const first = result.content[0];
    expect(first?.type).toBe("text");
    return first && first.type === "text" ? first.text : "";
  }

  it("search_exercises forwards filters and returns a compact list", async () => {
    const result = await searchExercises(client, {
      query: "developpe",
      trackingType: "weight_reps",
      page: 1,
      limit: 10,
    });
    expect(result.isError).toBeUndefined();
    expect(JSON.parse(text(result))).toEqual({
      total: 1,
      page: 1,
      limit: 20,
      exercises: [
        {
          id: "0001",
          name: "Développé couché",
          trackingType: "weight_reps",
          equipment: "barre",
          muscleGroup: "Pectoraux",
        },
      ],
    });
    const request = requests[0]!;
    expect(request.pathname).toBe("/exercises");
    expect(request.search.get("search")).toBe("developpe");
    expect(request.search.get("trackingType")).toBe("weight_reps");
    expect(request.search.get("limit")).toBe("10");
  });

  it("get_exercise returns the full sheet and relays 404", async () => {
    const found = await getExercise(client, { exerciseId: "0001" });
    expect(JSON.parse(text(found)).instructionSteps).toEqual(["Positionner", "Pousser"]);

    const missing = await getExercise(client, { exerciseId: "404" });
    expect(missing.isError).toBe(true);
    expect(JSON.parse(text(missing)).error.code).toBe("NOT_FOUND");
  });

  it("list_workout_templates returns compact summaries", async () => {
    const result = await listWorkoutTemplates(client, { page: 1, limit: 20 });
    expect(JSON.parse(text(result)).templates).toEqual([
      {
        id: "template-1",
        name: "Push du lundi",
        note: null,
        blockCount: 1,
        exerciseCount: 1,
        updatedAt: "2026-12-11T10:00:00.000Z",
      },
    ]);
  });

  it("get_workout_template returns the full aggregate", async () => {
    const result = await getWorkoutTemplate(client, { templateId: "template-1" });
    expect(JSON.parse(text(result)).blocks[0].items[0].exerciseId).toBe("0001");
  });

  it("create_workout_template posts a valid payload", async () => {
    const result = await createWorkoutTemplate(client, {
      clientRequestId: "mcp-1",
      name: "Push",
      blocks: [
        {
          kind: "single",
          items: [{ exerciseId: "0001", sets: [{ kind: "work", targetReps: 10 }] }],
        },
      ],
    });
    expect(result.isError).toBeUndefined();
    expect(JSON.parse(text(result)).created).toBe(true);
    const post = requests[0]!;
    expect(post.method).toBe("POST");
    expect((post.body as { name: string }).name).toBe("Push");
  });

  it("create_workout_template rejects invalid input before calling the API", async () => {
    const result = await createWorkoutTemplate(client, {
      name: "",
      blocks: [],
    });
    expect(result.isError).toBeUndefined();
    const body = JSON.parse(text(result));
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: "name" })])
    );
    expect(requests).toHaveLength(0);
  });

  it("create_workout_template relays backend 422 errors as-is", async () => {
    const result = await createWorkoutTemplate(client, {
      name: "invalide",
      blocks: [
        {
          kind: "single",
          items: [{ exerciseId: "0001", sets: [{ kind: "work", targetReps: 10 }] }],
        },
      ],
    });
    expect(result.isError).toBe(true);
    const body = JSON.parse(text(result));
    expect(body.error.details[0].path).toBe("blocks[0].items[0].sets[0]");
  });

  it("list_loops returns loops with their status", async () => {
    const result = await listLoops(client, { page: 1, limit: 20 });
    expect(JSON.parse(text(result)).loops[0]).toMatchObject({ id: "loop-1", status: "active" });
  });

  it("get_active_loop picks the active loop", async () => {
    const result = await getActiveLoop(client);
    expect(JSON.parse(text(result)).activeLoop).toMatchObject({
      id: "loop-1",
      currentEntryIndex: 0,
      cycleCount: 3,
    });
  });

  it("registers every tool on the MCP server", async () => {
    const server = createServer(client);
    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
    const mcpClient = new Client({ name: "test", version: "1.0.0" });
    await Promise.all([server.connect(serverTransport), mcpClient.connect(clientTransport)]);

    const { tools } = await mcpClient.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "create_workout_template",
      "get_active_loop",
      "get_exercise",
      "get_workout_template",
      "list_loops",
      "list_workout_templates",
      "search_exercises",
    ]);
    const create = tools.find((tool) => tool.name === "create_workout_template");
    expect(create?.inputSchema.required).toContain("blocks");

    const called = (await mcpClient.callTool({
      name: "search_exercises",
      arguments: { query: "couche" },
    })) as CallToolResult;
    expect(JSON.parse(text(called)).exercises[0].id).toBe("0001");

    await mcpClient.close();
    await server.close();
  });
});

describe("MCP HTTP transport", () => {
  let backend: ReturnType<typeof Bun.serve>;
  let mcp: ReturnType<typeof startHttp>;
  let client: VidarClient;

  beforeAll(() => {
    backend = Bun.serve({ port: 0, fetch: () => new Response("{}") });
    client = new VidarClient(`http://127.0.0.1:${backend.port}`, "vidar_test_secret");
    mcp = startHttp(client, {
      host: "127.0.0.1",
      port: 0,
      authToken: "mcp-test-token",
    });
  });

  afterAll(() => {
    mcp.stop(true);
    backend.stop(true);
  });

  it("rejects requests without a valid bearer", async () => {
    const missing = await fetch(`${mcp.url}mcp`, { method: "POST" });
    expect(missing.status).toBe(401);

    const wrong = await fetch(`${mcp.url}mcp`, {
      method: "POST",
      headers: { authorization: "Bearer nope" },
    });
    expect(wrong.status).toBe(401);
  });

  it("accepts an authorized initialize request", async () => {
    const response = await fetch(`${mcp.url}mcp`, {
      method: "POST",
      headers: {
        authorization: "Bearer mcp-test-token",
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "test", version: "1.0.0" },
        },
      }),
    });
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      result: { serverInfo: { name: string } };
    };
    expect(body.result.serverInfo.name).toBe("vidar");
  });

  it("compares bearer tokens safely", () => {
    const request = new Request("http://localhost/mcp", {
      headers: { authorization: "Bearer secret-token" },
    });
    expect(isAuthorized(request, "secret-token")).toBe(true);
    expect(isAuthorized(request, "other-token")).toBe(false);
    expect(isAuthorized(new Request("http://localhost/mcp"), "secret-token")).toBe(false);
  });
});
