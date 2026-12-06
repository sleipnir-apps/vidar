import { z } from "zod";
import { IsoDateTimeSchema } from "../common/datetime";

/** Exercise type, as used by the French catalog. */
export const ExerciseTypeSchema = z.enum([
  "à vérifier",
  "cardio",
  "équilibre",
  "étirement",
  "force",
  "mobilité",
  "puissance",
]);
export type ExerciseType = z.infer<typeof ExerciseTypeSchema>;

/** How a set is recorded in a session. Computed once at catalog import. */
export const TrackingTypeSchema = z.enum([
  "weight_reps",
  "bodyweight_reps",
  "reps",
  "duration",
  "distance",
]);
export type TrackingType = z.infer<typeof TrackingTypeSchema>;

const MUSCLE_MAX = 60;
const TEXT_MAX = 4000;

export const CustomExerciseInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  type: ExerciseTypeSchema.default("à vérifier"),
  bodyPart: z.string().trim().min(1).max(MUSCLE_MAX),
  equipment: z.string().trim().min(1).max(MUSCLE_MAX),
  target: z.string().trim().min(1).max(MUSCLE_MAX),
  /** Defaults to `target` when omitted. */
  muscleGroup: z.string().trim().min(1).max(MUSCLE_MAX).optional(),
  secondaryMuscles: z.array(z.string().trim().min(1).max(MUSCLE_MAX)).max(20).default([]),
  instructions: z.string().max(TEXT_MAX).default(""),
  instructionSteps: z.array(z.string().trim().min(1).max(1000)).max(50).default([]),
  trackingType: TrackingTypeSchema,
});
export type CustomExerciseInput = z.infer<typeof CustomExerciseInputSchema>;

/**
 * Written out instead of `.partial()`: defaults must not be re-applied when a
 * field is omitted, otherwise patching only the name would reset the muscles.
 */
export const UpdateCustomExerciseInputSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  type: ExerciseTypeSchema.optional(),
  bodyPart: z.string().trim().min(1).max(MUSCLE_MAX).optional(),
  equipment: z.string().trim().min(1).max(MUSCLE_MAX).optional(),
  target: z.string().trim().min(1).max(MUSCLE_MAX).optional(),
  muscleGroup: z.string().trim().min(1).max(MUSCLE_MAX).optional(),
  secondaryMuscles: z.array(z.string().trim().min(1).max(MUSCLE_MAX)).max(20).optional(),
  instructions: z.string().max(TEXT_MAX).optional(),
  instructionSteps: z.array(z.string().trim().min(1).max(1000)).max(50).optional(),
  trackingType: TrackingTypeSchema.optional(),
});
export type UpdateCustomExerciseInput = z.infer<typeof UpdateCustomExerciseInputSchema>;

/** Whether an exercise comes from the shared catalog or from the user. */
export const ExerciseOriginSchema = z.enum(["catalog", "custom"]);
export type ExerciseOrigin = z.infer<typeof ExerciseOriginSchema>;

/**
 * A catalog exercise (`source = "catalog"`) or a user-created one
 * (`source = "custom"`). Media fields are paths relative to the API origin.
 */
export const ExerciseDtoSchema = z.object({
  id: z.string(),
  source: ExerciseOriginSchema,
  name: z.string(),
  type: ExerciseTypeSchema,
  bodyPart: z.string(),
  equipment: z.string(),
  target: z.string(),
  muscleGroup: z.string(),
  secondaryMuscles: z.array(z.string()),
  instructions: z.string(),
  instructionSteps: z.array(z.string()),
  trackingType: TrackingTypeSchema,
  /** Relative URL of the illustration, or null when the exercise has none. */
  image: z.string().nullable(),
  /** Relative URL of the animated GIF, or null when the exercise has none. */
  gifUrl: z.string().nullable(),
  attribution: z.string().nullable(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
});
export type ExerciseDto = z.infer<typeof ExerciseDtoSchema>;

/** Zod parses query strings; treat only "true"/"1" as true (Boolean("false") is true). */
const queryBoolean = (defaultValue: boolean) =>
  z.preprocess((value) => {
    if (value === undefined) return defaultValue;
    if (typeof value === "boolean") return value;
    return value === "true" || value === "1";
  }, z.boolean());

export const ExerciseSourceSchema = z.enum(["all", "catalog", "custom"]).default("all");
export type ExerciseSource = z.infer<typeof ExerciseSourceSchema>;

export const ExerciseFiltersSchema = z.object({
  search: z.string().trim().max(120).optional(),
  bodyPart: z.string().trim().min(1).optional(),
  target: z.string().trim().min(1).optional(),
  secondaryMuscle: z.string().trim().min(1).optional(),
  /** Matches either the target or one of the secondary muscles. */
  muscle: z.string().trim().min(1).optional(),
  equipment: z.string().trim().min(1).optional(),
  type: ExerciseTypeSchema.optional(),
  trackingType: TrackingTypeSchema.optional(),
  source: ExerciseSourceSchema,
  includeDuplicates: queryBoolean(false),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});
export type ExerciseFilters = z.infer<typeof ExerciseFiltersSchema>;

export const ExerciseListResponseSchema = z.object({
  data: z.array(ExerciseDtoSchema),
  meta: z.object({
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    totalPages: z.number().int().nonnegative(),
  }),
});
export type ExerciseListResponse = z.infer<typeof ExerciseListResponseSchema>;

export const SimilarExercisesResponseSchema = z.object({
  data: z.array(ExerciseDtoSchema),
});
export type SimilarExercisesResponse = z.infer<typeof SimilarExercisesResponseSchema>;

/** A distinct value available for a filter, with the number of matching exercises. */
export const ExerciseFilterValueSchema = z.object({
  value: z.string(),
  count: z.number().int().nonnegative(),
});
export type ExerciseFilterValue = z.infer<typeof ExerciseFilterValueSchema>;

/**
 * Everything the filter screen needs: the distinct values of every facet and
 * how many exercises use them. Counts ignore the other selected filters.
 */
export const ExerciseFilterValuesResponseSchema = z.object({
  bodyPart: z.array(ExerciseFilterValueSchema),
  equipment: z.array(ExerciseFilterValueSchema),
  target: z.array(ExerciseFilterValueSchema),
  muscle: z.array(ExerciseFilterValueSchema),
  type: z.array(ExerciseFilterValueSchema),
  trackingType: z.array(ExerciseFilterValueSchema),
});
export type ExerciseFilterValuesResponse = z.infer<typeof ExerciseFilterValuesResponseSchema>;
