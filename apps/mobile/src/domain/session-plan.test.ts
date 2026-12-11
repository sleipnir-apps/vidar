import { describe, expect, test } from "bun:test";
import type {
  PerformedSegment,
  SessionSnapshot,
  TemplateBlock,
  TemplateItem,
  TemplateSet,
} from "@template/contracts";

import {
  addExercise,
  addStep,
  applyRating,
  buildPlan,
  buildPlanFor,
  finishSession,
  goTo,
  isSessionComplete,
  isStepDone,
  reconcileAfterPlanChange,
  removeExercise,
  removeStep,
  reorderExercises,
  setFallbackVariant,
  skipExercise,
  skipRest,
  validateStep,
  type LiveState,
} from "./session-plan";

const NOW = Date.parse("2026-01-01T10:00:00.000Z");

function target(reps = 10, weightKg: number | null = 40) {
  return { reps, weightKg, durationSec: null, distanceM: null };
}

function set(id: string, options: Partial<TemplateSet> = {}): TemplateSet {
  return {
    id,
    kind: "work",
    restSec: null,
    target: target(),
    ...options,
  };
}

function item(id: string, exerciseId: string, sets: TemplateSet[]): TemplateItem {
  return {
    id,
    exerciseId,
    note: null,
    restSec: null,
    fallbackVariantId: null,
    sets,
  };
}

function block(
  id: string,
  kind: TemplateBlock["kind"],
  rounds: number,
  items: TemplateItem[],
  restAfterBlockSec = 60
): TemplateBlock {
  return { id, kind, rounds, restAfterBlockSec, items };
}

function snapshot(blocks: TemplateBlock[]): SessionSnapshot {
  return { templateId: "template-1", name: "Push", note: null, blocks };
}

function state(source: SessionSnapshot, overrides: Partial<LiveState> = {}): LiveState {
  return {
    status: "in_progress",
    snapshot: source,
    performed: [],
    notes: null,
    restEndsAt: null,
    currentStepIndex: 0,
    pendingRating: null,
    restDurationSec: null,
    restStepIndex: null,
    pausedMs: 0,
    skippedExerciseIds: [],
    ...overrides,
  };
}

function segment(reps = 10, weightKg: number | null = 40): PerformedSegment {
  return { variantId: null, reps, weightKg, durationSec: null, distanceM: null };
}

describe("buildPlan", () => {
  test("plays a single block in order with set, item, then default rest", () => {
    const source = snapshot([
      block("block-1", "single", 1, [
        {
          ...item("item-1", "exercise-1", [
            set("set-1", { restSec: 120 }),
            set("set-2"),
            set("set-3"),
          ]),
          restSec: 45,
        },
      ]),
    ]);
    const plan = buildPlan(source);

    expect(plan.map((step) => step.id)).toEqual(["set-1:1", "set-2:1", "set-3:1"]);
    expect(plan.map((step) => step.setIndex)).toEqual([0, 1, 2]);
    expect(plan.map((step) => step.restAfterSec)).toEqual([120, 45, 0]);
    expect(plan.map((step) => step.blockKind)).toEqual(["single", "single", "single"]);
  });

  test("interleaves a superset round and only rests after its last playable item", () => {
    const source = snapshot([
      block(
        "block-1",
        "superset",
        2,
        [
          item("item-a", "exercise-a", [set("a-1"), set("a-2")]),
          item("item-b", "exercise-b", [set("b-1")]),
        ],
        90
      ),
    ]);
    const plan = buildPlan(source);

    expect(plan.map((step) => step.id)).toEqual(["a-1:1", "b-1:1", "a-2:2"]);
    expect(plan.map((step) => step.round)).toEqual([1, 1, 2]);
    expect(plan.map((step) => step.rounds)).toEqual([2, 2, 2]);
    expect(plan.map((step) => step.restAfterSec)).toEqual([0, 90, 0]);
  });

  test("uses the circuit rest after every round and never rests on the last step", () => {
    const source = snapshot([
      block(
        "block-1",
        "circuit",
        2,
        [
          item("item-a", "exercise-a", [set("a-1"), set("a-2")]),
          item("item-b", "exercise-b", [set("b-1"), set("b-2")]),
          item("item-c", "exercise-c", [set("c-1"), set("c-2")]),
        ],
        30
      ),
    ]);
    const plan = buildPlan(source);

    expect(plan.map((step) => step.id)).toEqual([
      "a-1:1",
      "b-1:1",
      "c-1:1",
      "a-2:2",
      "b-2:2",
      "c-2:2",
    ]);
    expect(plan.map((step) => step.restAfterSec)).toEqual([0, 0, 30, 0, 0, 0]);
  });

  test("skips an empty snapshot safely", () => {
    expect(buildPlan(snapshot([]))).toEqual([]);
  });
});

