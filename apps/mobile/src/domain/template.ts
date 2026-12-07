import type {
  TemplateBlock,
  TemplateItem,
  TemplateSet,
  TrackingType,
  WorkoutTemplateData,
} from "@template/contracts";

import { newId } from "@/db/rows";

/** Rests proposed as quick presets, in seconds. */
export const REST_PRESETS_SEC = [30, 60, 90, 120, 180] as const;

/**
 * Default target values for a freshly added exercise. No history exists yet,
 * so the values are deliberately conservative and easy to overwrite:
 * - weight + reps: 10 reps, weight left empty (the user knows their load);
 * - bodyweight + reps: 10 reps, no added/assisted weight;
 * - reps: 10 reps;
 * - duration: 60 s;
 * - distance: 1000 m.
 */
function defaultTargets(trackingType: TrackingType): TemplateSet["target"] {
  switch (trackingType) {
    case "weight_reps":
      return { reps: 10, weightKg: null, durationSec: null, distanceM: null };
    case "bodyweight_reps":
    case "reps":
      return { reps: 10, weightKg: null, durationSec: null, distanceM: null };
    case "duration":
      return { reps: null, weightKg: null, durationSec: 60, distanceM: null };
    case "distance":
      return { reps: null, weightKg: null, durationSec: null, distanceM: 1000 };
  }
}

/** Three work sets, which is the documented pre-fill for a new exercise. */
export function createDefaultSets(trackingType: TrackingType): TemplateSet[] {
  return Array.from({ length: 3 }, () => ({
    id: newId(),
    kind: "work" as const,
    restSec: null,
    target: defaultTargets(trackingType),
  }));
}

export function createTemplateItem(exercise: {
  id: string;
  trackingType: TrackingType;
}): TemplateItem {
  return {
    id: newId(),
    exerciseId: exercise.id,
    note: null,
    restSec: null,
    fallbackVariantId: null,
    sets: createDefaultSets(exercise.trackingType),
  };
}

export function createSingleBlock(item: TemplateItem): TemplateBlock {
  return { id: newId(), kind: "single", rounds: 1, restAfterBlockSec: 0, items: [item] };
}

export function countTemplateExercises(blocks: TemplateBlock[]): number {
  return blocks.reduce((total, block) => total + block.items.length, 0);
}

/**
 * Coarse estimate used on the training list: per set, 40 s of effort plus the
 * planned rest. Rounds multiply superset/circuit blocks.
 */
export function estimateTemplateDurationSec(blocks: TemplateBlock[]): number {
  let total = 0;
  for (const block of blocks) {
    const rounds = block.kind === "single" ? 1 : block.rounds;
    for (let round = 0; round < rounds; round += 1) {
      for (const item of block.items) {
        for (const set of item.sets) {
          total += 40 + (set.restSec ?? item.restSec ?? 90);
        }
      }
      total += block.restAfterBlockSec;
    }
  }
  return total;
}

/**
 * Deep copy with brand-new identifiers everywhere, so a duplicate shares no
 * object or id with its source. Used by "Dupliquer".
 */
export function cloneTemplateData(
  data: WorkoutTemplateData,
  nameSuffix: string
): WorkoutTemplateData {
  return {
    name: `${data.name}${nameSuffix}`.slice(0, 120),
    note: data.note,
    blocks: data.blocks.map((block) => ({
      ...block,
      id: newId(),
      items: block.items.map((item) => ({
        ...item,
        id: newId(),
        sets: item.sets.map((set) => ({ ...set, id: newId(), target: { ...set.target } })),
      })),
    })),
  };
}

export type TemplateErrorCode =
  | "nameRequired"
  | "blocksRequired"
  | "singleShape"
  | "supersetShape"
  | "circuitShape"
  | "setsRequired"
  | "setTargetRequired";

export interface TemplateValidation {
  valid: boolean;
  nameError: TemplateErrorCode | null;
  general: TemplateErrorCode[];
  blockErrors: Record<string, TemplateErrorCode>;
  itemErrors: Record<string, TemplateErrorCode>;
  setErrors: Record<string, TemplateErrorCode>;
}

function hasTargetValue(set: TemplateSet): boolean {
  const { reps, weightKg, durationSec, distanceM } = set.target;
  return (
    (reps !== null && reps > 0) ||
    (weightKg !== null && weightKg !== 0) ||
    (durationSec !== null && durationSec > 0) ||
    (distanceM !== null && distanceM > 0)
  );
}

/** Validation shared by the editor and the repository. Codes are mapped to French labels. */
export function validateTemplateDraft(data: WorkoutTemplateData): TemplateValidation {
  const result: TemplateValidation = {
    valid: true,
    nameError: null,
    general: [],
    blockErrors: {},
    itemErrors: {},
    setErrors: {},
  };

  if (data.name.trim().length === 0) {
    result.nameError = "nameRequired";
  }
  if (data.blocks.length === 0) {
    result.general.push("blocksRequired");
  }

  for (const block of data.blocks) {
    if (block.kind === "single" && (block.items.length !== 1 || block.rounds !== 1)) {
      result.blockErrors[block.id] = "singleShape";
    }
    if (block.kind === "superset" && block.items.length < 2) {
      result.blockErrors[block.id] = "supersetShape";
    }
    if (block.kind === "circuit" && block.items.length < 3) {
      result.blockErrors[block.id] = "circuitShape";
    }
    for (const item of block.items) {
      if (item.sets.length === 0) {
        result.itemErrors[item.id] = "setsRequired";
      }
      for (const set of item.sets) {
        if (set.kind === "work" && !hasTargetValue(set)) {
          result.setErrors[set.id] = "setTargetRequired";
        }
      }
    }
  }

  result.valid =
    result.nameError === null &&
    result.general.length === 0 &&
    Object.keys(result.blockErrors).length === 0 &&
    Object.keys(result.itemErrors).length === 0 &&
    Object.keys(result.setErrors).length === 0;
  return result;
}
