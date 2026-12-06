import { z } from "zod";
import { IsoDateTimeSchema, NullableIsoDateTimeSchema } from "../common/datetime";
import { CustomExerciseInputSchema } from "../exercises/exercise";
import { CreateExerciseVariantInputSchema } from "../exercises/variant";
import { ExerciseFavoriteDataSchema } from "../favorites/favorite";
import { RoutineDataBaseSchema, validateRoutine } from "../routines/routine";
import { SessionDataBaseSchema, validateSession } from "../sessions/session";
import { WorkoutTemplateDataSchema } from "../templates/workout-template";

/** Every user-owned entity that travels through the sync endpoints. */
export const SyncEntitySchema = z.enum([
  "exercise",
  "exerciseVariant",
  "workoutTemplate",
  "routine",
  "exerciseFavorite",
  "session",
]);
export type SyncEntity = z.infer<typeof SyncEntitySchema>;

export const ExerciseSyncDataSchema = CustomExerciseInputSchema.extend({
  createdAt: IsoDateTimeSchema,
});
export type ExerciseSyncData = z.infer<typeof ExerciseSyncDataSchema>;

export const ExerciseVariantSyncDataSchema = CreateExerciseVariantInputSchema.extend({
  exerciseId: z.string().min(1),
  createdAt: IsoDateTimeSchema,
});
export type ExerciseVariantSyncData = z.infer<typeof ExerciseVariantSyncDataSchema>;

export const WorkoutTemplateSyncDataSchema = WorkoutTemplateDataSchema.extend({
  createdAt: IsoDateTimeSchema,
});
export type WorkoutTemplateSyncData = z.infer<typeof WorkoutTemplateSyncDataSchema>;

export const RoutineSyncDataSchema = RoutineDataBaseSchema.extend({
  createdAt: IsoDateTimeSchema,
}).superRefine(validateRoutine);
export type RoutineSyncData = z.infer<typeof RoutineSyncDataSchema>;

export const ExerciseFavoriteSyncDataSchema = ExerciseFavoriteDataSchema.extend({
  createdAt: IsoDateTimeSchema,
});
export type ExerciseFavoriteSyncData = z.infer<typeof ExerciseFavoriteSyncDataSchema>;

export const SessionSyncDataSchema = SessionDataBaseSchema.extend({
  createdAt: IsoDateTimeSchema,
}).superRefine(validateSession);
export type SessionSyncData = z.infer<typeof SessionSyncDataSchema>;

const operationBase = {
  op: z.literal("upsert"),
  id: z.string().min(1).max(100),
  updatedAt: IsoDateTimeSchema,
  deletedAt: NullableIsoDateTimeSchema.default(null),
} as const;

export const SyncOperationSchema = z.discriminatedUnion("entity", [
  z.object({ entity: z.literal("exercise"), ...operationBase, data: ExerciseSyncDataSchema }),
  z.object({
    entity: z.literal("exerciseVariant"),
    ...operationBase,
    data: ExerciseVariantSyncDataSchema,
  }),
  z.object({
    entity: z.literal("workoutTemplate"),
    ...operationBase,
    data: WorkoutTemplateSyncDataSchema,
  }),
  z.object({ entity: z.literal("routine"), ...operationBase, data: RoutineSyncDataSchema }),
  z.object({
    entity: z.literal("exerciseFavorite"),
    ...operationBase,
    data: ExerciseFavoriteSyncDataSchema,
  }),
  z.object({ entity: z.literal("session"), ...operationBase, data: SessionSyncDataSchema }),
]);
export type SyncOperation = z.infer<typeof SyncOperationSchema>;

export const SyncPushInputSchema = z.object({
  clientId: z.string().trim().min(1).max(100),
  operations: z.array(SyncOperationSchema).min(1).max(100),
});
export type SyncPushInput = z.infer<typeof SyncPushInputSchema>;

export const SyncOperationStatusSchema = z.enum(["applied", "stale", "rejected"]);
export type SyncOperationStatus = z.infer<typeof SyncOperationStatusSchema>;

export const SyncOperationResultSchema = z.object({
  entity: SyncEntitySchema,
  id: z.string(),
  status: SyncOperationStatusSchema,
  serverUpdatedAt: IsoDateTimeSchema.optional(),
  message: z.string().optional(),
  /** Present for `stale`: the version the server kept. */
  current: z.unknown().optional(),
});
export type SyncOperationResult = z.infer<typeof SyncOperationResultSchema>;

export const SyncPushResponseSchema = z.object({
  results: z.array(SyncOperationResultSchema),
  serverTime: IsoDateTimeSchema,
});
export type SyncPushResponse = z.infer<typeof SyncPushResponseSchema>;

export const SyncPullQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().positive().max(1000).default(500),
});
export type SyncPullQuery = z.infer<typeof SyncPullQuerySchema>;

export const SyncChangeSchema = z.object({
  entity: SyncEntitySchema,
  id: z.string(),
  data: z.unknown(),
  serverUpdatedAt: IsoDateTimeSchema,
});
export type SyncChange = z.infer<typeof SyncChangeSchema>;

export const SyncPullResponseSchema = z.object({
  changes: z.array(SyncChangeSchema),
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
});
export type SyncPullResponse = z.infer<typeof SyncPullResponseSchema>;
