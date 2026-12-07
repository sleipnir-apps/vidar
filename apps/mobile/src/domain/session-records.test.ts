import { describe, expect, test } from "bun:test";
import type { PerformedSegment, SessionSnapshot } from "@template/contracts";

import {
  bestWorkSet,
  compareWithPrevious,
  computeRecords,
  estimateOneRm,
  exerciseVolumeKg,
  hasNewRecords,
  lastTimeForStep,
  prefillForStep,
  setVolumeKg,
  summarizeSession,
  type PastSet,
} from "./session-records";
import { buildPlan } from "./session-plan";

function segment(
  options: Partial<PerformedSegment> & { reps?: number; weightKg?: number | null } = {}
): PerformedSegment {
  return {
    variantId: null,
    reps: null,
    weightKg: null,
    durationSec: null,
    distanceM: null,
    ...options,
  };
}

function pastSet(
  options: Partial<PastSet> & { sessionId: string; segments: PerformedSegment[] }
): PastSet {
  return {
    startedAt: "2026-01-01T10:00:00.000Z",
    exerciseId: "exercise-1",
    setIndex: 0,
    kind: "work",
    feeling: null,
    rpe: null,
    ...options,
  };
}

const tracking = new Map([["exercise-1", "weight_reps" as const]]);

describe("volume", () => {
  test("sums weight × reps over every segment", () => {
    expect(
      setVolumeKg([segment({ weightKg: 40, reps: 10 }), segment({ weightKg: 20, reps: 8 })])
    ).toBe(560);
    expect(setVolumeKg([segment({ weightKg: null, reps: 10 })])).toBe(0);
  });

  test("only work sets of weight+reps exercises count", () => {
    const sets = [
      pastSet({ sessionId: "s1", kind: "warmup", segments: [segment({ weightKg: 100, reps: 5 })] }),
      pastSet({ sessionId: "s1", segments: [segment({ weightKg: 40, reps: 10 })] }),
    ];
    expect(exerciseVolumeKg(sets, "weight_reps")).toBe(400);
    expect(exerciseVolumeKg(sets, "reps")).toBe(0);
  });
});

describe("one-rep max", () => {
  test("uses Epley only for 1–12 reps at a positive load", () => {
    expect(estimateOneRm(100, 1)).toBeCloseTo(103.33, 1);
    expect(estimateOneRm(100, 12)).toBeCloseTo(140, 5);
    expect(estimateOneRm(100, 13)).toBeNull();
    expect(estimateOneRm(0, 5)).toBeNull();
    expect(estimateOneRm(-10, 5)).toBeNull();
    expect(estimateOneRm(null, 5)).toBeNull();
  });
});

describe("computeRecords", () => {
  const warmup = pastSet({
    sessionId: "s1",
    kind: "warmup",
    segments: [segment({ weightKg: 100, reps: 1 })],
  });
  const first = pastSet({
    sessionId: "s1",
    segments: [segment({ weightKg: 40, reps: 10 }), segment({ weightKg: 20, reps: 8 })],
  });
  const variantA = pastSet({
    sessionId: "s2",
    startedAt: "2026-01-02T10:00:00.000Z",
    segments: [segment({ variantId: "v1", weightKg: 50, reps: 5 })],
  });
  const variantB = pastSet({
    sessionId: "s2",
    startedAt: "2026-01-02T10:00:00.000Z",
    segments: [segment({ variantId: "v1", weightKg: 30, reps: 12 })],
  });
  const sets = [warmup, first, variantA, variantB];

  test("ignores warmups and keeps the strongest entry of each kind", () => {
    const records = computeRecords(sets, "weight_reps");
    expect(records.maxWeightKg?.value).toBe(50);
    expect(records.maxWeightKg?.sessionId).toBe("s2");
    expect(records.maxReps?.value).toBe(12);
    expect(records.bestOneRm?.value).toBeCloseTo(58.33, 1);
    expect(records.maxSessionVolume?.value).toBe(610);
    expect(records.maxSessionVolume?.sessionId).toBe("s2");
    expect(records.maxRepsAtWeight.map((entry) => entry.value)).toEqual([5, 10, 12, 8]);
  });

  test("keeps variant records separate", () => {
    const records = computeRecords(sets, "weight_reps");
    const variant = records.byVariant.v1;
    expect(variant.maxWeightKg?.value).toBe(50);
    expect(variant.maxReps?.value).toBe(12);
    expect(variant.maxSessionVolume?.value).toBe(610);
    expect(variant.maxRepsAtWeight).toHaveLength(2);
    expect(Object.keys(records.byVariant)).toEqual(["v1"]);
  });

  test("tracks duration and distance exercises", () => {
    const duration = computeRecords(
      [pastSet({ sessionId: "s1", segments: [segment({ durationSec: 75 })] })],
      "duration"
    );
    expect(duration.maxDurationSec?.value).toBe(75);
    expect(duration.maxWeightKg).toBeNull();

    const distance = computeRecords(
      [pastSet({ sessionId: "s1", segments: [segment({ distanceM: 1200 })] })],
      "distance"
    );
    expect(distance.maxDistanceM?.value).toBe(1200);
  });

  test("bestWorkSet ranks by the tracking type", () => {
    expect(bestWorkSet(sets, "weight_reps")?.value).toBe(400);
    expect(bestWorkSet(sets, "reps")?.value).toBe(12);
    expect(bestWorkSet([], "reps")).toBeNull();
  });
});

