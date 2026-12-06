import type { ExerciseType, TrackingType } from "@template/contracts";
import type {
  CatalogCorrection,
  NormalizedCatalogExercise,
  RawCatalogExercise,
} from "./catalog.types";

/**
 * Normalization approved in PLAN.md §7.3.
 * Two levels: morphological (case, accents, plurals) and explicit editorial
 * merges for values that mean the same thing in the dataset.
 */

/** Lowercase, accent-free, punctuation-free key used for search and lookups. */
export function normalizeText(value: string): string {
  return value
    .replace(/œ/gi, "oe")
    .replace(/æ/gi, "ae")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Groups variants of the same movement: drops parentheticals, "v. 2" and
 * the word "variante". Used for display grouping, never for equality.
 */
export function baseNameKey(value: string): string {
  const key = normalizeText(
    value
      .replace(/\([^)]*\)/g, " ")
      .replace(/\bv\.?\s?\d+\b/gi, " ")
      .replace(/\bvariantes?\b/gi, " ")
  );
  return key.length > 0 ? key : normalizeText(value);
}

function buildLookup(
  entries: ReadonlyArray<readonly [string, string]>
): ReadonlyMap<string, string> {
  return new Map(entries.map(([raw, canonical]) => [normalizeText(raw), canonical]));
}

const EQUIPMENT_LOOKUP = buildLookup([
  ["bande élastique", "élastique"],
  ["barre olympique", "barre"],
  ["SkiErg", "ski erg"],
]);

const MUSCLE_GROUP_LOOKUP = buildLookup([
  ["trapèze", "trapèzes"],
  ["sangle abdominale", "abdominaux"],
  ["soléaire", "mollets"],
  ["deltoïdes", "épaules"],
  ["grand dorsal", "dorsaux"],
  ["haut du dos", "dorsaux"],
  ["fléchisseurs du poignet", "avant-bras"],
  ["extenseurs du poignet", "avant-bras"],
  ["poignets", "avant-bras"],
]);

const SECONDARY_MUSCLE_LOOKUP = buildLookup([
  ["trapèze", "trapèzes"],
  ["sangle abdominale", "abdominaux"],
  ["bas des abdominaux", "abdominaux"],
  ["dos", "dorsaux"],
  ["grand dorsal", "dorsaux"],
  ["haut des pectoraux", "poitrine"],
  ["intérieur des cuisses", "adducteurs"],
  ["muscles de la préhension", "avant-bras"],
  ["stabilisateurs de cheville", "chevilles"],
  ["fléchisseurs du poignet", "avant-bras"],
  ["extenseurs du poignet", "avant-bras"],
  ["poignets", "avant-bras"],
  ["soléaire", "mollets"],
]);

export function normalizeEquipment(raw: string): string {
  return EQUIPMENT_LOOKUP.get(normalizeText(raw)) ?? raw.trim();
}

export function normalizeMuscleGroup(raw: string): string {
  return MUSCLE_GROUP_LOOKUP.get(normalizeText(raw)) ?? raw.trim();
}

export function normalizeSecondaryMuscles(raw: string[]): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const muscle of raw) {
    const canonical = SECONDARY_MUSCLE_LOOKUP.get(normalizeText(muscle)) ?? muscle.trim();
    if (canonical.length > 0 && !seen.has(canonical)) {
      seen.add(canonical);
      result.push(canonical);
    }
  }
  return result;
}

const DURATION_TYPES = new Set<ExerciseType>(["cardio", "étirement", "mobilité", "équilibre"]);

/** Known bad detections, corrected at import (see DECISIONS.md D-030). */
const TRACKING_TYPE_CORRECTIONS: Readonly<Record<string, TrackingType>> = {
  "3318": "duration",
  "3672": "duration",
};

export function computeTrackingType(type: ExerciseType, equipment: string): TrackingType {
  if (DURATION_TYPES.has(type)) return "duration";
  if (normalizeText(equipment) === "poids du corps") return "bodyweight_reps";
  return "weight_reps";
}

