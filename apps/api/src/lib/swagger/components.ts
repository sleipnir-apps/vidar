// Reusable OpenAPI/JSON-schema fragments shared across route docs.
// Kept here so route files stay clean and all examples stay consistent.

export const EXAMPLES = {
  email: "user@example.com",
  password: "SuperSecret123",
  displayName: "Jean Dupont",
  /**
   * Illustrative tokens only — the signature is not real, so they are rejected
   * by the auth plugin. Their payloads mirror the actual claims (type, jti,
   * iat, exp) so the docs show how access and refresh tokens differ.
   */
  accessToken:
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI2NjRhMWIyYzNkNGU1ZjZhN2I4YzlkMGUiLCJlbWFpbCI6InVzZXJAZXhhbXBsZS5jb20iLCJyb2xlIjoidXNlciIsInR5cGUiOiJhY2Nlc3MiLCJpYXQiOjE3OTY1NzM3MjcsImV4cCI6MTc5NjU3NDAyN30.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c",
  refreshToken:
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI2NjRhMWIyYzNkNGU1ZjZhN2I4YzlkMGUiLCJlbWFpbCI6InVzZXJAZXhhbXBsZS5jb20iLCJyb2xlIjoidXNlciIsInR5cGUiOiJyZWZyZXNoIiwianRpIjoiYzI2M2VhYWMtZWUyNS00NmYwLTg2NzUtMTcwZjA3YzRmMDU3IiwiaWF0IjoxNzk2NTczNzI3LCJleHAiOjE4MDQzNDk3Mjd9.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c",
  userId: "664a1b2c3d4e5f6a7b8c9d0e",
  requestId: "c263eaac-ee25-46f0-8675-170f07c4f057",
} as const;

/** How the refresh token reaches the client depends on the requesting platform. */
export const CLIENT_PLATFORM_HEADER_SCHEMA = {
  type: "object",
  properties: {
    "X-Client-Platform": {
      type: "string",
      enum: ["web", "mobile", "native", "ios", "android"],
      description:
        "`mobile`/`native`/`ios`/`android` → the refresh token is returned in the JSON body. " +
        "Anything else (including no header) → it is set as the `refresh_token` httpOnly cookie and omitted from the body.",
      example: "mobile",
    },
  },
} as const;

// A user as returned by the API (no passwordHash).
export const userDtoSchema = {
  type: "object",
  required: ["id", "email", "displayName", "role", "createdAt", "updatedAt"],
  properties: {
    id: { type: "string", example: EXAMPLES.userId },
    email: { type: "string", format: "email", example: EXAMPLES.email },
    displayName: { type: "string", example: EXAMPLES.displayName },
    role: { type: "string", enum: ["user", "admin"], example: "user" },
    createdAt: { type: "string", format: "date-time", example: "2026-07-27T10:00:00.000Z" },
    updatedAt: { type: "string", format: "date-time", example: "2026-07-27T10:00:00.000Z" },
  },
} as const;

// { user, accessToken, refreshToken? } returned by register & login.
// refreshToken is only present for native clients (stored in expo-secure-store);
// web clients receive it via an httpOnly cookie instead.
export const authResponseSchema = {
  type: "object",
  required: ["user", "accessToken"],
  properties: {
    user: userDtoSchema,
    accessToken: {
      type: "string",
      description:
        "Short-lived bearer token (`JWT_ACCESS_EXPIRES`, 5 minutes by default). " +
        "Send it as `Authorization: Bearer <token>`.",
      example: EXAMPLES.accessToken,
    },
    refreshToken: {
      type: "string",
      description:
        "Native clients only (`X-Client-Platform: mobile`). Web clients do not receive it here: " +
        "the token is set as the `refresh_token` httpOnly cookie (path `/auth`) instead, so this field is absent from the body.",
      example: EXAMPLES.refreshToken,
    },
  },
} as const;

// Standard error envelope produced by the error handler.
export const apiErrorResponseSchema = {
  type: "object",
  required: ["error", "requestId"],
  properties: {
    error: {
      type: "object",
      required: ["code", "message"],
      properties: {
        code: { type: "string", example: "VALIDATION_ERROR" },
        message: { type: "string", example: "Données invalides." },
        details: {
          type: "array",
          items: {},
          example: [
            {
              path: ["email"],
              message: "Invalid email",
            },
          ],
        },
      },
    },
    requestId: { type: "string", example: EXAMPLES.requestId },
  },
} as const;

/** Shorthand for a documented error response. */
export function errorResponse(description: string) {
  return { description, ...apiErrorResponseSchema };
}

export const EXERCISE_TYPE_VALUES = [
  "à vérifier",
  "cardio",
  "équilibre",
  "étirement",
  "force",
  "mobilité",
  "puissance",
] as const;

export const TRACKING_TYPE_VALUES = [
  "weight_reps",
  "bodyweight_reps",
  "reps",
  "duration",
  "distance",
] as const;

