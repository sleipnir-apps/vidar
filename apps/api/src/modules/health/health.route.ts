import type { FastifyInstance, FastifySchema } from "fastify";
import { healthController } from "./health.controller";

const healthResponseSchema = {
  type: "object",
  required: ["status", "database", "catalogExercises", "timestamp"],
  properties: {
    status: {
      type: "string",
      enum: ["ok", "degraded", "error"],
      description:
        "`ok` when Mongo answers and the catalog is not empty; `degraded` when Mongo answers " +
        "but the catalog contains zero exercises (import missing); `error` when Mongo is unreachable.",
      example: "ok",
    },
    database: {
      type: "string",
      enum: ["connected", "unreachable"],
      description: "MongoDB reachability.",
      example: "connected",
    },
    catalogExercises: {
      type: "integer",
      minimum: 0,
      description:
        "Number of catalog exercises (`ownerId: null`, not deleted). Alert when 0; expected 1324.",
      example: 1324,
    },
    timestamp: {
      type: "string",
      format: "date-time",
      description: "When this check ran.",
      example: "2026-12-06T10:00:00.000Z",
    },
  },
} as const;

const healthRouteSchema: FastifySchema = {
  tags: ["Santé"],
  summary: "État de l'API, de MongoDB et du catalogue",
  description:
    "Sonde de santé publique (aucune authentification). Vérifie que MongoDB répond et renvoie le " +
    "nombre d'exercices du catalogue ; `status: degraded` signale un catalogue vide.",
  response: {
    200: {
      description: "API et MongoDB joignables (le catalogue peut être en alerte).",
      ...healthResponseSchema,
    },
    503: {
      description: "MongoDB injoignable.",
      type: "object",
      required: ["status", "database", "catalogExercises", "timestamp"],
      properties: healthResponseSchema.properties,
    },
  },
};

/** Health under the API prefix (what the client's EXPO_PUBLIC_API_URL points at). */
export async function healthRoutes(app: FastifyInstance) {
  app.get("/health", { schema: healthRouteSchema }, healthController);
}

/**
 * Health at the origin root. The deployed API is served at the root of its
 * host (uptime probes hit GET /health), while the modules live under /api/v1.
 * Hidden from Swagger: docs describe the /api/v1 contract, not the probes.
 */
export async function rootHealthRoutes(app: FastifyInstance) {
  app.get("/health", { schema: { ...healthRouteSchema, hide: true } }, healthController);
}
