import {
  errorResponse,
  EXERCISE_TYPE_VALUES,
  exerciseDtoSchema,
  exerciseFilterValuesResponseSchema,
  exerciseListResponseSchema,
  exerciseVariantDtoSchema,
  TRACKING_TYPE_VALUES,
} from "../../lib/swagger/components";

const exerciseIdParam = {
  type: "string",
  description:
    "Exercise id. A 4-digit id (e.g. `0001`) targets the catalog; a UUID targets a custom exercise.",
  example: "0001",
} as const;

const exerciseIdParams = {
  type: "object",
  required: ["id"],
  properties: { id: exerciseIdParam },
} as const;

const variantIdParam = {
  type: "string",
  description: "Variant id (client UUID).",
  example: "7d9f4b2e-3c1a-4f5e-8b6d-2a9c0e1f4b7d",
} as const;

const variantIdParams = {
  type: "object",
  required: ["id"],
  properties: { id: variantIdParam },
} as const;

const exerciseBodyProperties = {
  name: {
    type: "string",
    minLength: 1,
    maxLength: 120,
    description: "Exercise name (trimmed).",
    example: "Développé haltères",
  },
  type: {
    type: "string",
    enum: EXERCISE_TYPE_VALUES,
    default: "à vérifier",
    description: "Editorial type. Defaults to `à vérifier` when omitted.",
    example: "force",
  },
  bodyPart: {
    type: "string",
    minLength: 1,
    maxLength: 60,
    description: "Primary body part (normalized on write).",
    example: "poitrine",
  },
  equipment: {
    type: "string",
    minLength: 1,
    maxLength: 60,
    description: "Equipment (normalized on write, e.g. `Bande élastique` → `élastique`).",
    example: "haltère",
  },
  target: {
    type: "string",
    minLength: 1,
    maxLength: 60,
    description: "Main targeted muscle.",
    example: "pectoraux",
  },
  muscleGroup: {
    type: "string",
    minLength: 1,
    maxLength: 60,
    description: "Normalized muscle group. Defaults to `target` when omitted.",
    example: "pectoraux",
  },
  secondaryMuscles: {
    type: "array",
    maxItems: 20,
    items: { type: "string", minLength: 1, maxLength: 60 },
    description: "Other muscles involved (normalized, deduplicated).",
    example: ["triceps"],
  },
  instructions: {
    type: "string",
    maxLength: 4000,
    description: "Free-text instructions.",
    example: "Pousser les haltères au-dessus de la poitrine.",
  },
  instructionSteps: {
    type: "array",
    maxItems: 50,
    items: { type: "string", minLength: 1, maxLength: 1000 },
    description: "Ordered instruction steps.",
    example: ["S'allonger sur le banc.", "Pousser.", "Revenir lentement."],
  },
  trackingType: {
    type: "string",
    enum: TRACKING_TYPE_VALUES,
    description: "How sets are recorded for this exercise.",
    example: "weight_reps",
  },
} as const;

