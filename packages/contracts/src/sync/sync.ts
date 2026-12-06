import { z } from "zod";
import { IsoDateTimeSchema, NullableIsoDateTimeSchema } from "../common/datetime";
import { CustomExerciseInputSchema } from "../exercises/exercise";
import { CreateExerciseVariantInputSchema } from "../exercises/variant";
import { ExerciseFavoriteDataSchema } from "../favorites/favorite";
import { RoutineDataBaseSchema, validateRoutine } from "../routines/routine";
import { SessionDataBaseSchema, validateSession } from "../sessions/session";
import { UserSettingsDataSchema } from "../settings/user-settings";
import { WorkoutTemplateDataSchema } from "../templates/workout-template";

/** Every user-owned entity that travels through the sync endpoints. */
export const SyncEntitySchema = z.enum([
  "exercise",
  "exerciseVariant",
  "workoutTemplate",
  "routine",
  "exerciseFavorite",
  "session",
  "settings",
]);
export type SyncEntity = z.infer<typeof SyncEntitySchema>;

/** What the client did to the entity. Deletes are soft deletes (tombstones). */
export const SyncActionSchema = z.enum(["create", "update", "delete"]);
export type SyncAction = z.infer<typeof SyncActionSchema>;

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

export const UserSettingsSyncDataSchema = UserSettingsDataSchema.extend({
  createdAt: IsoDateTimeSchema,
});
export type UserSettingsSyncData = z.infer<typeof UserSettingsSyncDataSchema>;

const operationBase = {
  /** Client-generated UUID; replaying it is a no-op (idempotence key). */
  operationId: z.string().trim().min(1).max(100),
  /** Client-generated UUID of the entity (catalog ids are never synced). */
  entityId: z.string().trim().min(1).max(100),
  action: SyncActionSchema,
  /** Client clock, used for last-write-wins. */
  updatedAt: IsoDateTimeSchema,
  /** Soft-delete timestamp; required in practice for `action: "delete"`. */
  deletedAt: NullableIsoDateTimeSchema.default(null),
} as const;

/**
 * One offline operation. `payload` carries the full entity (all fields except
 * id and server timestamps); it may be null for a delete.
 */
export const SyncOperationSchema = z.discriminatedUnion("entityType", [
  z.object({
    entityType: z.literal("exercise"),
    ...operationBase,
    payload: ExerciseSyncDataSchema.nullable(),
  }),
  z.object({
    entityType: z.literal("exerciseVariant"),
    ...operationBase,
    payload: ExerciseVariantSyncDataSchema.nullable(),
  }),
  z.object({
    entityType: z.literal("workoutTemplate"),
    ...operationBase,
    payload: WorkoutTemplateSyncDataSchema.nullable(),
  }),
  z.object({
    entityType: z.literal("routine"),
    ...operationBase,
    payload: RoutineSyncDataSchema.nullable(),
  }),
  z.object({
    entityType: z.literal("exerciseFavorite"),
    ...operationBase,
    payload: ExerciseFavoriteSyncDataSchema.nullable(),
  }),
  z.object({
    entityType: z.literal("session"),
    ...operationBase,
    payload: SessionSyncDataSchema.nullable(),
  }),
  z.object({
    entityType: z.literal("settings"),
    ...operationBase,
    payload: UserSettingsSyncDataSchema.nullable(),
  }),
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
  operationId: z.string(),
  entityType: SyncEntitySchema,
  entityId: z.string(),
  status: SyncOperationStatusSchema,
  serverUpdatedAt: IsoDateTimeSchema.optional(),
  /** Why the operation was rejected or stale. */
  reason: z.string().optional(),
  /** Present for `stale`: the version the server kept. */
  current: z.unknown().optional(),
});
export type SyncOperationResult = z.infer<typeof SyncOperationResultSchema>;

export const SyncPushResponseSchema = z.object({
  /** One result per input operation, in input order. */
  results: z.array(SyncOperationResultSchema),
  /**
   * Cursor positioned after this batch. Pulling from it returns only changes
   * made after the push (including entities not written by this batch).
   */
  cursor: z.string(),
  serverTime: IsoDateTimeSchema,
});
export type SyncPushResponse = z.infer<typeof SyncPushResponseSchema>;

export const SyncPullQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().positive().max(1000).default(500),
});
export type SyncPullQuery = z.infer<typeof SyncPullQuerySchema>;

export const SyncChangeSchema = z.object({
  id: z.string(),
  data: z.unknown(),
  /** Non-null for a tombstone: the entity was deleted on another device. */
  deletedAt: NullableIsoDateTimeSchema,
  serverUpdatedAt: IsoDateTimeSchema,
});
export type SyncChange = z.infer<typeof SyncChangeSchema>;

const changeList = z.array(SyncChangeSchema);

export const SyncPullResponseSchema = z.object({
  /** Changes grouped by entity type; every key is always present. */
  changes: z.object({
    exercise: changeList,
    exerciseVariant: changeList,
    workoutTemplate: changeList,
    routine: changeList,
    exerciseFavorite: changeList,
    session: changeList,
    settings: changeList,
  }),
  nextCursor: z.string().nullable(),
  hasMore: z.boolean(),
  limit: z.number().int().positive(),
});
export type SyncPullResponse = z.infer<typeof SyncPullResponseSchema>;
