import { API_TOKEN_SCOPES } from "@template/contracts";
import { errorResponse } from "../../lib/swagger/components";

const apiTokenDtoSchema = {
  type: "object",
  required: ["id", "name", "scopes", "createdAt", "lastUsedAt", "expiresAt", "revokedAt"],
  properties: {
    id: { type: "string", example: "5f0c1d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f" },
    name: {
      type: "string",
      description: "Libellé donné par l'utilisateur.",
      example: "Serveur MCP",
    },
    scopes: {
      type: "array",
      items: { type: "string", enum: API_TOKEN_SCOPES },
      example: ["workouts:read", "workouts:create", "exercises:read"],
    },
    createdAt: { type: "string", format: "date-time", example: "2026-12-11T10:00:00.000Z" },
    lastUsedAt: {
      type: ["string", "null"],
      format: "date-time",
      description: "Dernière utilisation réussie, ou null.",
      example: null,
    },
    expiresAt: {
      type: ["string", "null"],
      format: "date-time",
      description: "Expiration, ou null pour un jeton sans expiration.",
      example: null,
    },
    revokedAt: {
      type: ["string", "null"],
      format: "date-time",
      description: "Date de révocation, ou null si le jeton est encore actif.",
      example: null,
    },
  },
} as const;

export const createApiTokenRouteSchema = {
  tags: ["Jetons d'API"],
  summary: "Créer un jeton d'API",
  description:
    "Crée un jeton longue durée pour un client externe (serveur MCP, script). " +
    "Le secret n'est renvoyé qu'une seule fois, dans `secret` ; il n'est jamais relu ensuite. " +
    "Les portées disponibles sont `workouts:read`, `workouts:create` et `exercises:read`.",
  security: [{ bearerAuth: [] }],
  body: {
    type: "object",
    description: "Nom, portées et expiration facultative du jeton.",
    required: ["name", "scopes"],
    properties: {
      name: {
        type: "string",
        minLength: 1,
        maxLength: 80,
        description: "Libellé lisible du jeton.",
        example: "Serveur MCP",
      },
      scopes: {
        type: "array",
        minItems: 1,
        maxItems: API_TOKEN_SCOPES.length,
        items: { type: "string", enum: API_TOKEN_SCOPES },
        description:
          "`workouts:read` = lire les séances modèles et les boucles, `workouts:create` = créer une " +
          "séance modèle, `exercises:read` = chercher et lire les exercices.",
        example: ["workouts:read", "workouts:create", "exercises:read"],
      },
      expiresAt: {
        type: ["string", "null"],
        format: "date-time",
        description: "Date d'expiration ISO-8601, ou null pour un jeton sans expiration.",
        example: null,
      },
    },
  },
  response: {
    201: {
      description: "Jeton créé ; `secret` n'est affiché qu'à cette réponse.",
      type: "object",
      required: ["token", "secret"],
      properties: {
        token: apiTokenDtoSchema,
        secret: {
          type: "string",
          description: "Jeton complet à copier dans le client. Il commence par `vidar_`.",
          example: "vidar_2c9f0b4e5d6a7f8e9c0b1a2d3e4f5a6b7c8d9e0f",
        },
      },
    },
    400: errorResponse("Corps invalide (nom vide, portée inconnue, expiration passée)."),
    401: errorResponse("Jeton d'accès manquant ou invalide."),
    403: errorResponse("Un jeton d'API ne peut pas créer d'autre jeton."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;

export const listApiTokensRouteSchema = {
  tags: ["Jetons d'API"],
  summary: "Lister les jetons d'API",
  description:
    "Renvoie les jetons de l'utilisateur, du plus récent au plus ancien. " +
    "Les secrets ne sont jamais renvoyés.",
  security: [{ bearerAuth: [] }],
  response: {
    200: {
      description: "Jetons de l'utilisateur.",
      type: "object",
      required: ["data"],
      properties: { data: { type: "array", items: apiTokenDtoSchema } },
    },
    401: errorResponse("Jeton d'accès manquant ou invalide."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;

export const revokeApiTokenRouteSchema = {
  tags: ["Jetons d'API"],
  summary: "Révoquer un jeton d'API",
  description:
    "Révoque immédiatement un jeton de l'utilisateur. La révocation est idempotente. " +
    "Renvoie 404 pour le jeton d'un autre utilisateur.",
  security: [{ bearerAuth: [] }],
  params: {
    type: "object",
    required: ["id"],
    properties: {
      id: { type: "string", description: "Identifiant du jeton.", example: "5f0c1d2e-3a4b-4c5d" },
    },
  },
  response: {
    204: { type: "null", description: "Jeton révoqué (ou déjà révoqué)." },
    401: errorResponse("Jeton d'accès manquant ou invalide."),
    404: errorResponse("Jeton introuvable ou appartenant à un autre utilisateur."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;
