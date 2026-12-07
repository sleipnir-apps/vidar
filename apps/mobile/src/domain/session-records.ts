import type {
  PerformedSegment,
  PerformedSet,
  TemplateItem,
  TemplateSet,
  TrackingType,
} from "@template/contracts";

import type { PlanStep } from "./session-plan";

/** One performed set joined with the session it belongs to. */
export interface PastSet {
  sessionId: string;
  startedAt: string;
  exerciseId: string;
  /** Position of the set inside its planned exercise. */
  setIndex: number;
  kind: PerformedSet["kind"];
  segments: PerformedSegment[];
  feeling: number | null;
  rpe: number | null;
}

export interface SessionTotals {
  exerciseCount: number;
  workSetCount: number;
  volumeKg: number;
}

function isCounted(set: { kind: PerformedSet["kind"] }): boolean {
  return set.kind === "work";
}

/** Weight × reps across the work sets of a weight+reps exercise. */
export function setVolumeKg(segments: PerformedSegment[]): number {
  return segments.reduce((total, segment) => {
    if (segment.weightKg === null || segment.reps === null) return total;
    return total + Math.max(0, segment.weightKg) * segment.reps;
  }, 0);
}

export function exerciseVolumeKg(sets: CountedSet[], trackingType: TrackingType): number {
  if (trackingType !== "weight_reps") return 0;
  return sets.filter(isCounted).reduce((total, set) => total + setVolumeKg(set.segments), 0);
}

/**
 * Epley estimate. Only meaningful for 1–12 reps and a positive load; anything
 * else is not a record.
 */
export function estimateOneRm(weightKg: number | null, reps: number | null): number | null {
  if (weightKg === null || reps === null) return null;
  if (weightKg <= 0 || reps < 1 || reps > 12) return null;
  return weightKg * (1 + reps / 30);
}

export interface BestSet {
  value: number;
  reps: number | null;
  weightKg: number | null;
  durationSec: number | null;
  distanceM: number | null;
}

/** Minimal shape needed to rank sets, so queried history rows can be compared too. */
export type CountedSet = Pick<PerformedSet, "kind" | "segments">;

/** The best work set for an exercise, according to its tracking type. */
export function bestWorkSet(sets: CountedSet[], trackingType: TrackingType): BestSet | null {
  const work = sets.filter(isCounted);
  if (work.length === 0) return null;

  let best: BestSet | null = null;
  for (const set of work) {
    for (const segment of set.segments) {
      const candidate: BestSet = {
        value: 0,
        reps: segment.reps,
        weightKg: segment.weightKg,
        durationSec: segment.durationSec,
        distanceM: segment.distanceM,
      };
      switch (trackingType) {
        case "weight_reps":
          candidate.value = (segment.weightKg ?? 0) * (segment.reps ?? 0);
          break;
        case "bodyweight_reps":
        case "reps":
          candidate.value = segment.reps ?? 0;
          break;
        case "duration":
          candidate.value = segment.durationSec ?? 0;
          break;
        case "distance":
          candidate.value = segment.distanceM ?? 0;
          break;
      }
      if (!best || candidate.value > best.value) best = candidate;
    }
  }
  return best;
}

export interface RecordEntry {
  value: number;
  reps: number | null;
  weightKg: number | null;
  sessionId: string;
  startedAt: string;
  variantId: string | null;
}

export interface ExerciseRecords {
  maxWeightKg: RecordEntry | null;
  maxReps: RecordEntry | null;
  maxRepsAtWeight: RecordEntry[];
  bestOneRm: RecordEntry | null;
  maxSessionVolume: RecordEntry | null;
  maxDurationSec: RecordEntry | null;
  maxDistanceM: RecordEntry | null;
  /** Same records restricted to one variant, when a variant is recorded. */
  byVariant: Record<string, ExerciseRecords>;
}

const EMPTY_RECORDS: ExerciseRecords = {
  maxWeightKg: null,
  maxReps: null,
  maxRepsAtWeight: [],
  bestOneRm: null,
  maxSessionVolume: null,
  maxDurationSec: null,
  maxDistanceM: null,
  byVariant: {},
};

function better(candidate: RecordEntry | null, current: RecordEntry | null): RecordEntry | null {
  if (!candidate) return current;
  if (!current) return candidate;
  return candidate.value > current.value ? candidate : current;
}

function variantOf(segment: PerformedSegment): string | null {
  return segment.variantId;
}

/**
 * Recomputes every record for one exercise from finished sessions. Nothing is
 * stored: a corrected or deleted session simply yields different records.
 */