test("hasNewRecords is true only when the new session beats the past", () => {
  const before = [pastSet({ sessionId: "old", segments: [segment({ weightKg: 40, reps: 10 })] })];
  const beaten = [pastSet({ sessionId: "new", segments: [segment({ weightKg: 45, reps: 10 })] })];
  const equal = [pastSet({ sessionId: "new", segments: [segment({ weightKg: 40, reps: 10 })] })];

  expect(hasNewRecords(beaten, before, "weight_reps")).toBe(true);
  expect(hasNewRecords(equal, before, "weight_reps")).toBe(false);
  expect(hasNewRecords(beaten, [], "weight_reps")).toBe(true);
});

describe("prefill and last time", () => {
  const snapshot: SessionSnapshot = {
    templateId: null,
    name: "Push",
    note: null,
    blocks: [
      {
        id: "block-1",
        kind: "single",
        rounds: 1,
        restAfterBlockSec: 0,
        items: [
          {
            id: "item-1",
            exerciseId: "exercise-1",
            note: null,
            restSec: null,
            fallbackVariantId: "new-variant",
            sets: [
              {
                id: "set-1",
                kind: "work",
                restSec: null,
                target: { reps: 12, weightKg: 42, durationSec: null, distanceM: null },
              },
              {
                id: "set-2",
                kind: "work",
                restSec: null,
                target: { reps: 10, weightKg: 45, durationSec: null, distanceM: null },
              },
            ],
          },
        ],
      },
    ],
  };
  const plan = buildPlan(snapshot);
  const item = snapshot.blocks[0].items[0];

  test("uses the same set position, then the latest work set, then the target", () => {
    const first = pastSet({
      sessionId: "old",
      setIndex: 0,
      segments: [segment({ variantId: "old-variant", weightKg: 50, reps: 6 })],
    });
    const second = pastSet({
      sessionId: "old",
      setIndex: 1,
      segments: [segment({ variantId: "old-variant", weightKg: 55, reps: 4 })],
    });

    const prefilled = prefillForStep(plan[1], item, [first, second]);
    expect(prefilled.segments[0].weightKg).toBe(55);
    expect(prefilled.segments[0].variantId).toBe("new-variant");
    expect(prefilled.variantId).toBe("new-variant");

    const fallback = prefillForStep(plan[1], item, [first]);
    expect(fallback.segments[0].weightKg).toBe(50);

    const target = prefillForStep(plan[1], item, []);
    expect(target.segments[0].reps).toBe(10);
    expect(target.segments[0].weightKg).toBe(45);
  });

  test("lastTime prefers the same set position, then any work set", () => {
    const first = pastSet({ sessionId: "old", setIndex: 0, segments: [segment({ reps: 10 })] });
    const second = pastSet({ sessionId: "old", setIndex: 1, segments: [segment({ reps: 8 })] });

    expect(lastTimeForStep(plan[1], [first, second])?.segments[0].reps).toBe(8);
    expect(lastTimeForStep(plan[1], [first])?.segments[0].reps).toBe(10);
    expect(lastTimeForStep(plan[0], [])).toBeNull();
  });
});

test("summarizeSession counts exercises, work sets and weight+reps volume", () => {
  const performed = [
    {
      exerciseId: "exercise-1",
      sets: [
        pastSet({
          sessionId: "s1",
          kind: "warmup",
          segments: [segment({ weightKg: 100, reps: 5 })],
        }),
        pastSet({ sessionId: "s1", segments: [segment({ weightKg: 40, reps: 10 })] }),
      ],
    },
    {
      exerciseId: "exercise-2",
      sets: [pastSet({ sessionId: "s1", segments: [segment({ reps: 15 })] })],
    },
  ];
  const totals = summarizeSession(performed, new Map([["exercise-1", "weight_reps" as const]]));
  expect(totals).toEqual({ exerciseCount: 2, workSetCount: 2, volumeKg: 400 });
});

test("compareWithPrevious only compares shared exercises", () => {
  const current = [
    {
      exerciseId: "exercise-1",
      sets: [pastSet({ sessionId: "new", segments: [segment({ weightKg: 45, reps: 10 })] })],
    },
    {
      exerciseId: "exercise-3",
      sets: [pastSet({ sessionId: "new", segments: [segment({ weightKg: 20, reps: 10 })] })],
    },
  ];
  const previous = [
    {
      exerciseId: "exercise-1",
      sets: [pastSet({ sessionId: "old", segments: [segment({ weightKg: 40, reps: 10 })] })],
    },
  ];
  const rows = compareWithPrevious(current, previous, tracking);
  expect(rows).toHaveLength(1);
  expect(rows[0].volumeDeltaKg).toBe(50);
  expect(rows[0].bestSetDelta).toBe(50);
});