describe("buildPlanFor", () => {
  const source = snapshot([
    block("block-1", "single", 1, [item("item-1", "exercise-1", [set("set-1"), set("set-2")])]),
    block("block-2", "single", 1, [item("item-2", "exercise-2", [set("set-3")])]),
  ]);

  test("returns the full plan when nothing is skipped", () => {
    expect(buildPlanFor(source, [])).toEqual(buildPlan(source));
  });

  test("hides skipped exercises and renumbers the remaining steps", () => {
    const plan = buildPlanFor(source, ["exercise-1"]);

    expect(plan.map((step) => step.id)).toEqual(["set-3:1"]);
    expect(plan.map((step) => step.index)).toEqual([0]);
    expect(plan.every((step) => step.exerciseId === "exercise-2")).toBe(true);
  });
});

describe("skipExercise", () => {
  const source = snapshot([
    block("block-1", "single", 1, [item("item-1", "exercise-1", [set("set-1"), set("set-2")])]),
    block("block-2", "single", 1, [item("item-2", "exercise-2", [set("set-3")])]),
  ]);

  test("records the block's exercises and moves to the next open step", () => {
    const next = skipExercise(state(source), buildPlanFor(source, []), 0);

    expect(next.skippedExerciseIds).toEqual(["exercise-1"]);
    expect(next.currentStepIndex).toBe(0);
    expect(buildPlanFor(next.snapshot, next.skippedExerciseIds).map((step) => step.id)).toEqual([
      "set-3:1",
    ]);
    expect(next.snapshot).toBe(source);
  });

  test("skips a whole superset block and keeps prior skips", () => {
    const superset = snapshot([
      block("block-1", "single", 1, [item("item-1", "exercise-1", [set("set-1")])]),
      block(
        "block-2",
        "superset",
        1,
        [
          item("item-2", "exercise-2", [set("set-2")]),
          item("item-3", "exercise-3", [set("set-3")]),
        ],
        90
      ),
      block("block-3", "single", 1, [item("item-4", "exercise-4", [set("set-4")])]),
    ]);
    const started = state(superset, { skippedExerciseIds: ["exercise-1"] });

    const next = skipExercise(started, buildPlanFor(superset, ["exercise-1"]), 1);

    expect(next.skippedExerciseIds).toEqual(["exercise-1", "exercise-2", "exercise-3"]);
    expect(buildPlanFor(next.snapshot, next.skippedExerciseIds).map((step) => step.id)).toEqual([
      "set-4:1",
    ]);
  });

  test("leaves the state untouched for an unknown block", () => {
    const started = state(source);

    expect(skipExercise(started, buildPlanFor(source, []), 9)).toBe(started);
  });
});

