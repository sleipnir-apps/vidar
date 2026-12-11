import type {
  PerformedExercise,
  PerformedSegment,
  PerformedSet,
  SessionSnapshot,
  SessionStatus,
  TemplateBlock,
  TemplateItem,
  TemplateSet,
} from "@template/contracts";

import { newId } from "@/db/rows";

/** Rest used when neither the set nor its item overrides it. */
export const DEFAULT_REST_SEC = 90;

export interface PlanStep {
  /** Stable id, also used as the performed set id once validated. */
  id: string;
  index: number;
  blockId: string;
  blockIndex: number;
  blockKind: TemplateBlock["kind"];
  round: number;
  rounds: number;
  itemIndex: number;
  itemId: string;
  exerciseId: string;
  /** Position of the planned set inside its item (warmups included). */
  setIndex: number;
  set: TemplateSet;
  /** Rest that follows this step; 0 inside a superset round and on the last step. */
  restAfterSec: number;
}

export interface LiveState {
  status: SessionStatus;
  snapshot: SessionSnapshot;
  performed: PerformedExercise[];
  notes: string | null;
  restEndsAt: string | null;
  currentStepIndex: number;
  pendingRating: number | null;
  restDurationSec: number | null;
  restStepIndex: number | null;
  pausedMs: number;
  /** Exercises hidden from the live plan for the rest of this session. */
  skippedExerciseIds: string[];
}

function stepId(set: TemplateSet, round: number): string {
  return `${set.id}:${round}`;
}

function makeStep(
  block: TemplateBlock,
  blockIndex: number,
  item: TemplateItem,
  itemIndex: number,
  set: TemplateSet,
  setIndex: number,
  round: number,
  restAfterSec: number
): PlanStep {
  return {
    id: stepId(set, round),
    index: 0,
    blockId: block.id,
    blockIndex,
    blockKind: block.kind,
    round,
    rounds: block.kind === "single" ? 1 : block.rounds,
    itemIndex,
    itemId: item.id,
    exerciseId: item.exerciseId,
    setIndex,
    set,
    restAfterSec,
  };
}

/**
 * Flattens a session snapshot into ordered steps.
 *
 * - A single block plays its sets in order; rest is the set's `restSec`, then
 *   the item's, then 90 s.
 * - Superset/circuit rounds play one step per item, in order, with no rest in
 *   between; `restAfterBlockSec` follows the last playable item of the round.
 *   An item with fewer sets than rounds is skipped for the extra rounds.
 * - The very last step of the session never starts a rest.
 */
export function buildPlan(snapshot: SessionSnapshot): PlanStep[] {
  const steps: PlanStep[] = [];

  snapshot.blocks.forEach((block, blockIndex) => {
    if (block.kind === "single") {
      const item = block.items[0];
      if (!item) return;
      item.sets.forEach((set, setIndex) => {
        steps.push(
          makeStep(
            block,
            blockIndex,
            item,
            0,
            set,
            setIndex,
            1,
            set.restSec ?? item.restSec ?? DEFAULT_REST_SEC
          )
        );
      });
      return;
    }

    for (let round = 1; round <= block.rounds; round += 1) {
      const roundSteps: PlanStep[] = [];
      block.items.forEach((item, itemIndex) => {
        const set = item.sets[round - 1];
        if (!set) return;
        roundSteps.push(makeStep(block, blockIndex, item, itemIndex, set, round - 1, round, 0));
      });
      roundSteps.forEach((step, position) => {
        if (position === roundSteps.length - 1) step.restAfterSec = block.restAfterBlockSec;
        steps.push(step);
      });
    }
  });

  if (steps.length > 0) steps[steps.length - 1].restAfterSec = 0;
  return steps.map((step, index) => ({ ...step, index }));
}

/**
 * Plan shown during a live session: skipped exercises are hidden and the
 * remaining steps are renumbered so cursors still index this exact list.
 */
export function buildPlanFor(snapshot: SessionSnapshot, skippedExerciseIds: string[]): PlanStep[] {
  if (skippedExerciseIds.length === 0) return buildPlan(snapshot);
  const skipped = new Set(skippedExerciseIds);
  return buildPlan(snapshot)
    .filter((step) => !skipped.has(step.exerciseId))
    .map((step, index) => ({ ...step, index }));
}