export function computeRecords(sets: PastSet[], trackingType: TrackingType): ExerciseRecords {
  const result: ExerciseRecords = { ...EMPTY_RECORDS, byVariant: {} };

  for (const set of sets) {
    if (!isCounted(set)) continue;
    for (const segment of set.segments) {
      const variant = variantOf(segment);
      const targets = [result, ...(variant ? [variantRecords(result, variant)] : [])];
      const weight = segment.weightKg;
      const reps = segment.reps;

      for (const target of targets) {
        if (trackingType === "weight_reps" && weight !== null && reps !== null && reps >= 1) {
          target.maxWeightKg = better(
            {
              value: weight,
              reps,
              weightKg: weight,
              sessionId: set.sessionId,
              startedAt: set.startedAt,
              variantId: variant,
            },
            target.maxWeightKg
          );
          const oneRm = estimateOneRm(weight, reps);
          if (oneRm !== null) {
            target.bestOneRm = better(
              {
                value: oneRm,
                reps,
                weightKg: weight,
                sessionId: set.sessionId,
                startedAt: set.startedAt,
                variantId: variant,
              },
              target.bestOneRm
            );
          }
        }
        if (
          (trackingType === "weight_reps" ||
            trackingType === "bodyweight_reps" ||
            trackingType === "reps") &&
          reps !== null
        ) {
          target.maxReps = better(
            {
              value: reps,
              reps,
              weightKg: weight,
              sessionId: set.sessionId,
              startedAt: set.startedAt,
              variantId: variant,
            },
            target.maxReps
          );
        }
        if (trackingType === "duration" && segment.durationSec !== null) {
          target.maxDurationSec = better(
            {
              value: segment.durationSec,
              reps: null,
              weightKg: null,
              sessionId: set.sessionId,
              startedAt: set.startedAt,
              variantId: variant,
            },
            target.maxDurationSec
          );
        }
        if (trackingType === "distance" && segment.distanceM !== null) {
          target.maxDistanceM = better(
            {
              value: segment.distanceM,
              reps: null,
              weightKg: null,
              sessionId: set.sessionId,
              startedAt: set.startedAt,
              variantId: variant,
            },
            target.maxDistanceM
          );
        }
      }
    }
  }

  // Max reps at one given weight: keep the best rep count per weight and variant.
  const perWeight = new Map<string, RecordEntry>();
  for (const set of sets) {
    if (!isCounted(set)) continue;
    for (const segment of set.segments) {
      if (segment.weightKg === null || segment.reps === null) continue;
      const entry: RecordEntry = {
        value: segment.reps,
        reps: segment.reps,
        weightKg: segment.weightKg,
        sessionId: set.sessionId,
        startedAt: set.startedAt,
        variantId: segment.variantId,
      };
      const key = `${segment.variantId ?? ""}|${segment.weightKg}`;
      const current = perWeight.get(key);
      if (!current || entry.value > current.value) perWeight.set(key, entry);
    }
  }
  const byWeight = [...perWeight.values()].sort((a, b) => (b.weightKg ?? 0) - (a.weightKg ?? 0));
  result.maxRepsAtWeight = byWeight;
  for (const variantId of Object.keys(result.byVariant)) {
    variantRecords(result, variantId).maxRepsAtWeight = byWeight.filter(
      (entry) => entry.variantId === variantId
    );
  }

  // Volume is per session (and per variant), not per set.
  const volumeBySession = new Map<string, RecordEntry>();
  const volumeByVariant = new Map<string, Map<string, RecordEntry>>();
  for (const set of sets) {
    if (!isCounted(set)) continue;
    for (const segment of set.segments) {
      const volume = setVolumeKg([segment]);
      if (volume === 0) continue;

      const globalEntry = volumeBySession.get(set.sessionId);
      if (globalEntry) globalEntry.value += volume;
      else
        volumeBySession.set(set.sessionId, {
          value: volume,
          reps: null,
          weightKg: null,
          sessionId: set.sessionId,
          startedAt: set.startedAt,
          variantId: null,
        });

      if (!segment.variantId) continue;
      let perSession = volumeByVariant.get(segment.variantId);
      if (!perSession) {
        perSession = new Map();
        volumeByVariant.set(segment.variantId, perSession);
      }
      const variantEntry = perSession.get(set.sessionId);
      if (variantEntry) variantEntry.value += volume;
      else
        perSession.set(set.sessionId, {
          value: volume,
          reps: null,
          weightKg: null,
          sessionId: set.sessionId,
          startedAt: set.startedAt,
          variantId: segment.variantId,
        });
    }
  }
  for (const entry of volumeBySession.values()) {
    result.maxSessionVolume = better(entry, result.maxSessionVolume);
  }
  for (const [variantId, perSession] of volumeByVariant) {
    const target = variantRecords(result, variantId);
    for (const entry of perSession.values()) {
      target.maxSessionVolume = better(entry, target.maxSessionVolume);
    }
  }

  return result;
}

