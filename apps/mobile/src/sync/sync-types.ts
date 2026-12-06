import type { SyncAction, SyncEntity } from "@template/contracts";

export type QueueOperationStatus = "pending" | "error";

export interface QueueOperation {
  operation_id: string;
  user_id: string;
  entity_type: SyncEntity;
  entity_id: string;
  action: SyncAction;
  payload: string | null;
  updated_at: string;
  deleted_at: string | null;
  attempts: number;
  status: QueueOperationStatus;
  last_error: string | null;
  next_attempt_at: string | null;
  created_at: string;
}

export const ENTITY_TABLES: Readonly<Record<SyncEntity, string>> = {
  exercise: "exercises",
  exerciseVariant: "exercise_variants",
  workoutTemplate: "workout_templates",
  routine: "routines",
  exerciseFavorite: "exercise_favorites",
  session: "sessions",
  settings: "user_settings",
};

export interface SyncErrorView {
  operationId: string;
  entityType: SyncEntity;
  action: SyncAction;
  entityId: string;
  reason: string;
  attempts: number;
}
