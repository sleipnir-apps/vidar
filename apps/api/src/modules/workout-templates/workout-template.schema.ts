import { errorResponse } from "../../lib/swagger/components";

const targetValuesSchema = {
  type: "object",
  description:
    "Valeurs cibles d'une série. Les champs utilisés dépendent du `trackingType` de l'exercice : " +
    "`weight_reps` et `bodyweight_reps` → `reps` et `weightKg` ; `reps` → `reps` ; " +
    "`duration` → `durationSec` ; `distance` → `distanceM`. Les champs des autres types doivent rester null.",
  required: ["reps", "weightKg", "durationSec", "distanceM"],
  properties: {
    reps: { type: ["integer", "null"], minimum: 0, example: 10 },
    weightKg: {
      type: ["number", "null"],
      description: "Charge en kilogrammes ; négative pour une assistance.",
      example: 40,
    },
    durationSec: { type: ["integer", "null"], minimum: 0, example: null },
    distanceM: { type: ["number", "null"], minimum: 0, example: null },
  },
} as const;

const storedSetSchema = {
  type: "object",
  required: ["id", "kind", "restSec", "target"],
  properties: {
    id: { type: "string", description: "UUID généré par le serveur.", example: "c1d2e3f4" },
    kind: { type: "string", enum: ["warmup", "work"], example: "work" },
    restSec: {
      type: ["integer", "null"],
      description: "Repos après cette série, ou null pour le repos de l'exercice.",
      example: null,
    },
    target: targetValuesSchema,
  },
} as const;

const storedItemSchema = {
  type: "object",
  required: ["id", "exerciseId", "note", "restSec", "fallbackVariantId", "sets"],
  properties: {
    id: { type: "string", description: "UUID généré par le serveur." },
    exerciseId: { type: "string", example: "0001" },
    note: { type: ["string", "null"], example: null },
    restSec: { type: ["integer", "null"], description: "Repos par défaut entre les séries." },
    fallbackVariantId: { type: ["string", "null"], example: null },
    sets: { type: "array", items: storedSetSchema },
  },
} as const;

const storedBlockSchema = {
  type: "object",
  required: ["id", "kind", "rounds", "restAfterBlockSec", "items"],
  properties: {
    id: { type: "string", description: "UUID généré par le serveur." },
    kind: { type: "string", enum: ["single", "superset", "circuit"], example: "single" },
    rounds: { type: "integer", minimum: 1, example: 1 },
    restAfterBlockSec: {
      type: "integer",
      minimum: 0,
      description: "Repos après chaque tour d'un superset ou circuit.",
      example: 0,
    },
    items: {
      type: "array",
      items: storedItemSchema,
      description: "1 exercice (simple), 2 à 3 (superset) ou au moins 3 (circuit).",
    },
  },
} as const;

export const workoutTemplateDtoSchema = {
  type: "object",
  required: ["id", "name", "note", "blocks", "createdAt", "updatedAt", "deletedAt"],
  properties: {
    id: { type: "string", example: "6f2a1c3e-4b5d-4e6f-8a9b-0c1d2e3f4a5b" },
    name: { type: "string", example: "Push du lundi" },
    note: { type: ["string", "null"], example: null },
    blocks: { type: "array", items: storedBlockSchema },
    createdAt: { type: "string", format: "date-time", example: "2026-12-11T10:00:00.000Z" },
    updatedAt: { type: "string", format: "date-time", example: "2026-12-11T10:00:00.000Z" },
    deletedAt: { type: ["string", "null"], format: "date-time", example: null },
  },
} as const;

const createSetSchema = {
  type: "object",
  description:
    "Série prévue. Une série de travail doit avoir au moins une valeur cible strictement positive.",
  properties: {
    kind: { type: "string", enum: ["warmup", "work"], default: "work" },
    restSec: {
      type: ["integer", "null"],
      minimum: 0,
      default: null,
      description: "Repos après cette série, ou null pour le repos de l'exercice.",
    },
    targetReps: { type: ["integer", "null"], minimum: 1, default: null, example: 10 },
    targetWeightKg: {
      type: ["number", "null"],
      default: null,
      description: "Charge en kilogrammes ; négative pour une assistance.",
      example: 40,
    },
    targetDurationSec: { type: ["integer", "null"], minimum: 1, default: null },
    targetDistanceM: { type: ["number", "null"], minimum: 0, default: null },
  },
} as const;

const createItemSchema = {
  type: "object",
  required: ["exerciseId", "sets"],
  properties: {
    exerciseId: {
      type: "string",
      description: "Identifiant du catalogue (4 chiffres) ou UUID d'un exercice perso.",
      example: "0001",
    },
    fallbackVariantId: {
      type: ["string", "null"],
      default: null,
      description: "Variante de repli de l'utilisateur, ou null.",
    },
    note: { type: ["string", "null"], maxLength: 500, default: null },
    restSec: {
      type: ["integer", "null"],
      minimum: 0,
      default: null,
      description: "Repos par défaut entre les séries de cet exercice.",
    },
    sets: { type: "array", minItems: 1, maxItems: 50, items: createSetSchema },
  },
} as const;

