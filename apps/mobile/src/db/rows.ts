import type { ExerciseDto } from "@template/contracts";

/** Accent- and case-insensitive form used by `search_text`. */
export function normalizeText(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export function nowIso(): string {
  return new Date().toISOString();
}

/**
 * RFC 4122 v4 identifier. Client entities are identified by these ids before
 * they ever reach the API, so an offline create is stable across retries.
 */
export function newId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  const random = () => Math.floor(Math.random() * 0x10000);
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const value = random() & 0x0f;
    const digit = char === "x" ? value : (value & 0x3) | 0x8;
    return digit.toString(16);
  });
}

export function nextBackoffDelayMs(attempts: number): number {
  const base = 30_000;
  const capped = Math.min(base * 2 ** Math.max(0, attempts - 1), 60 * 60_000);
  return capped;
}

export function buildExerciseSearchText(exercise: {
  name: string;
  bodyPart: string;
  equipment: string;
  target: string;
  muscleGroup: string;
  secondaryMuscles: string[];
  type: string;
}): string {
  return normalizeText(
    [
      exercise.name,
      exercise.bodyPart,
      exercise.equipment,
      exercise.target,
      exercise.muscleGroup,
      exercise.secondaryMuscles.join(" "),
      exercise.type,
    ].join(" ")
  );
}

export type ExerciseSource = "catalog" | "custom";

export interface ExerciseRow {
  id: string;
  user_id: string | null;
  source: ExerciseSource;
  name: string;
  search_text: string;
  type: string;
  body_part: string;
  equipment: string;
  target: string;
  muscle_group: string;
  secondary_muscles: string;
  instructions: string;
  instruction_steps: string;
  tracking_type: string;
  image: string | null;
  gif_url: string | null;
  attribution: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  sync_state: string;
  sync_error: string | null;
  synced_at: string | null;
  server_updated_at: string | null;
  is_favorite?: number;
}

export interface LocalExercise extends ExerciseDto {
  isFavorite: boolean;
}

export function rowToExercise(row: ExerciseRow): LocalExercise {
  return {
    id: row.id,
    source: row.source,
    name: row.name,
    type: row.type as ExerciseDto["type"],
    bodyPart: row.body_part,
    equipment: row.equipment,
    target: row.target,
    muscleGroup: row.muscle_group,
    secondaryMuscles: JSON.parse(row.secondary_muscles) as string[],
    instructions: row.instructions,
    instructionSteps: JSON.parse(row.instruction_steps) as string[],
    trackingType: row.tracking_type as ExerciseDto["trackingType"],
    image: row.image,
    gifUrl: row.gif_url,
    attribution: row.attribution,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    isFavorite: row.is_favorite === 1,
  };
}

export function parseJsonArray(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}