export function performedSetFor(state: LiveState, stepIdValue: string): PerformedSet | null {
  for (const performed of state.performed) {
    const set = performed.sets.find((candidate) => candidate.id === stepIdValue);
    if (set) return set;
  }
  return null;
}

export function isStepDone(state: LiveState, step: PlanStep): boolean {
  return performedSetFor(state, step.id) !== null;
}

/** First step at or after `from` that has no performed set. */
export function firstOpenStep(state: LiveState, plan: PlanStep[], from = 0): number | null {
  for (let index = Math.max(0, from); index < plan.length; index += 1) {
    if (!isStepDone(state, plan[index])) return index;
  }
  return null;
}

export function isSessionComplete(state: LiveState, plan: PlanStep[]): boolean {
  return plan.length > 0 && plan.every((step) => isStepDone(state, step));
}

export function isRestActive(state: LiveState, now: number): boolean {
  if (!state.restEndsAt) return false;
  return Date.parse(state.restEndsAt) > now;
}

export function remainingRestMs(state: LiveState, now: number): number {
  if (!state.restEndsAt) return 0;
  return Math.max(0, Date.parse(state.restEndsAt) - now);
}

function cloneState(state: LiveState): LiveState {
  return {
    ...state,
    skippedExerciseIds: [...state.skippedExerciseIds],
    snapshot: { ...state.snapshot, blocks: state.snapshot.blocks.map((block) => ({ ...block })) },
    performed: state.performed.map((performed) => ({
      ...performed,
      sets: performed.sets.map((set) => ({ ...set, segments: [...set.segments] })),
    })),
  };
}

function upsertSet(
  state: LiveState,
  step: PlanStep,
  set: PerformedSet,
  exerciseName: string
): LiveState {
  const next = cloneState(state);
  let performed = next.performed.find(
    (candidate) => candidate.blockId === step.blockId && candidate.exerciseId === step.exerciseId
  );
  if (!performed) {
    performed = {
      blockId: step.blockId,
      blockIndex: step.blockIndex,
      exerciseId: step.exerciseId,
      exerciseName,
      position: step.itemIndex,
      variantId: null,
      note: null,
      sets: [],
    };
    next.performed.push(performed);
  }
  const existingIndex = performed.sets.findIndex((candidate) => candidate.id === set.id);
  if (existingIndex >= 0) performed.sets[existingIndex] = set;
  else performed.sets.push(set);
  performed.sets.sort(
    (a, b) => (a.completedAt ?? "").localeCompare(b.completedAt ?? "") || a.id.localeCompare(b.id)
  );
  return next;
}

export interface StepValues {
  segments: PerformedSegment[];
  variantId?: string | null;
  note?: string | null;
}

/** Marks a step as done, starts its rest and opens the rating sheet. */
export function validateStep(
  state: LiveState,
  plan: PlanStep[],
  stepIndex: number,
  values: StepValues,
  exerciseName: string,
  now: number
): LiveState {
  const step = plan[stepIndex];
  if (!step) return state;
  const completedAt = new Date(now).toISOString();
  const set: PerformedSet = {
    id: step.id,
    kind: step.set.kind,
    segments: values.segments,
    feeling: null,
    rpe: null,
    completedAt,
  };
  const next = upsertSet(state, step, set, exerciseName);
  const restDelayMs = step.restAfterSec * 1000;
  return {
    ...next,
    currentStepIndex: stepIndex,
    pendingRating: stepIndex,
    restEndsAt: restDelayMs > 0 ? new Date(now + restDelayMs).toISOString() : null,
    restDurationSec: restDelayMs > 0 ? step.restAfterSec : null,
    restStepIndex: restDelayMs > 0 ? stepIndex : null,
  };
}

export interface RatingValues extends StepValues {
  feeling: number | null;
  rpe: number | null;
}