const createBlockSchema = {
  type: "object",
  required: ["kind", "items"],
  properties: {
    kind: {
      type: "string",
      enum: ["single", "superset", "circuit"],
      description:
        "`single` = 1 exercice et 1 tour ; `superset` = 2 à 3 exercices ; `circuit` = au moins 3.",
      example: "single",
    },
    rounds: {
      type: "integer",
      minimum: 1,
      maximum: 50,
      default: 1,
      description: "Tours du bloc ; doit valoir 1 pour un bloc simple.",
    },
    restAfterBlockSec: {
      type: "integer",
      minimum: 0,
      default: 0,
      description: "Repos après chaque tour d'un superset ou circuit.",
    },
    items: { type: "array", minItems: 1, maxItems: 20, items: createItemSchema },
  },
} as const;

const templateIdParams = {
  type: "object",
  required: ["id"],
  properties: {
    id: {
      type: "string",
      description: "Identifiant UUID de la séance modèle.",
      example: "6f2a1c3e-4b5d-4e6f-8a9b-0c1d2e3f4a5b",
    },
  },
} as const;

export const createWorkoutTemplateRouteSchema = {
  tags: ["Séances modèles"],
  summary: "Créer une séance modèle complète",
  description:
    "Crée l'agrégat complet (blocs, exercices, séries prévues) et génère tous les identifiants. " +
    "La séance est immédiatement renvoyée par `GET /sync/pull` aux appareils de l'utilisateur, " +
    "sans passer par `/sync/push`. Fournir `clientRequestId` rend l'appel idempotent : rejouer le " +
    "même identifiant renvoie la séance déjà créée. Les règles de validation sont celles de " +
    "l'éditeur (nom, au moins un exercice, taille des blocs, cible positive) ; les champs cibles " +
    "doivent correspondre au `trackingType` de l'exercice. Les erreurs renvoient 422 avec le chemin " +
    "du champ fautif (`blocks[0].items[1].sets[2].targetReps`).",
  security: [{ bearerAuth: [] }],
  body: {
    type: "object",
    description: "Nom, note facultative et blocs de la séance modèle.",
    required: ["name", "blocks"],
    properties: {
      clientRequestId: {
        type: "string",
        maxLength: 120,
        description: "Clé d'idempotence facultative ; un même identifiant renvoie la même séance.",
        example: "mcp-2026-12-11-push",
      },
      name: { type: "string", minLength: 1, maxLength: 120, example: "Push du lundi" },
      note: { type: ["string", "null"], maxLength: 4000, default: null },
      blocks: {
        type: "array",
        minItems: 1,
        maxItems: 50,
        items: createBlockSchema,
        description: "Blocs ordonnés ; au moins un exercice au total.",
      },
    },
  },
  response: {
    201: {
      description: "Séance modèle créée, avec les identifiants générés.",
      ...workoutTemplateDtoSchema,
    },
    401: errorResponse("Jeton d'accès ou jeton d'API manquant ou invalide."),
    403: errorResponse("Jeton d'API sans la portée `workouts:create`."),
    422: errorResponse(
      "Séance invalide ; `details` contient le chemin et le message de chaque champ."
    ),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;

export const listWorkoutTemplatesRouteSchema = {
  tags: ["Séances modèles"],
  summary: "Lister les séances modèles",
  description:
    "Renvoie les séances modèles de l'utilisateur, de la plus récente à la plus ancienne, " +
    "avec pagination. Les séances supprimées sont exclues.",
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
      description: "Page de séances modèles.",
      type: "object",
      required: ["data", "meta"],
      properties: {
        data: { type: "array", items: workoutTemplateDtoSchema },
        meta: {
          type: "object",
          required: ["page", "limit", "total", "totalPages"],
          properties: {
            page: { type: "integer", minimum: 1, example: 1 },
            limit: { type: "integer", minimum: 1, example: 20 },
            total: { type: "integer", minimum: 0, example: 3 },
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

export const getWorkoutTemplateRouteSchema = {
  tags: ["Séances modèles"],
  summary: "Récupérer une séance modèle",
  description:
    "Renvoie une séance modèle complète de l'utilisateur. Renvoie 404 si elle n'existe pas, " +
    "est supprimée, ou appartient à un autre utilisateur.",
  security: [{ bearerAuth: [] }],
  params: templateIdParams,
  response: {
    200: { description: "Séance modèle demandée.", ...workoutTemplateDtoSchema },
    401: errorResponse("Jeton d'accès ou jeton d'API manquant ou invalide."),
    403: errorResponse("Jeton d'API sans la portée `workouts:read`."),
    404: errorResponse("Séance modèle introuvable ou inaccessible."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;