// GET /exercises
export const listExercisesRouteSchema = {
  tags: ["Exercices"],
  summary: "Lister, rechercher et filtrer les exercices",
  description:
    "Renvoie les exercices du catalogue et les exercices perso de l'utilisateur, triés par nom. " +
    "Tous les filtres sont facultatifs et se combinent en ET. `search` porte sur le nom et ignore " +
    "les accents et la casse. Les doublons connus du catalogue sont exclus par défaut.",
  security: [{ bearerAuth: [] }],
  querystring: {
    type: "object",
    properties: {
      search: {
        type: "string",
        maxLength: 120,
        description:
          "Recherche libre sur le nom, insensible aux accents et à la casse " +
          "(« developpe » trouve « développé »).",
        example: "developpe",
      },
      bodyPart: {
        type: "string",
        minLength: 1,
        description: "Partie du corps exacte (valeurs de `GET /exercises/filters`).",
        example: "poitrine",
      },
      target: {
        type: "string",
        minLength: 1,
        description: "Muscle cible exact.",
        example: "pectoraux",
      },
      secondaryMuscle: {
        type: "string",
        minLength: 1,
        description: "Muscle présent dans les muscles secondaires.",
        example: "triceps",
      },
      muscle: {
        type: "string",
        minLength: 1,
        description: "Muscle ciblé OU muscle secondaire (raccourci pour « tous les muscles »).",
        example: "triceps",
      },
      equipment: {
        type: "string",
        minLength: 1,
        description: "Matériel exact (valeur normalisée).",
        example: "haltère",
      },
      type: {
        type: "string",
        enum: EXERCISE_TYPE_VALUES,
        description: "Type éditorial de l'exercice.",
        example: "force",
      },
      trackingType: {
        type: "string",
        enum: TRACKING_TYPE_VALUES,
        description: "Mode de suivi des séries.",
        example: "weight_reps",
      },
      source: {
        type: "string",
        enum: ["all", "catalog", "custom"],
        default: "all",
        description:
          "`catalog` = catalogue partagé uniquement, `custom` = exercices perso uniquement, " +
          "`all` = les deux.",
        example: "all",
      },
      includeDuplicates: {
        type: "boolean",
        default: false,
        description:
          "Masque (valeur false) ou affiche (true) les doublons connus du catalogue. Un doublon est " +
          "un exercice marqué `duplicateOf` à l'import : même mouvement, même partie du corps, même " +
          "matériel et même cible qu'une autre entrée (7 paires identifiées dans le dataset). " +
          "`meta.total` compte toujours tous les exercices correspondants, doublons inclus ; seul " +
          "`data` est filtré.",
        example: false,
      },
      page: {
        type: "integer",
        minimum: 1,
        default: 1,
        description: "Numéro de page (1-based).",
        example: 1,
      },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 100,
        default: 20,
        description: "Nombre d'éléments par page.",
        example: 20,
      },
    },
  },
  response: {
    200: {
      description: "Page d'exercices et métadonnées de pagination.",
      ...exerciseListResponseSchema,
    },
    400: errorResponse("Paramètre de filtre invalide (validation Zod)."),
    401: errorResponse("Jeton d'accès manquant ou invalide."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;

// GET /exercises/filters
export const exerciseFilterValuesRouteSchema = {
  tags: ["Exercices"],
  summary: "Lister les valeurs disponibles pour les filtres",
  description:
    "Renvoie les valeurs distinctes de chaque facette avec le nombre d'exercices accessibles qui " +
    "les utilisent (catalogue + exercices perso, doublons exclus). L'app s'en sert pour construire " +
    "l'écran de filtres.",
  security: [{ bearerAuth: [] }],
  response: {
    200: {
      description: "Valeurs distinctes et compteurs par facette.",
      ...exerciseFilterValuesResponseSchema,
    },
    401: errorResponse("Jeton d'accès manquant ou invalide."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;

// GET /exercises/{id}
export const exerciseParamsSchema = {
  tags: ["Exercices"],
  summary: "Récupérer un exercice",
  description:
    "Renvoie un exercice du catalogue ou un exercice perso de l'utilisateur. " +
    "Renvoie 404 si l'exercice n'existe pas, est supprimé, ou appartient à un autre utilisateur.",
  security: [{ bearerAuth: [] }],
  params: exerciseIdParams,
  response: {
    200: {
      description: "Exercice demandé.",
      ...exerciseDtoSchema,
    },
    401: errorResponse("Jeton d'accès manquant ou invalide."),
    404: errorResponse("Exercice introuvable ou inaccessible."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;

// POST /exercises
export const createCustomExerciseRouteSchema = {
  tags: ["Exercices"],
  summary: "Créer un exercice perso",
  description:
    "Crée un exercice appartenant à l'utilisateur. Champs obligatoires : `name`, `bodyPart`, " +
    "`equipment`, `target`, `trackingType`. `type` vaut `à vérifier` par défaut, `muscleGroup` " +
    "vaut `target` par défaut, les autres champs sont facultatifs.",
  security: [{ bearerAuth: [] }],
  body: {
    type: "object",
    description:
      "Champs d'un exercice perso. Seuls `name`, `bodyPart`, `equipment`, `target` et `trackingType` sont obligatoires.",
    required: ["name", "bodyPart", "equipment", "target", "trackingType"],
    properties: exerciseBodyProperties,
  },
  response: {
    201: {
      description: "Exercice perso créé.",
      ...exerciseDtoSchema,
    },
    400: errorResponse("Corps de requête invalide (validation Zod)."),
    401: errorResponse("Jeton d'accès manquant ou invalide."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;

// PATCH /exercises/{id}
export const updateCustomExerciseRouteSchema = {
  tags: ["Exercices"],
  summary: "Modifier un exercice perso",
  description:
    "Met à jour les champs fournis d'un exercice perso ; les champs omis restent inchangés. " +
    "Renvoie 403 pour un exercice du catalogue (lecture seule) et 404 pour l'exercice d'un autre utilisateur.",
  security: [{ bearerAuth: [] }],
  params: exerciseIdParams,
  body: {
    type: "object",
    description: "Champs à modifier ; au moins un est requis. Les champs omis restent inchangés.",
    minProperties: 1,
    properties: exerciseBodyProperties,
  },
  response: {
    200: {
      description: "Exercice mis à jour.",
      ...exerciseDtoSchema,
    },
    400: errorResponse("Corps de requête invalide (validation Zod)."),
    401: errorResponse("Jeton d'accès manquant ou invalide."),
    403: errorResponse("Exercice du catalogue : lecture seule."),
    404: errorResponse("Exercice perso introuvable ou appartenant à un autre utilisateur."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;

// DELETE /exercises/{id}
export const deleteCustomExerciseRouteSchema = {
  tags: ["Exercices"],
  summary: "Supprimer un exercice perso",
  description:
    "Suppression logique d'un exercice perso (un tombstone `deletedAt` est synchronisé). " +
    "Renvoie 403 pour un exercice du catalogue et 404 pour l'exercice d'un autre utilisateur.",
  security: [{ bearerAuth: [] }],
  params: exerciseIdParams,
  response: {
    204: {
      description: "Exercice supprimé (suppression logique).",
      type: "null",
    },
    401: errorResponse("Jeton d'accès manquant ou invalide."),
    403: errorResponse("Exercice du catalogue : lecture seule."),
    404: errorResponse("Exercice perso introuvable ou appartenant à un autre utilisateur."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;

// GET /exercises/{id}/similar
export const similarExercisesRouteSchema = {
  tags: ["Exercices"],
  summary: "Suggérer des exercices proches",
  description:
    "Classe les exercices accessibles les plus proches de l'exercice demandé. Score de pertinence : " +
    "+4 même nom de base normalisé, +3 même muscle cible, +1 même matériel, +0.5 même partie du corps, " +
    "+1 par muscle secondaire partagé (plafonné à +3). Les doublons sont exclus et l'exercice source n'est jamais renvoyé.",
  security: [{ bearerAuth: [] }],
  params: exerciseIdParams,
  querystring: {
    type: "object",
    properties: {
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 20,
        default: 10,
        description: "Nombre maximum de suggestions.",
        example: 10,
      },
    },
  },
  response: {
    200: {
      description: "Exercices proches, du plus pertinent au moins pertinent.",
      type: "object",
      required: ["data"],
      properties: { data: { type: "array", items: exerciseDtoSchema } },
    },
    400: errorResponse("Paramètre `limit` invalide."),
    401: errorResponse("Jeton d'accès manquant ou invalide."),
    404: errorResponse("Exercice source introuvable ou inaccessible."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;

// GET /exercises/{id}/variants
export const listVariantsRouteSchema = {
  tags: ["Variantes"],
  summary: "Lister les variantes d'un exercice",
  description:
    "Renvoie les variantes de l'utilisateur pour cet exercice, triées par libellé. " +
    "L'exercice doit être visible par l'utilisateur (catalogue ou perso).",
  security: [{ bearerAuth: [] }],
  params: exerciseIdParams,
  response: {
    200: {
      description: "Variantes de l'utilisateur pour cet exercice.",
      type: "object",
      required: ["data"],
      properties: { data: { type: "array", items: exerciseVariantDtoSchema } },
    },
    401: errorResponse("Jeton d'accès manquant ou invalide."),
    404: errorResponse("Exercice introuvable ou inaccessible."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;

// POST /exercises/{id}/variants
export const createVariantRouteSchema = {
  tags: ["Variantes"],
  summary: "Créer une variante",
  description:
    "Crée une variante de l'utilisateur pour cet exercice, éventuellement liée à un exercice proche. " +
    "`linkedExerciseId` doit être un exercice visible par l'utilisateur.",
  security: [{ bearerAuth: [] }],
  params: exerciseIdParams,
  body: {
    type: "object",
    description: "Variante à créer pour cet exercice.",
    required: ["label"],
    properties: {
      label: {
        type: "string",
        minLength: 1,
        maxLength: 120,
        description: "Libellé affiché de la variante.",
        example: "Prise serrée",
      },
      linkedExerciseId: {
        type: ["string", "null"],
        default: null,
        description: "Exercice proche suggéré par le catalogue, ou null.",
        example: "0002",
      },
    },
  },
  response: {
    201: {
      description: "Variante créée.",
      ...exerciseVariantDtoSchema,
    },
    400: errorResponse("Corps de requête invalide (validation Zod)."),
    401: errorResponse("Jeton d'accès manquant ou invalide."),
    404: errorResponse("Exercice ou exercice lié introuvable."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;

export const variantParamsSchema = {
  tags: ["Variantes"],
  params: variantIdParams,
} as const;

// PATCH /variants/{id}
export const updateVariantRouteSchema = {
  tags: ["Variantes"],
  summary: "Modifier une variante",
  description:
    "Met à jour le libellé et/ou le lien d'une variante de l'utilisateur. " +
    "Renvoie 404 si la variante n'existe pas ou appartient à un autre utilisateur.",
  security: [{ bearerAuth: [] }],
  params: variantIdParams,
  body: {
    type: "object",
    description: "Champs à modifier ; au moins un est requis.",
    minProperties: 1,
    properties: {
      label: {
        type: "string",
        minLength: 1,
        maxLength: 120,
        description: "Nouveau libellé.",
        example: "Prise large",
      },
      linkedExerciseId: {
        type: ["string", "null"],
        description: "Nouvel exercice lié, ou null pour retirer le lien.",
        example: "0002",
      },
    },
  },
  response: {
    200: {
      description: "Variante mise à jour.",
      ...exerciseVariantDtoSchema,
    },
    400: errorResponse("Corps de requête invalide (validation Zod)."),
    401: errorResponse("Jeton d'accès manquant ou invalide."),
    404: errorResponse("Variante ou exercice lié introuvable."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;

// DELETE /variants/{id}
export const deleteVariantRouteSchema = {
  tags: ["Variantes"],
  summary: "Supprimer une variante",
  description:
    "Suppression logique d'une variante de l'utilisateur. " +
    "Renvoie 404 si la variante n'existe pas ou appartient à un autre utilisateur.",
  security: [{ bearerAuth: [] }],
  params: variantIdParams,
  response: {
    204: {
      description: "Variante supprimée (suppression logique).",
      type: "null",
    },
    401: errorResponse("Jeton d'accès manquant ou invalide."),
    404: errorResponse("Variante introuvable."),
    429: errorResponse("Limite de requêtes dépassée."),
  },
} as const;