describe("live transitions", () => {
  test("validating marks the step done, starts its rest and opens the rating", () => {
    const source = snapshot([
      block("block-1", "single", 1, [item("item-1", "exercise-1", [set("set-1"), set("set-2")])]),
    ]);
    const plan = buildPlan(source);
    const next = validateStep(
      state(source),
      plan,
      0,
      { segments: [segment(12, 42)] },
      "Développé couché",
      NOW
    );

    expect(next.performed[0].sets[0].id).toBe("set-1:1");
    expect(next.performed[0].exerciseName).toBe("Développé couché");
    expect(next.performed[0].sets[0].segments[0].reps).toBe(12);
    expect(next.pendingRating).toBe(0);
    expect(next.currentStepIndex).toBe(0);
    expect(next.restDurationSec).toBe(90);
    expect(next.restEndsAt).toBe(new Date(NOW + 90_000).toISOString());

    const complete = validateStep(next, plan, 1, { segments: [segment()] }, "Nom", NOW);
    expect(complete.restEndsAt).toBeNull();
    expect(complete.restDurationSec).toBeNull();
    expect(complete.restStepIndex).toBeNull();
    expect(isSessionComplete(complete, plan)).toBe(true);
  });

  test("rating stores feelings and moves to the next open step", () => {
    const source = snapshot([
      block("block-1", "single", 1, [
        item("item-1", "exercise-1", [set("set-1"), set("set-2"), set("set-3")]),
      ]),
    ]);
    const plan = buildPlan(source);
    const validated = validateStep(
      state(source),
      plan,
      0,
      { segments: [segment()], note: "Bonne série" },
      "Nom",
      NOW
    );

    const rated = applyRating(
      validated,
      plan,
      0,
      { segments: [segment(11, 40)], feeling: 4, rpe: 8, note: "Bonne série" },
      "Nom",
      NOW + 1000
    );

    expect(rated.pendingRating).toBeNull();
    expect(rated.performed[0].sets[0].feeling).toBe(4);
    expect(rated.performed[0].sets[0].rpe).toBe(8);
    expect(rated.performed[0].note).toBe("Bonne série");
    expect(rated.performed[0].sets[0].completedAt).toBe(new Date(NOW).toISOString());
    expect(rated.currentStepIndex).toBe(1);
    expect(isStepDone(rated, plan[0])).toBe(true);
  });

  test("navigation changes nothing and skipping rest clears the timer", () => {
    const source = snapshot([
      block("block-1", "single", 1, [item("item-1", "exercise-1", [set("set-1"), set("set-2")])]),
    ]);
    const plan = buildPlan(source);
    const rest = validateStep(state(source), plan, 0, { segments: [segment()] }, "Nom", NOW);

    const moved = goTo(rest, plan, 1);
    expect(moved.currentStepIndex).toBe(1);
    expect(moved.pendingRating).toBe(rest.pendingRating);
    expect(moved.performed).toEqual(rest.performed);

    const skipped = skipRest(moved);
    expect(skipped.restEndsAt).toBeNull();
    expect(skipped.restDurationSec).toBeNull();
    expect(skipped.restStepIndex).toBeNull();
    expect(goTo(rest, plan, 99)).toBe(rest);
  });

  test("finishing distinguishes completed and early, and clears the rest", () => {
    const source = snapshot([
      block("block-1", "single", 1, [item("item-1", "exercise-1", [set("set-1")])]),
    ]);
    const plan = buildPlan(source);
    const live = validateStep(state(source), plan, 0, { segments: [segment()] }, "Nom", NOW);

    const completed = finishSession(live, { early: false, countInLoop: true });
    expect(completed.status).toBe("completed");
    expect(completed.restEndsAt).toBeNull();
    expect(completed.pendingRating).toBeNull();

    const early = finishSession(live, { early: true, countInLoop: false });
    expect(early.status).toBe("ended_early");
    expect(early.currentStepIndex).toBe(live.currentStepIndex);
  });
});