function variantRecords(records: ExerciseRecords, variantId: string): ExerciseRecords {
  const existing = records.byVariant[variantId];
  if (existing) return existing;
  const created: ExerciseRecords = { ...EMPTY_RECORDS, byVariant: {} };
  records.byVariant[variantId] = created;
  return created;
}

/** True when the finished session owns at least one record, globally. */
export function hasNewRecords(
  current: PastSet[],
  previous: PastSet[],
  trackingType: TrackingType
): boolean {
  const currentIds = new Set(current.map((set) => set.sessionId));
  const before = computeRecords(previous, trackingType);
  const after = computeRecords([...previous, ...current], trackingType);
  for (const key of [
    "maxWeightKg",
    "maxReps",
    "bestOneRm",
    "maxSessionVolume",
    "maxDurationSec",
    "maxDistanceM",
  ] as const) {
    const entry = after[key];
    if (entry && currentIds.has(entry.sessionId)) {
      const previousValue = before[key]?.value ?? -Infinity;
      if (entry.value > previousValue) return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Pre-fill and "last time"
// ---------------------------------------------------------------------------

export interface StepPrefill {
  segments: PerformedSegment[];
  variantId: string | null;
}

function fromTarget(target: TemplateSet["target"], variantId: string | null): StepPrefill {
  return {
    variantId,
    segments: [
      {
        variantId,
        reps: target.reps,
        weightKg: target.weightKg,
        durationSec: target.durationSec,
        distanceM: target.distanceM,
      },
    ],
  };
}

/**
 * Default values for a step: the same set position in the latest finished
 * session, else the latest work set, else the template target. Only values are
 * propagated; the template's fallback variant is used, never the historical
 * one.
 */
export function prefillForStep(
  step: PlanStep,
  item: TemplateItem,
  pastSets: PastSet[]
): StepPrefill {
  const fallback = item.fallbackVariantId;
  const matching = pastSets.find(
    (set) =>
      set.kind === step.set.kind && (step.set.kind === "warmup" || set.setIndex === step.setIndex)
  );
  const fallbackSet =
    step.set.kind === "work" ? pastSets.find((set) => set.kind === "work") : undefined;
  const source = matching ?? fallbackSet;
  if (!source) return fromTarget(step.set.target, fallback);
  return {
    variantId: fallback,
    segments: source.segments.map((segment) => ({
      ...segment,
      variantId: fallback,
    })),
  };
}

/** "Last time" display for a step: same position first, then best work set. */
export function lastTimeForStep(step: PlanStep, pastSets: PastSet[]): PastSet | null {
  const sameKind = pastSets.filter((set) => set.kind === step.set.kind);
  const matching = sameKind.find((set) => set.setIndex === step.setIndex);
  if (matching) return matching;
  if (step.set.kind === "warmup") return sameKind[0] ?? null;
  return pastSets.find((set) => set.kind === "work") ?? sameKind[0] ?? null;
}

// ---------------------------------------------------------------------------
// Summary and comparison
// ---------------------------------------------------------------------------

export function summarizeSession(
  performed: Array<{ exerciseId: string; sets: CountedSet[] }>,
  trackingByExercise: Map<string, TrackingType>
): SessionTotals {
  let workSetCount = 0;
  let volumeKg = 0;
  for (const exercise of performed) {
    const tracking = trackingByExercise.get(exercise.exerciseId) ?? "weight_reps";
    volumeKg += exerciseVolumeKg(exercise.sets, tracking);
    workSetCount += exercise.sets.filter(isCounted).length;
  }
  return { exerciseCount: performed.length, workSetCount, volumeKg };
}

export interface ExerciseComparison {
  exerciseId: string;
  volumeDeltaKg: number;
  bestSetDelta: number;
}

/**
 * Compares common exercises with the previous session. Only weight+reps
 * exercises have a volume; the best-set delta uses the same tracking type.
 */
export function compareWithPrevious(
  current: Array<{ exerciseId: string; sets: CountedSet[] }>,
  previous: Array<{ exerciseId: string; sets: CountedSet[] }>,
  trackingByExercise: Map<string, TrackingType>
): ExerciseComparison[] {
  const previousById = new Map(previous.map((exercise) => [exercise.exerciseId, exercise]));
  const rows: ExerciseComparison[] = [];
  for (const exercise of current) {
    const before = previousById.get(exercise.exerciseId);
    if (!before) continue;
    const tracking = trackingByExercise.get(exercise.exerciseId) ?? "weight_reps";
    rows.push({
      exerciseId: exercise.exerciseId,
      volumeDeltaKg:
        exerciseVolumeKg(exercise.sets, tracking) - exerciseVolumeKg(before.sets, tracking),
      bestSetDelta:
        (bestWorkSet(exercise.sets, tracking)?.value ?? 0) -
        (bestWorkSet(before.sets, tracking)?.value ?? 0),
    });
  }
  return rows;
}
