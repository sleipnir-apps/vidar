import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { RoutineDto } from "@template/contracts";
import { AppError } from "../../lib/errors/AppError";
import type { PaginatedResponse } from "../../lib/pagination";
import { errorResponse } from "../../lib/swagger/components";
import { SyncRepository } from "../sync/sync.repository";
import { toRoutineDto } from "../sync/sync.mappers";

const ListQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

const routineDtoSchema = {
  type: "object",
  required: [
    "id",
    "name",
    "status",
    "isCyclic",
    "entries",
    "cursorIndex",
    "cycleCount",
    "createdAt",
    "updatedAt",
    "deletedAt",
  ],
  properties: {
    id: { type: "string", example: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d" },
    name: { type: "string", example: "Boucle force" },
    status: { type: "string", enum: ["active", "archived", "completed"], example: "active" },
    isCyclic: { type: "boolean", example: true },
    entries: {
      type: "array",
      items: {
        type: "object",
        required: ["id", "workoutTemplateId"],
        properties: {
          id: { type: "string", example: "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e" },
          workoutTemplateId: {
            type: "string",
            example: "6f2a1c3e-4b5d-4e6f-8a9b-0c1d2e3f4a5b",
          },
        },
      },
      description: "Entrées ordonnées ; l'ordre du tableau est l'ordre de la boucle.",
    },
    cursorIndex: {
      type: "integer",
      minimum: 0,
      description: "Index de l'entrée que jouera « prochaine séance ».",
      example: 0,
    },
    cycleCount: { type: "integer", minimum: 0, example: 3 },
    createdAt: { type: "string", format: "date-time", example: "2026-12-01T10:00:00.000Z" },
    updatedAt: { type: "string", format: "date-time", example: "2026-12-11T10:00:00.000Z" },
    deletedAt: { type: ["string", "null"], format: "date-time", example: null },
  },
} as const;

const listLoopsRouteSchema = {
  tags: ["Boucles"],
  summary: "Lister les boucles",
  description:
    "Renvoie les boucles de l'utilisateur avec leur curseur, sans les modifier. " +
    "Lecture seule : cette route ne crée, ne modifie et ne supprime rien. " +
    "Elle est utilisée par le serveur MCP (`list_loops`, `get_active_loop`).",
  security: [{ bearerAuth: [] }],
  querystring: {
    type: "object",
    properties: {
      page: { type: "integer", minimum: 1, default: 1, description: "Numéro de page (1-based)." },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 100,
        default: 20,
        description: "Nombre d'éléments par page.",
      },
    },
  },
  response: {
    200: {
      description: "Page de boucles.",
      type: "object",
      required: ["data", "meta"],
      properties: {
        data: { type: "array", items: routineDtoSchema },
        meta: {
          type: "object",
          required: ["page", "limit", "total", "totalPages"],
          properties: {
            page: { type: "integer", minimum: 1, example: 1 },
            limit: { type: "integer", minimum: 1, example: 20 },
            total: { type: "integer", minimum: 0, example: 2 },
            totalPages: { type: "integer", minimum: 0, example: 1 },
          },
        },
      },
    },
    400: errorResponse("Pagination invalide."),
    401: errorResponse("Jeton d'accès ou jeton d'API manquant ou invalide."),
    403: errorResponse("Jeton d'API sans la portée `workouts:read`."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;

/** Read-only loop listing for external clients (MCP). Nothing is mutated. */
export async function loopRoutes(app: FastifyInstance): Promise<void> {
  const repository = new SyncRepository(app.db);

  app.get(
    "/loops",
    { preValidation: [app.authenticateAny], schema: listLoopsRouteSchema },
    async (request, reply) => {
      app.requireScope(request, "workouts:read");
      const parsed = ListQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        throw AppError.validation("Pagination invalide", parsed.error.issues);
      }

      const { page, limit } = parsed.data;
      const documents = await repository.findAllForUser("routine", request.user.sub);
      const start = (page - 1) * limit;
      const routines: PaginatedResponse<RoutineDto> = {
        data: documents.slice(start, start + limit).map(toRoutineDto),
        meta: {
          page,
          limit,
          total: documents.length,
          totalPages: Math.ceil(documents.length / limit),
        },
      };
      return reply.send(routines);
    }
  );
}
