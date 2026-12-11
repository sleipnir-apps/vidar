import { describe, expect, test } from "bun:test";
import type { SessionSnapshot, TemplateBlock } from "@template/contracts";

import { buildPlan, type LiveState } from "@/domain/session-plan";

import { setPills } from "../session-pills";

const target = { reps: 10, weightKg: 40, durationSec: null, distanceM: null };

function sets(prefix: string, count: number) {
  return Array.from({ length: count }, (_value, index) => ({
    id: `${prefix}-${index + 1}`,
    kind: "work" as const,
    restSec: null,
    target,
  }));
}

function singleBlock(id: string, itemId: string, exerciseId: string, count: number): TemplateBlock {
  return {
    id,
    kind: "single",
    rounds: 1,
    restAfterBlockSec: 0,
    items: [
      {
        id: itemId,
        exerciseId,
        note: null,
        restSec: null,
        fallbackVariantId: null,
        sets: sets(`${id}-${itemId}`, count),
      },
    ],
  };
}

function stateFor(snapshot: SessionSnapshot): LiveState {
  return {
    status: "in_progress",
    snapshot,
    performed: [],
    notes: null,
    restEndsAt: null,
    currentStepIndex: 0,
    pendingRating: null,
    restDurationSec: null,
    restStepIndex: null,
    pausedMs: 0,
    skippedExerciseIds: [],
  };
}

describe("setPills", () => {
  test("numbers an exercise across the whole session instead of restarting per block", () => {
    const snapshot: SessionSnapshot = {
      templateId: null,
      name: "Test",
      note: null,
      blocks: [singleBlock("b1", "i1", "ex-a", 3), singleBlock("b2", "i2", "ex-a", 2)],
    };
    const plan = buildPlan(snapshot);
    const state = stateFor(snapshot);
    const current = plan[3]!;

    const pills = setPills(plan, state, current);

    expect(pills.map((pill) => pill.number)).toEqual([1, 2, 3, 4, 5]);
    expect(pills.find((pill) => pill.selected)?.number).toBe(4);
  });

  test("only lists the current exercise", () => {
    const snapshot: SessionSnapshot = {
      templateId: null,
      name: "Test",
      note: null,
      blocks: [singleBlock("b1", "i1", "ex-a", 2), singleBlock("b2", "i2", "ex-b", 3)],
    };
    const plan = buildPlan(snapshot);

    const pills = setPills(plan, stateFor(snapshot), plan[2]!);

    expect(pills).toHaveLength(3);
    expect(pills.map((pill) => pill.number)).toEqual([1, 2, 3]);
  });

  test("keeps the warmup marker and the done state", () => {
    const snapshot: SessionSnapshot = {
      templateId: null,
      name: "Test",
      note: null,
      blocks: [singleBlock("b1", "i1", "ex-a", 2)],
    };
    const plan = buildPlan(snapshot);
    const first = plan[0]!;
    const warmupSnapshot: SessionSnapshot = {
      ...snapshot,
      blocks: [
        {
          ...snapshot.blocks[0]!,
          items: [
            {
              ...snapshot.blocks[0]!.items[0]!,
              sets: [
                { ...snapshot.blocks[0]!.items[0]!.sets[0]!, kind: "warmup" },
                snapshot.blocks[0]!.items[0]!.sets[1]!,
              ],
            },
          ],
        },
      ],
    };
    const warmupPlan = buildPlan(warmupSnapshot);
    const state = stateFor(warmupSnapshot);
    state.performed = [
      {
        blockId: first.blockId,
        blockIndex: first.blockIndex,
        exerciseId: first.exerciseId,
        exerciseName: "Exercise",
        position: 0,
        variantId: null,
        note: null,
        sets: [
          {
            id: warmupPlan[0]!.id,
            kind: "warmup",
            segments: [
              { variantId: null, reps: 10, weightKg: 20, durationSec: null, distanceM: null },
            ],
            feeling: null,
            rpe: null,
            completedAt: "2026-01-01T10:00:00.000Z",
          },
        ],
      },
    ];

    const pills = setPills(warmupPlan, state, warmupPlan[1]!);

    expect(pills[0]?.warmup).toBe(true);
    expect(pills[0]?.done).toBe(true);
    expect(pills[1]?.selected).toBe(true);
  });
});
