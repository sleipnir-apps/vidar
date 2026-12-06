import { z } from "zod";
import { IsoDateTimeSchema, NullableIsoDateTimeSchema } from "../common/datetime";

/**
 * A user-defined alternative for an exercise (e.g. "prise serrée"),
 * optionally linked to a nearby exercise suggested by the catalog.
 */
export const CreateExerciseVariantInputSchema = z.object({
  linkedExerciseId: z.string().min(1).nullable().default(null),
  label: z.string().trim().min(1).max(120),
});
export type CreateExerciseVariantInput = z.infer<typeof CreateExerciseVariantInputSchema>;

export const UpdateExerciseVariantInputSchema = z.object({
  linkedExerciseId: z.string().min(1).nullable().optional(),
  label: z.string().trim().min(1).max(120).optional(),
});
export type UpdateExerciseVariantInput = z.infer<typeof UpdateExerciseVariantInputSchema>;

export const ExerciseVariantDtoSchema = z.object({
  id: z.string(),
  exerciseId: z.string(),
  linkedExerciseId: z.string().nullable(),
  label: z.string(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
  deletedAt: NullableIsoDateTimeSchema,
});
export type ExerciseVariantDto = z.infer<typeof ExerciseVariantDtoSchema>;

export const ExerciseVariantListResponseSchema = z.object({
  data: z.array(ExerciseVariantDtoSchema),
});
export type ExerciseVariantListResponse = z.infer<typeof ExerciseVariantListResponseSchema>;
