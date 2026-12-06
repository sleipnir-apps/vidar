const exerciseIdParams = {
  type: "object",
  required: ["id"],
  properties: {
    id: { type: "string", example: "0001" },
  },
} as const;

export const listExercisesRouteSchema = {
  tags: ["Exercises"],
  summary: "Search and filter the exercise catalog",
  description:
    "Returns catalog exercises plus the authenticated user's custom exercises. " +
    "All filters are optional and combine with AND; `search` is accent- and case-insensitive.",
  security: [{ bearerAuth: [] }],
  querystring: {
    type: "object",
    properties: {
      search: { type: "string", description: "Free-text search on the exercise name." },
      bodyPart: { type: "string", example: "poitrine" },
      target: { type: "string", example: "pectoraux" },
      secondaryMuscle: { type: "string", example: "triceps" },
      muscle: {
        type: "string",
        description: "Matches the target or any secondary muscle.",
        example: "triceps",
      },
      equipment: { type: "string", example: "haltère" },
      type: {
        type: "string",
        enum: ["à vérifier", "cardio", "équilibre", "étirement", "force", "mobilité", "puissance"],
      },
      trackingType: {
        type: "string",
        enum: ["weight_reps", "bodyweight_reps", "reps", "duration", "distance"],
      },
      source: { type: "string", enum: ["all", "catalog", "custom"], default: "all" },
      includeDuplicates: { type: "boolean", default: false },
      page: { type: "integer", minimum: 1, default: 1 },
      limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
    },
  },
} as const;

export const exerciseParamsSchema = {
  tags: ["Exercises"],
  params: exerciseIdParams,
} as const;

export const createCustomExerciseRouteSchema = {
  tags: ["Exercises"],
  summary: "Create a custom exercise",
  security: [{ bearerAuth: [] }],
  body: {
    type: "object",
    required: ["name", "type", "bodyPart", "equipment", "target", "muscleGroup", "trackingType"],
    properties: {
      name: { type: "string", minLength: 1, maxLength: 120 },
      type: {
        type: "string",
        enum: ["à vérifier", "cardio", "équilibre", "étirement", "force", "mobilité", "puissance"],
      },
      bodyPart: { type: "string", minLength: 1, maxLength: 60 },
      equipment: { type: "string", minLength: 1, maxLength: 60 },
      target: { type: "string", minLength: 1, maxLength: 60 },
      muscleGroup: { type: "string", minLength: 1, maxLength: 60 },
      secondaryMuscles: { type: "array", items: { type: "string" }, maxItems: 20 },
      instructions: { type: "string", maxLength: 4000 },
      instructionSteps: { type: "array", items: { type: "string" }, maxItems: 50 },
      trackingType: {
        type: "string",
        enum: ["weight_reps", "bodyweight_reps", "reps", "duration", "distance"],
      },
    },
  },
} as const;

export const updateCustomExerciseRouteSchema = {
  tags: ["Exercises"],
  summary: "Update a custom exercise",
  security: [{ bearerAuth: [] }],
  params: exerciseIdParams,
  body: {
    type: "object",
    properties: {
      name: { type: "string", minLength: 1, maxLength: 120 },
      type: { type: "string" },
      bodyPart: { type: "string", maxLength: 60 },
      equipment: { type: "string", maxLength: 60 },
      target: { type: "string", maxLength: 60 },
      muscleGroup: { type: "string", maxLength: 60 },
      secondaryMuscles: { type: "array", items: { type: "string" }, maxItems: 20 },
      instructions: { type: "string", maxLength: 4000 },
      instructionSteps: { type: "array", items: { type: "string" }, maxItems: 50 },
      trackingType: { type: "string" },
    },
  },
} as const;

export const similarExercisesRouteSchema = {
  tags: ["Exercises"],
  summary: "Suggest close exercises",
  description: "Ranks exercises sharing the target, base name, muscles, equipment or body part.",
  security: [{ bearerAuth: [] }],
  params: exerciseIdParams,
  querystring: {
    type: "object",
    properties: {
      limit: { type: "integer", minimum: 1, maximum: 20, default: 10 },
    },
  },
} as const;

export const listVariantsRouteSchema = {
  tags: ["Exercises"],
  summary: "List the user's variants for an exercise",
  security: [{ bearerAuth: [] }],
  params: exerciseIdParams,
} as const;

export const createVariantRouteSchema = {
  tags: ["Exercises"],
  summary: "Create a variant for an exercise",
  security: [{ bearerAuth: [] }],
  params: exerciseIdParams,
  body: {
    type: "object",
    required: ["label"],
    properties: {
      label: { type: "string", minLength: 1, maxLength: 120 },
      linkedExerciseId: { type: ["string", "null"] },
    },
  },
} as const;

export const variantParamsSchema = {
  tags: ["Exercises"],
  params: {
    type: "object",
    required: ["id"],
    properties: {
      id: { type: "string", example: "7d9f4b2e-..." },
    },
  },
} as const;

export const updateVariantRouteSchema = {
  tags: ["Exercises"],
  summary: "Update a variant",
  security: [{ bearerAuth: [] }],
  params: variantParamsSchema.params,
  body: {
    type: "object",
    properties: {
      label: { type: "string", minLength: 1, maxLength: 120 },
      linkedExerciseId: { type: ["string", "null"] },
    },
  },
} as const;