/** Saves the real values/feeling of a done step and moves to the next open step. */
export function applyRating(
  state: LiveState,
  plan: PlanStep[],
  stepIndex: number,
  rating: RatingValues,
  exerciseName: string,
  now: number
): LiveState {
  const step = plan[stepIndex];
  if (!step) return state;
  const existing = performedSetFor(state, step.id);
  const set: PerformedSet = {
    id: step.id,
    kind: step.set.kind,
    segments: rating.segments,
    feeling: rating.feeling,
    rpe: rating.rpe,
    completedAt: existing?.completedAt ?? new Date(now).toISOString(),
  };
  let next = upsertSet(state, step, set, exerciseName);
  if (rating.note !== undefined) {
    next = {
      ...next,
      performed: next.performed.map((performed) =>
        performed.blockId === step.blockId && performed.exerciseId === step.exerciseId
          ? { ...performed, note: rating.note ?? null }
          : performed
      ),
    };
  }
  const following = firstOpenStep(next, plan, stepIndex + 1);
  return {
    ...next,
    pendingRating: next.pendingRating === stepIndex ? null : next.pendingRating,
    currentStepIndex: following ?? stepIndex,
  };
}

/** Navigation never starts, stops or alters anything. */
export function goTo(state: LiveState, plan: PlanStep[], stepIndex: number): LiveState {
  if (stepIndex < 0 || stepIndex >= plan.length) return state;
  return { ...state, currentStepIndex: stepIndex };
}

/**
 * Hides every set of one exercise for the rest of the session. The snapshot is
 * untouched, so the template and later sessions keep the exercise; the next
 * pre-fill simply reads an older session that trained it.
 */
export function skipExercise(state: LiveState, plan: PlanStep[], blockIndex: number): LiveState {
  const block = state.snapshot.blocks[blockIndex];
  if (!block) return state;
  const skipped = [
    ...new Set([...state.skippedExerciseIds, ...block.items.map((item) => item.exerciseId)]),
  ];
  const pendingStepId =
    state.pendingRating !== null ? (plan[state.pendingRating]?.id ?? null) : null;
  const next: LiveState = { ...state, skippedExerciseIds: skipped };
  return reconcileAfterPlanChange(next, buildPlanFor(state.snapshot, skipped), pendingStepId);
}

export function skipRest(state: LiveState): LiveState {
  if (!state.restEndsAt && state.restDurationSec === null) return state;
  return {
    ...state,
    restEndsAt: null,
    restDurationSec: null,
    restStepIndex: null,
  };
}

export interface FinishOptions {
  early: boolean;
  countInLoop: boolean;
}

export function finishSession(state: LiveState, options: FinishOptions): LiveState {
  return {
    ...state,
    status: options.early ? "ended_early" : "completed",
    restEndsAt: null,
    restDurationSec: null,
    restStepIndex: null,
    pendingRating: null,
    pausedMs: state.pausedMs,
    performed: state.performed,
  };
}

// ---------------------------------------------------------------------------
// Snapshot edits (Options sheet). Validated steps are kept as performed sets;
// rebuilding the plan never drops them.
// ---------------------------------------------------------------------------

export interface SnapshotEdit {
  snapshot: SessionSnapshot;
  /** Step id to focus after the edit, when one exists. */
  focusStepId: string | null;
}

export function addStep(snapshot: SessionSnapshot, step: PlanStep): SnapshotEdit {
  const newSet: TemplateSet = {
    id: newId(),
    kind: step.set.kind,
    restSec: step.set.restSec,
    target: { ...step.set.target },
  };
  const blocks = snapshot.blocks.map((block) => {
    if (block.id !== step.blockId) return block;
    return {
      ...block,
      items: block.items.map((item) => {
        if (item.id !== step.itemId) return item;
        const sets = [...item.sets];
        sets.splice(step.setIndex + 1, 0, newSet);
        return { ...item, sets };
      }),
    };
  });
  return { snapshot: { ...snapshot, blocks }, focusStepId: `${newSet.id}:1` };
}

