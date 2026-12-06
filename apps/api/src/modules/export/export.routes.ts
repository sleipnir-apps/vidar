import type { FastifyInstance } from "fastify";
import {
  errorResponse,
  exerciseDtoSchema,
  exerciseVariantDtoSchema,
  userDtoSchema,
} from "../../lib/swagger/components";
import { ExportService } from "./export.service";

const userExportSchema = {
  type: "object",
  required: [
    "exportedAt",
    "schemaVersion",
    "user",
    "customExercises",
    "variants",
    "workoutTemplates",
    "routines",
    "favorites",
    "sessions",
    "settings",
  ],
  properties: {
    exportedAt: {
      type: "string",
      format: "date-time",
      description: "When the export was generated.",
      example: "2026-12-06T10:00:00.000Z",
    },
    schemaVersion: {
      type: "integer",
      enum: [1],
      description: "Export format version.",
      example: 1,
    },
    user: userDtoSchema,
    customExercises: { type: "array", items: exerciseDtoSchema },
    variants: { type: "array", items: exerciseVariantDtoSchema },
    workoutTemplates: { type: "array", items: { type: "object", additionalProperties: true } },
    routines: { type: "array", items: { type: "object", additionalProperties: true } },
    favorites: { type: "array", items: { type: "object", additionalProperties: true } },
    sessions: { type: "array", items: { type: "object", additionalProperties: true } },
    settings: {
      type: ["object", "null"],
      additionalProperties: true,
      description: "User settings, or null when the user never synced settings.",
    },
  },
} as const;

export const exportUserDataRouteSchema = {
  tags: ["Export"],
  summary: "Exporter toutes les données utilisateur en JSON",
  description:
    "Sauvegarde portable des exercices perso, variantes, séances modèles, boucles, favoris, " +
    "séances réalisées et réglages de l'utilisateur. Le catalogue partagé est exclu. " +
    "Le fichier est directement réimportable dans l'app.",
  security: [{ bearerAuth: [] }],
  response: {
    200: {
      description: "Sauvegarde complète des données de l'utilisateur.",
      ...userExportSchema,
    },
    401: errorResponse("Jeton d'accès manquant ou invalide."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;

export async function exportRoutes(app: FastifyInstance): Promise<void> {
  const service = new ExportService(app);

  app.get(
    "/export",
    { preValidation: [app.authenticate], schema: exportUserDataRouteSchema },
    async (request, reply) => {
      return reply.send(await service.exportUser(request.user.sub));
    }
  );
}
