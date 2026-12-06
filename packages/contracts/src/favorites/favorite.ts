import { z } from "zod";
import { IsoDateTimeSchema, NullableIsoDateTimeSchema } from "../common/datetime";

/** A favorite is a user-owned link to a catalog or custom exercise. */
export const ExerciseFavoriteDataSchema = z.object({
  exerciseId: z.string().min(1),
});
export type ExerciseFavoriteData = z.infer<typeof ExerciseFavoriteDataSchema>;

export const ExerciseFavoriteDtoSchema = z.object({
  id: z.string(),
  exerciseId: z.string(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
  deletedAt: NullableIsoDateTimeSchema,
});
export type ExerciseFavoriteDto = z.infer<typeof ExerciseFavoriteDtoSchema>;

export const ExerciseFavoriteListResponseSchema = z.object({
  data: z.array(ExerciseFavoriteDtoSchema),
});
export type ExerciseFavoriteListResponse = z.infer<typeof ExerciseFavoriteListResponseSchema>;