/** Refuses to delete the only set of an item, which would make the payload invalid. */
export function removeStep(snapshot: SessionSnapshot, step: PlanStep): SnapshotEdit | null {
  let removed = false;
  const blocks = snapshot.blocks
    .map((block) => {
      if (block.id !== step.blockId) return block;
      return {
        ...block,
        items: block.items.map((item) => {
          if (item.id !== step.itemId) return item;
          if (item.sets.length <= 1) return item;
          removed = true;
          return { ...item, sets: item.sets.filter((set) => set.id !== step.set.id) };
        }),
      };
    })
    .filter((block) => block.items.length > 0);
  return removed ? { snapshot: { ...snapshot, blocks }, focusStepId: null } : null;
}

/** Removes one exercise; a block below its minimum shape degrades gracefully. */
export function removeExercise(
  snapshot: SessionSnapshot,
  blockId: string,
  itemId: string
): SnapshotEdit {
  const blocks: TemplateBlock[] = [];
  for (const block of snapshot.blocks) {
    if (block.id !== blockId) {
      blocks.push(block);
      continue;
    }
    const items = block.items.filter((item) => item.id !== itemId);
    if (items.length === 0) continue;
    if (items.length === 1) {
      blocks.push({ ...block, kind: "single", rounds: 1, items });
    } else if (items.length === 2 && block.kind === "circuit") {
      blocks.push({ ...block, kind: "superset", items });
    } else {
      blocks.push({ ...block, items });
    }
  }
  return { snapshot: { ...snapshot, blocks }, focusStepId: null };
}

export function addExercise(
  snapshot: SessionSnapshot,
  item: TemplateItem,
  afterBlockIndex: number | null
): SnapshotEdit {
  const block: TemplateBlock = {
    id: newId(),
    kind: "single",
    rounds: 1,
    restAfterBlockSec: 0,
    items: [item],
  };
  const blocks = [...snapshot.blocks];
  const position =
    afterBlockIndex === null ? blocks.length : Math.min(afterBlockIndex + 1, blocks.length);
  blocks.splice(position, 0, block);
  return {
    snapshot: { ...snapshot, blocks },
    focusStepId: item.sets[0] ? `${item.sets[0].id}:1` : null,
  };
}

/** Moves a whole block; exercises inside a superset/circuit keep their order. */
export function reorderExercises(
  snapshot: SessionSnapshot,
  fromBlockIndex: number,
  toBlockIndex: number
): SnapshotEdit {
  const blocks = [...snapshot.blocks];
  if (
    fromBlockIndex < 0 ||
    fromBlockIndex >= blocks.length ||
    toBlockIndex < 0 ||
    toBlockIndex >= blocks.length ||
    fromBlockIndex === toBlockIndex
  ) {
    return { snapshot, focusStepId: null };
  }
  const [moved] = blocks.splice(fromBlockIndex, 1);
  blocks.splice(toBlockIndex, 0, moved);
  return { snapshot: { ...snapshot, blocks }, focusStepId: null };
}

/** Changes the fallback variant used by the exercise's next performed sets. */
export function setFallbackVariant(
  snapshot: SessionSnapshot,
  blockId: string,
  itemId: string,
  variantId: string | null
): SnapshotEdit {
  const blocks = snapshot.blocks.map((block) =>
    block.id === blockId
      ? {
          ...block,
          items: block.items.map((item) =>
            item.id === itemId ? { ...item, fallbackVariantId: variantId } : item
          ),
        }
      : block
  );
  return { snapshot: { ...snapshot, blocks }, focusStepId: null };
}

/** Clamps the cursor after a plan rebuild and keeps a pending rating when its step survives. */
export function reconcileAfterPlanChange(
  state: LiveState,
  plan: PlanStep[],
  pendingStepId: string | null
): LiveState {
  if (plan.length === 0) {
    return { ...state, currentStepIndex: 0, pendingRating: null, restEndsAt: null };
  }
  const pendingIndex = pendingStepId ? plan.findIndex((step) => step.id === pendingStepId) : -1;
  if (pendingIndex >= 0) {
    return { ...state, currentStepIndex: pendingIndex, pendingRating: pendingIndex };
  }
  const clamped = Math.min(Math.max(state.currentStepIndex, 0), plan.length - 1);
  const open = firstOpenStep(state, plan, clamped) ?? clamped;
  return { ...state, currentStepIndex: open, pendingRating: null };
}
