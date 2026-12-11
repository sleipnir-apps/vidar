import { createHash, timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { VidarClient } from "./client";
import { registerTools } from "./tools";

export const MCP_SERVER_NAME = "vidar";
export const MCP_SERVER_VERSION = "0.1.0";
/** HTTP endpoint served by the streamable transport. */
export const MCP_HTTP_PATH = "/mcp";

/** Builds an MCP server exposing the Vidar tools, bound to one API client. */
export function createServer(client: VidarClient): McpServer {
  const server = new McpServer({ name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION });
  registerTools(server, client);
  return server;
}

/** Secondary transport: one process bridged over stdin/stdout. */
export async function startStdio(client: VidarClient): Promise<McpServer> {
  const server = createServer(client);
  await server.connect(new StdioServerTransport());
  return server;
}

export interface HttpOptions {
  host: string;
  port: number;
  authToken: string;
}

/**
 * Compares the presented bearer with the expected token in constant time so
 * the HTTP transport can safely be exposed through a tunnel.
 */
export function isAuthorized(request: Request, expectedToken: string): boolean {
  const header = request.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return false;
  const provided = header.slice("Bearer ".length);
  const providedHash = createHash("sha256").update(provided).digest();
  const expectedHash = createHash("sha256").update(expectedToken).digest();
  return timingSafeEqual(providedHash, expectedHash);
}

/**
 * Primary transport: streamable HTTP in stateless mode. Every request gets its
 * own server and transport, which keeps concurrent clients isolated without a
 * session store. The `/mcp` endpoint requires `Authorization: Bearer`.
 */
export function startHttp(client: VidarClient, options: HttpOptions) {
  return Bun.serve({
    hostname: options.host,
    port: options.port,
    fetch: async (request) => {
      const url = new URL(request.url);
      if (url.pathname !== MCP_HTTP_PATH) {
        return jsonResponse({ error: "Introuvable." }, 404);
      }
      if (!isAuthorized(request, options.authToken)) {
        return jsonResponse({ error: "Non autorisé." }, 401);
      }

      const server = createServer(client);
      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
        enableJsonResponse: true,
      });
      await server.connect(transport);
      try {
        return await transport.handleRequest(request);
      } finally {
        await server.close();
      }
    },
  });
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}