describe("snapshot edits", () => {
  const source = snapshot([
    block("block-1", "single", 1, [item("item-1", "exercise-1", [set("set-1"), set("set-2")])]),
  ]);

  test("addStep inserts a same-kind set after the current one and focuses it", () => {
    const plan = buildPlan(source);
    const edit = addStep(source, plan[0]);

    const edited = buildPlan(edit.snapshot);
    expect(edited).toHaveLength(3);
    expect(edited[1].set.kind).toBe("work");
    expect(edit.focusStepId).not.toBeNull();
    expect(edited[1].id).toBe(edit.focusStepId ?? "");
    expect(edited[1].restAfterSec).toBe(90);
  });

  test("removeStep refuses to delete the only set of an item", () => {
    const single = snapshot([
      block("block-1", "single", 1, [item("item-1", "exercise-1", [set("set-1")])]),
    ]);
    expect(removeStep(single, buildPlan(single)[0])).toBeNull();

    const edit = removeStep(source, buildPlan(source)[0]);
    expect(edit).not.toBeNull();
    expect(buildPlan(edit!.snapshot).map((step) => step.id)).toEqual(["set-2:1"]);
  });

  test("removeExercise degrades blocks to a valid shape", () => {
    const circuit = snapshot([
      block("block-1", "circuit", 1, [
        item("item-a", "exercise-a", [set("a-1")]),
        item("item-b", "exercise-b", [set("b-1")]),
        item("item-c", "exercise-c", [set("c-1")]),
      ]),
    ]);
    const twoLeft = removeExercise(circuit, "block-1", "item-a");
    expect(twoLeft.snapshot.blocks[0].kind).toBe("superset");
    expect(twoLeft.snapshot.blocks[0].items).toHaveLength(2);

    const oneLeft = removeExercise(twoLeft.snapshot, "block-1", "item-b");
    expect(oneLeft.snapshot.blocks[0].kind).toBe("single");
    expect(oneLeft.snapshot.blocks[0].rounds).toBe(1);

    const empty = removeExercise(oneLeft.snapshot, "block-1", "item-c");
    expect(empty.snapshot.blocks).toHaveLength(0);
  });

  test("addExercise appends or inserts after the requested block", () => {
    const added = item("item-2", "exercise-2", [set("set-3")]);
    const appended = addExercise(source, added, null);
    expect(appended.snapshot.blocks.map((value) => value.id)).toHaveLength(2);
    expect(appended.snapshot.blocks[1].items[0].id).toBe("item-2");

    const inserted = addExercise(source, added, 0);
    expect(inserted.snapshot.blocks[1].items[0].id).toBe("item-2");
    expect(inserted.focusStepId).toBe("set-3:1");
  });

  test("reorderExercises moves a whole block and ignores out-of-range moves", () => {
    const twoBlocks = snapshot([
      block("block-1", "single", 1, [item("item-1", "exercise-1", [set("set-1")])]),
      block("block-2", "single", 1, [item("item-2", "exercise-2", [set("set-2")])]),
    ]);
    const moved = reorderExercises(twoBlocks, 1, 0);
    expect(moved.snapshot.blocks.map((value) => value.id)).toEqual(["block-2", "block-1"]);
    expect(reorderExercises(twoBlocks, 0, 5).snapshot).toBe(twoBlocks);
  });

  test("setFallbackVariant updates only the targeted item", () => {
    const edit = setFallbackVariant(source, "block-1", "item-1", "variant-1");
    expect(edit.snapshot.blocks[0].items[0].fallbackVariantId).toBe("variant-1");
    expect(source.blocks[0].items[0].fallbackVariantId).toBeNull();
  });

  test("rebuilding the plan after an edit keeps validated steps done", () => {
    const plan = buildPlan(source);
    const validated = validateStep(state(source), plan, 1, { segments: [segment()] }, "Nom", NOW);
    const current = plan[1];
    const edit = addStep(source, plan[0]);
    const rebuilt = buildPlan(edit.snapshot);

    expect(isStepDone(validated, current)).toBe(true);
    expect(rebuilt.some((step) => step.id === current.id)).toBe(true);

    const reconciled = reconcileAfterPlanChange(validated, rebuilt, current.id);
    expect(reconciled.currentStepIndex).toBe(rebuilt.findIndex((step) => step.id === current.id));
    expect(reconciled.pendingRating).toBe(reconciled.currentStepIndex);
  });

  test("reconcile clears a pending rating whose step disappeared and clamps the cursor", () => {
    const plan = buildPlan(source);
    const validated = validateStep(state(source), plan, 1, { segments: [segment()] }, "Nom", NOW);
    const shortened = removeStep(source, plan[1]);
    const rebuilt = buildPlan(shortened!.snapshot);
    const reconciled = reconcileAfterPlanChange(validated, rebuilt, null);

    expect(reconciled.pendingRating).toBeNull();
    expect(reconciled.currentStepIndex).toBeGreaterThanOrEqual(0);
    expect(reconciled.currentStepIndex).toBeLessThan(rebuilt.length);
  });
});
