import { errorResponse } from "../../lib/swagger/components";

const SYNC_ENTITY_VALUES = [
  "exercise",
  "exerciseVariant",
  "workoutTemplate",
  "routine",
  "exerciseFavorite",
  "session",
  "settings",
] as const;

const operationResultSchema = {
  type: "object",
  required: ["operationId", "entityType", "entityId", "status"],
  properties: {
    operationId: {
      type: "string",
      description: "The `operationId` of the input operation.",
      example: "0f8d2c1e-6b7a-4c3d-9e2f-5a1b0c9d8e7f",
    },
    entityType: {
      type: "string",
      enum: SYNC_ENTITY_VALUES,
      description: "Entity the operation targeted.",
      example: "session",
    },
    entityId: {
      type: "string",
      description: "Client UUID of the entity.",
      example: "1c2d3e4f-5a6b-7c8d-9e0f-1a2b3c4d5e6f",
    },
    status: {
      type: "string",
      enum: ["applied", "stale", "rejected"],
      description:
        "`applied` = written; `stale` = the server kept a newer version (returned in `current`); " +
        "`rejected` = refused (see `reason`).",
      example: "applied",
    },
    serverUpdatedAt: {
      type: "string",
      format: "date-time",
      description: "Server timestamp of the stored version (`applied`/`stale`).",
      example: "2026-12-06T10:00:00.000Z",
    },
    reason: {
      type: "string",
      description: "Human-readable reason for a `rejected` or `stale` result.",
      example: "Le catalogue est en lecture seule.",
    },
    current: {
      description:
        "For `stale`: the server version that was kept, in the same shape as the entity payload." +
        " Its exact fields are documented in `docs/SYNC.md`.",
      type: ["object", "null"],
      additionalProperties: true,
    },
  },
} as const;

const syncChangeSchema = {
  type: "object",
  required: ["id", "data", "deletedAt", "serverUpdatedAt"],
  properties: {
    id: {
      type: "string",
      description: "Entity id.",
      example: "1c2d3e4f-5a6b-7c8d-9e0f-1a2b3c4d5e6f",
    },
    data: {
      description:
        "The entity payload (see `docs/SYNC.md` for each entity's fields). A tombstone keeps its last data.",
      type: "object",
      additionalProperties: true,
    },
    deletedAt: {
      type: ["string", "null"],
      format: "date-time",
      description: "Non-null when the entity was deleted (tombstone).",
      example: null,
    },
    serverUpdatedAt: {
      type: "string",
      format: "date-time",
      description: "Cursor timestamp of this change.",
      example: "2026-12-06T10:00:00.000Z",
    },
  },
} as const;

const changeList = {
  type: "array",
  items: syncChangeSchema,
} as const;

