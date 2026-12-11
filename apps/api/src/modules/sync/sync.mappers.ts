import type {
  ExerciseDto,
  ExerciseFavoriteDto,
  ExerciseVariantDto,
  RoutineDto,
  RoutineStatus,
  SessionDto,
  SessionStatus,
  SyncEntity,
  TemplateBlock,
  UserSettingsDto,
  WorkoutTemplateDto,
} from "@template/contracts";
import type { ExerciseDocument } from "../exercises/exercise.repository";
import { toExerciseDto } from "../exercises/exercise.mapper";
import type { ExerciseVariantDocument } from "../exercises/variant.repository";
import { toVariantDto } from "../exercises/variant.mapper";
import type { SyncDocument } from "./sync.repository";

interface WorkoutTemplateDocument extends SyncDocument {
  name: string;
  note: string | null;
  blocks: TemplateBlock[];
}

interface RoutineDocument extends SyncDocument {
  name: string;
  status: RoutineStatus;
  isCyclic: boolean;
  entries: RoutineDto["entries"];
  cursorIndex: number;
  cycleCount: number;
}

interface FavoriteDocument extends SyncDocument {
  exerciseId: string;
}

interface SessionDocument extends SyncDocument {
  templateId: string | null;
  loopId: string | null;
  loopEntryId: string | null;
  status: SessionStatus;
  startedAt: Date;
  endedAt: Date | null;
  countedInLoop: boolean;
  snapshot: unknown;
  performed: unknown[];
  notes: string | null;
  restEndsAt: Date | null;
  currentStepIndex: number;
  pendingRating: number | null;
  restDurationSec: number | null;
  restStepIndex: number | null;
  pausedMs: number;
  skippedExerciseIds: string[];
}

interface SettingsDocument extends SyncDocument {
  themeMode: UserSettingsDto["themeMode"];
  mediaBudgetMb: number;
}

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function nullableIso(value: Date | string | null): string | null {
  return value === null ? null : iso(value);
}

export function toWorkoutTemplateDto(document: SyncDocument): WorkoutTemplateDto {
  const template = document as WorkoutTemplateDocument;
  return {
    id: template._id,
    name: template.name,
    note: template.note,
    blocks: template.blocks,
    createdAt: iso(template.createdAt as Date),
    updatedAt: iso(template.updatedAt),
    deletedAt: nullableIso(template.deletedAt),
  };
}

export function toRoutineDto(document: SyncDocument): RoutineDto {
  const routine = document as RoutineDocument;
  return {
    id: routine._id,
    name: routine.name,
    status: routine.status,
    isCyclic: routine.isCyclic,
    entries: routine.entries,
    cursorIndex: routine.cursorIndex,
    cycleCount: routine.cycleCount,
    createdAt: iso(routine.createdAt as Date),
    updatedAt: iso(routine.updatedAt),
    deletedAt: nullableIso(routine.deletedAt),
  };
}

export function toFavoriteDto(document: SyncDocument): ExerciseFavoriteDto {
  const favorite = document as FavoriteDocument;
  return {
    id: favorite._id,
    exerciseId: favorite.exerciseId,
    createdAt: iso(favorite.createdAt as Date),
    updatedAt: iso(favorite.updatedAt),
    deletedAt: nullableIso(favorite.deletedAt),
  };
}

export function toSessionDto(document: SyncDocument): SessionDto {
  const session = document as SessionDocument;
  return {
    id: session._id,
    templateId: session.templateId,
    loopId: session.loopId,
    loopEntryId: session.loopEntryId,
    status: session.status,
    startedAt: iso(session.startedAt),
    endedAt: nullableIso(session.endedAt),
    countedInLoop: session.countedInLoop,
    snapshot: session.snapshot as SessionDto["snapshot"],
    performed: session.performed as SessionDto["performed"],
    notes: session.notes,
    restEndsAt: nullableIso(session.restEndsAt),
    currentStepIndex: session.currentStepIndex ?? 0,
    pendingRating: session.pendingRating ?? null,
    restDurationSec: session.restDurationSec ?? null,
    restStepIndex: session.restStepIndex ?? null,
    pausedMs: session.pausedMs ?? 0,
    skippedExerciseIds: session.skippedExerciseIds ?? [],
    createdAt: iso(session.createdAt as Date),
    updatedAt: iso(session.updatedAt),
    deletedAt: nullableIso(session.deletedAt),
  };
}

export function toSettingsDto(document: SyncDocument): UserSettingsDto {
  const settings = document as SettingsDocument;
  return {
    id: settings._id,
    themeMode: settings.themeMode,
    mediaBudgetMb: settings.mediaBudgetMb,
    createdAt: iso(settings.createdAt as Date),
    updatedAt: iso(settings.updatedAt),
  };
}

/** Client-facing payload for a stored entity. */
export function toSyncData(
  entity: SyncEntity,
  document: SyncDocument
):
  | ExerciseDto
  | ExerciseVariantDto
  | WorkoutTemplateDto
  | RoutineDto
  | ExerciseFavoriteDto
  | SessionDto
  | UserSettingsDto {
  switch (entity) {
    case "exercise":
      return toExerciseDto(document as unknown as ExerciseDocument);
    case "exerciseVariant":
      return toVariantDto(document as unknown as ExerciseVariantDocument);
    case "workoutTemplate":
      return toWorkoutTemplateDto(document);
    case "routine":
      return toRoutineDto(document);
    case "exerciseFavorite":
      return toFavoriteDto(document);
    case "session":
      return toSessionDto(document);
    case "settings":
      return toSettingsDto(document);
  }
}