/** Exact duplicate pairs found in the dataset: duplicate id → canonical id. */
const DUPLICATE_OF: Readonly<Record<string, string>> = {
  "1371": "0088",
  "1628": "0454",
  "0577": "0576",
  "0656": "0655",
  "2736": "0673",
  "1766": "0697",
  "1394": "0763",
};

export function computeSourceHash(exercise: NormalizedCatalogExercise): string {
  const payload = {
    id: exercise.id,
    name: exercise.name,
    type: exercise.type,
    bodyPart: exercise.bodyPart,
    equipment: exercise.equipment,
    equipmentRaw: exercise.equipmentRaw,
    target: exercise.target,
    muscleGroup: exercise.muscleGroup,
    muscleGroupRaw: exercise.muscleGroupRaw,
    secondaryMuscles: exercise.secondaryMuscles,
    secondaryMusclesRaw: exercise.secondaryMusclesRaw,
    instructions: exercise.instructions,
    instructionSteps: exercise.instructionSteps,
    imagePath: exercise.imagePath,
    gifPath: exercise.gifPath,
    attribution: exercise.attribution,
    trackingType: exercise.trackingType,
    duplicateOf: exercise.duplicateOf,
    locked: exercise.locked,
  };
  return new Bun.CryptoHasher("sha256").update(JSON.stringify(payload)).digest("hex");
}

export function normalizeCatalogExercise(raw: RawCatalogExercise): NormalizedCatalogExercise {
  const equipment = normalizeEquipment(raw.equipment);
  const muscleGroup = normalizeMuscleGroup(raw.muscleGroup);
  const secondaryMuscles = normalizeSecondaryMuscles(raw.secondaryMuscles);
  const trackingType =
    TRACKING_TYPE_CORRECTIONS[raw.id] ?? computeTrackingType(raw.type, equipment);

  const normalized: NormalizedCatalogExercise = {
    id: raw.id,
    name: raw.name.trim(),
    nameNormalized: normalizeText(raw.name),
    baseNameNormalized: baseNameKey(raw.name),
    type: raw.type,
    bodyPart: raw.bodyPart.trim(),
    equipment,
    equipmentRaw: raw.equipment.trim(),
    target: raw.target.trim(),
    muscleGroup,
    muscleGroupRaw: raw.muscleGroup.trim(),
    secondaryMuscles,
    secondaryMusclesRaw: raw.secondaryMuscles.map((muscle) => muscle.trim()),
    instructions: raw.instructions,
    instructionSteps: raw.instructionSteps,
    imagePath: raw.imagePath,
    gifPath: raw.gifPath,
    attribution: raw.attribution,
    trackingType,
    duplicateOf: DUPLICATE_OF[raw.id] ?? null,
    locked: false,
    sourceHash: "",
  };
  normalized.sourceHash = computeSourceHash(normalized);
  return normalized;
}

/** Applies a manual correction from catalog.corrections.json, then rehashes. */
export function applyCatalogCorrection(
  exercise: NormalizedCatalogExercise,
  correction: CatalogCorrection
): NormalizedCatalogExercise {
  const updated: NormalizedCatalogExercise = { ...exercise };

  if (correction.name !== undefined) {
    updated.name = correction.name.trim();
    updated.nameNormalized = normalizeText(updated.name);
    updated.baseNameNormalized = baseNameKey(updated.name);
  }
  if (correction.type !== undefined) updated.type = correction.type;
  if (correction.bodyPart !== undefined) updated.bodyPart = correction.bodyPart.trim();
  if (correction.equipment !== undefined) updated.equipment = correction.equipment.trim();
  if (correction.target !== undefined) updated.target = correction.target.trim();
  if (correction.muscleGroup !== undefined) updated.muscleGroup = correction.muscleGroup.trim();
  if (correction.secondaryMuscles !== undefined) {
    updated.secondaryMuscles = [
      ...new Set(correction.secondaryMuscles.map((muscle) => muscle.trim())),
    ];
  }
  if (correction.trackingType !== undefined) updated.trackingType = correction.trackingType;
  if (correction.duplicateOf !== undefined) updated.duplicateOf = correction.duplicateOf;
  if (correction.locked !== undefined) updated.locked = correction.locked;

  updated.sourceHash = computeSourceHash(updated);
  return updated;
}
