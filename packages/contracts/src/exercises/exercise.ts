import { z } from "zod";
import { IsoDateTimeSchema, NullableIsoDateTimeSchema } from "../common/datetime";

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
  type: ExerciseTypeSchema,
  bodyPart: z.string().trim().min(1).max(MUSCLE_MAX),
  equipment: z.string().trim().min(1).max(MUSCLE_MAX),
  target: z.string().trim().min(1).max(MUSCLE_MAX),
  muscleGroup: z.string().trim().min(1).max(MUSCLE_MAX),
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

/** A catalog exercise (ownerId null) or a user-created one (ownerId = user id). */
export const ExerciseDtoSchema = z.object({
  id: z.string(),
  ownerId: z.string().nullable(),
  isCustom: z.boolean(),
  name: z.string(),
  type: ExerciseTypeSchema,
  bodyPart: z.string(),
  equipment: z.string(),
  target: z.string(),
  muscleGroup: z.string(),
  secondaryMuscles: z.array(z.string()),
  instructions: z.string(),
  instructionSteps: z.array(z.string()),
  imagePath: z.string().nullable(),
  gifPath: z.string().nullable(),
  attribution: z.string().nullable(),
  trackingType: TrackingTypeSchema,
  duplicateOf: z.string().nullable(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
  deletedAt: NullableIsoDateTimeSchema,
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