// The Exercise shape, documented once and reused by list, detail, similar,
// sync and export. Dates are ISO-8601 strings.
export const exerciseDtoSchema = {
  type: "object",
  required: [
    "id",
    "source",
    "name",
    "type",
    "bodyPart",
    "equipment",
    "target",
    "muscleGroup",
    "secondaryMuscles",
    "instructions",
    "instructionSteps",
    "trackingType",
    "image",
    "gifUrl",
    "attribution",
    "createdAt",
    "updatedAt",
  ],
  properties: {
    id: {
      type: "string",
      description: "Catalog id (4 digits) or the client UUID of a custom exercise.",
      example: "0025",
    },
    source: {
      type: "string",
      enum: ["catalog", "custom"],
      description: "`catalog` for the shared catalog, `custom` for a user-created exercise.",
      example: "catalog",
    },
    name: { type: "string", description: "Exercise name.", example: "développé couché à la barre" },
    type: {
      type: "string",
      enum: EXERCISE_TYPE_VALUES,
      description: "Editorial exercise type.",
      example: "force",
    },
    bodyPart: {
      type: "string",
      description: "Primary body part worked by the exercise.",
      example: "poitrine",
    },
    equipment: {
      type: "string",
      description: "Normalized equipment name.",
      example: "barre",
    },
    target: {
      type: "string",
      description: "Main muscle targeted.",
      example: "pectoraux",
    },
    muscleGroup: {
      type: "string",
      description: "Normalized muscle group.",
      example: "triceps",
    },
    secondaryMuscles: {
      type: "array",
      description: "Other muscles involved, normalized.",
      items: { type: "string" },
      example: ["triceps", "épaules"],
    },
    instructions: {
      type: "string",
      description: "Free-text instructions (may be empty for custom exercises).",
      example: "Allongez-vous sur le banc, saisissez la barre…",
    },
    instructionSteps: {
      type: "array",
      description: "Ordered instructions, one step per entry.",
      items: { type: "string" },
      example: ["Saisir la barre.", "Descendre contrôlé.", "Pousser."],
    },
    trackingType: {
      type: "string",
      enum: TRACKING_TYPE_VALUES,
      description: "How sets are recorded for this exercise.",
      example: "weight_reps",
    },
    image: {
      type: ["string", "null"],
      description:
        "Relative URL of the illustration (prefix it with the API origin), or null when absent.",
      example: "/api/v1/media/images/0025-EIeI8Vf.jpg",
    },
    gifUrl: {
      type: ["string", "null"],
      description:
        "Relative URL of the animated GIF (prefix it with the API origin and send the bearer token), or null when absent.",
      example: "/api/v1/media/videos/0025-EIeI8Vf.gif",
    },
    attribution: {
      type: ["string", "null"],
      description: "Dataset attribution to display alongside the exercise.",
      example: "© Gym visual — https://gymvisual.com/",
    },
    createdAt: { type: "string", format: "date-time", example: "2024-01-01T00:00:00.000Z" },
    updatedAt: { type: "string", format: "date-time", example: "2026-12-06T10:00:00.000Z" },
  },
} as const;

export const exerciseListMetaSchema = {
  type: "object",
  required: ["page", "limit", "total", "totalPages"],
  properties: {
    page: { type: "integer", minimum: 1, example: 1 },
    limit: { type: "integer", minimum: 1, maximum: 100, example: 20 },
    total: {
      type: "integer",
      minimum: 0,
      description:
        "Number of matching exercises, duplicates included (even when hidden from `data`).",
      example: 1324,
    },
    totalPages: { type: "integer", minimum: 0, example: 67 },
  },
} as const;

export const exerciseListResponseSchema = {
  type: "object",
  required: ["data", "meta"],
  properties: {
    data: { type: "array", items: exerciseDtoSchema },
    meta: exerciseListMetaSchema,
  },
} as const;

export const exerciseFilterValueSchema = {
  type: "object",
  required: ["value", "count"],
  properties: {
    value: { type: "string", example: "poitrine" },
    count: { type: "integer", minimum: 0, example: 208 },
  },
} as const;

export const exerciseFilterValuesResponseSchema = {
  type: "object",
  required: ["bodyPart", "equipment", "target", "muscle", "type", "trackingType"],
  properties: {
    bodyPart: { type: "array", items: exerciseFilterValueSchema },
    equipment: { type: "array", items: exerciseFilterValueSchema },
    target: { type: "array", items: exerciseFilterValueSchema },
    muscle: { type: "array", items: exerciseFilterValueSchema },
    type: { type: "array", items: exerciseFilterValueSchema },
    trackingType: { type: "array", items: exerciseFilterValueSchema },
  },
} as const;

export const exerciseVariantDtoSchema = {
  type: "object",
  required: ["id", "exerciseId", "label", "linkedExerciseId", "createdAt", "updatedAt"],
  properties: {
    id: { type: "string", example: "7d9f4b2e-3c1a-4f5e-8b6d-2a9c0e1f4b7d" },
    exerciseId: {
      type: "string",
      description: "Exercise this variant belongs to.",
      example: "0025",
    },
    label: { type: "string", description: "User-facing variant name.", example: "Prise serrée" },
    linkedExerciseId: {
      type: ["string", "null"],
      description: "Optional nearby exercise suggested by the catalog.",
      example: "0002",
    },
    createdAt: { type: "string", format: "date-time", example: "2026-12-06T10:00:00.000Z" },
    updatedAt: { type: "string", format: "date-time", example: "2026-12-06T10:00:00.000Z" },
  },
} as const;