// POST /sync/push
export const pushSyncRouteSchema = {
  tags: ["Sync"],
  summary: "Envoyer les opérations hors ligne (push)",
  description:
    "Applique un lot d'opérations idempotentes dans l'ordre des dépendances " +
    "(exercices → variantes → séances modèles → boucles → favoris → séances → réglages). " +
    "Chaque opération porte un `operationId` unique : rejouer le même identifiant renvoie le " +
    "résultat d'origine sans réappliquer l'opération. Le conflit est arbitré par `updatedAt` " +
    "(dernière écriture gagnante) ; une version égale ou plus ancienne est `stale`.",
  security: [{ bearerAuth: [] }],
  body: {
    type: "object",
    description:
      "Sync batch: the sending device plus 1–100 idempotent operations. Each operation carries the " +
      "entity type/id, the create/update/delete action, the full entity payload (null for delete), " +
      "the client `updatedAt` used for last-write-wins, and a unique `operationId`.",
    required: ["clientId", "operations"],
    properties: {
      clientId: {
        type: "string",
        minLength: 1,
        maxLength: 100,
        description: "Stable identifier of the sending device (audit log only).",
        example: "iphone-corentin",
      },
      operations: {
        type: "array",
        minItems: 1,
        maxItems: 100,
        description:
          "Operations to apply. Order does not matter: the server reorders by dependency.",
        items: {
          type: "object",
          required: ["operationId", "entityType", "entityId", "action", "updatedAt"],
          properties: {
            operationId: {
              type: "string",
              minLength: 1,
              maxLength: 100,
              description:
                "Client-generated UUID, unique per operation. Replaying it is a no-op (idempotence).",
              example: "0f8d2c1e-6b7a-4c3d-9e2f-5a1b0c9d8e7f",
            },
            entityType: {
              type: "string",
              enum: SYNC_ENTITY_VALUES,
              description: "Entity kind.",
              example: "session",
            },
            entityId: {
              type: "string",
              minLength: 1,
              maxLength: 100,
              description:
                "Client UUID of the entity. Catalog exercise ids (4 digits) are rejected.",
              example: "1c2d3e4f-5a6b-7c8d-9e0f-1a2b3c4d5e6f",
            },
            action: {
              type: "string",
              enum: ["create", "update", "delete"],
              description: "What the client did. `delete` creates a soft-delete tombstone.",
              example: "create",
            },
            updatedAt: {
              type: "string",
              format: "date-time",
              description: "Client clock at the time of the operation; drives last-write-wins.",
              example: "2026-12-06T10:00:00.000Z",
            },
            deletedAt: {
              type: ["string", "null"],
              format: "date-time",
              default: null,
              description:
                'Soft-delete timestamp. Required in practice for `action: "delete"`; defaults to `updatedAt`.',
              example: null,
            },
            payload: {
              description:
                "Full entity data (all fields except id and server timestamps). May be null for a delete. " +
                "Per-entity shapes (`exercise`, `exerciseVariant`, `workoutTemplate`, `routine`, " +
                "`exerciseFavorite`, `session`, `settings`) are listed in `docs/SYNC.md` and reuse the " +
                "exercise/session/template/routine DTOs.",
              type: ["object", "null"],
              additionalProperties: true,
            },
          },
        },
      },
    },
  },
  response: {
    200: {
      description:
        "One result per operation, in input order, plus a cursor positioned after this batch.",
      type: "object",
      required: ["results", "cursor", "serverTime"],
      properties: {
        results: { type: "array", items: operationResultSchema },
        cursor: {
          type: "string",
          description:
            "Opaque cursor. Pull from it to receive changes made after this push (useful after an " +
            "outbox flush to fetch what other devices wrote meanwhile).",
          example: "MjAyNi0xMi0wNlQxMDowMDowMC4wMDBafA",
        },
        serverTime: {
          type: "string",
          format: "date-time",
          description: "Server clock when the batch was applied.",
          example: "2026-12-06T10:00:00.000Z",
        },
      },
    },
    400: errorResponse("Lot d'opérations invalide (validation Zod)."),
    401: errorResponse("Jeton d'accès manquant ou invalide."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;

// GET /sync/pull
export const pullSyncRouteSchema = {
  tags: ["Sync"],
  summary: "Lire les changements depuis un curseur (pull)",
  description:
    "Renvoie les changements (y compris les tombstones) accessibles à l'utilisateur, groupés par " +
    "entité et ordonnés par `serverUpdatedAt` puis id. Passez `nextCursor` à la requête suivante ; " +
    "`hasMore` indique qu'il reste des pages. Sans curseur, renvoie depuis le début.",
  security: [{ bearerAuth: [] }],
  querystring: {
    type: "object",
    properties: {
      cursor: {
        type: "string",
        description:
          "Opaque cursor returned by a previous pull (or by a push). Omit for a full first sync.",
        example: "MjAyNi0xMi0wNlQxMDowMDowMC4wMDBafA",
      },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 1000,
        default: 500,
        description: "Maximum number of changes across all entities for this page.",
        example: 500,
      },
    },
  },
  response: {
    200: {
      description: "Changes grouped by entity, with the next cursor and pagination flag.",
      type: "object",
      required: ["changes", "nextCursor", "hasMore", "limit"],
      properties: {
        changes: {
          type: "object",
          required: [
            "exercise",
            "exerciseVariant",
            "workoutTemplate",
            "routine",
            "exerciseFavorite",
            "session",
            "settings",
          ],
          description: "Every key is always present; empty arrays mean no change for that entity.",
          properties: {
            exercise: changeList,
            exerciseVariant: changeList,
            workoutTemplate: changeList,
            routine: changeList,
            exerciseFavorite: changeList,
            session: changeList,
            settings: changeList,
          },
        },
        nextCursor: {
          type: ["string", "null"],
          description: "Opaque cursor for the next pull, or null when no change was returned.",
          example: "MjAyNi0xMi0wNlQxMDowMDowMC4wMDBafA",
        },
        hasMore: {
          type: "boolean",
          description: "True when more pages remain.",
          example: false,
        },
        limit: {
          type: "integer",
          description: "The page size that was applied.",
          example: 500,
        },
      },
    },
    400: errorResponse("Curseur invalide ou `limit` hors bornes."),
    401: errorResponse("Jeton d'accès manquant ou invalide."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;
