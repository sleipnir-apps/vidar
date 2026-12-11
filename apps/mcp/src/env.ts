import { z } from "zod";

/**
 * Configuration of the MCP server. `VIDAR_API_TOKEN` is a Vidar API token
 * (`vidar_...`) used for outbound calls; `MCP_AUTH_TOKEN` protects the HTTP
 * transport itself so a tunnel exposure is not open to everyone.
 */
export const McpEnvSchema = z.object({
  VIDAR_API_URL: z
    .string({ error: "VIDAR_API_URL doit être une chaîne." })
    .url({ error: "VIDAR_API_URL doit être une URL valide." })
    .default("http://localhost:3000/api/v1")
    .describe("Racine de l'API Vidar, préfixe /api/v1 compris."),
  VIDAR_API_TOKEN: z
    .string({ error: "VIDAR_API_TOKEN est obligatoire." })
    .startsWith("vidar_", { error: "VIDAR_API_TOKEN doit commencer par vidar_." })
    .describe("Jeton d'API Vidar utilisé pour appeler le backend."),
  MCP_AUTH_TOKEN: z
    .string({ error: "MCP_AUTH_TOKEN est obligatoire." })
    .min(16, { error: "MCP_AUTH_TOKEN doit contenir au moins 16 caractères." })
    .describe("Jeton attendu dans Authorization: Bearer pour le transport HTTP."),
  MCP_HTTP_HOST: z
    .string({ error: "MCP_HTTP_HOST doit être une chaîne." })
    .default("127.0.0.1")
    .describe("Interface d'écoute du transport HTTP."),
  MCP_HTTP_PORT: z.coerce
    .number({ error: "MCP_HTTP_PORT doit être un nombre." })
    .int({ error: "MCP_HTTP_PORT doit être un entier." })
    .positive({ error: "MCP_HTTP_PORT doit être positif." })
    .max(65535, { error: "MCP_HTTP_PORT doit être un port valide." })
    .default(3333)
    .describe("Port d'écoute du transport HTTP."),
});

export type McpEnv = z.infer<typeof McpEnvSchema>;

/** Parses `process.env` at startup and fails fast with a readable message. */
export function loadEnv(source: Record<string, string | undefined> = process.env): McpEnv {
  const parsed = McpEnvSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `- ${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Configuration MCP invalide :\n${details}`);
  }
  return parsed.data;
}
