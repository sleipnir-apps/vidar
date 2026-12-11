import { describe, expect, test } from "bun:test";
import type { TemplateBlock, TemplateItem, TemplateSet } from "@template/contracts";

import { diffTemplateExercises } from "./template-diff";

function set(id: string, weightKg: number | null): TemplateSet {
  return {
    id,
    kind: "work",
    restSec: null,
    target: { reps: 10, weightKg, durationSec: null, distanceM: null },
  };
}

function item(id: string, exerciseId: string, sets: TemplateSet[]): TemplateItem {
  return { id, exerciseId, note: null, restSec: null, fallbackVariantId: null, sets };
}

function single(id: string, exerciseId: string, weightKg = 40): TemplateBlock {
  return {
    id,
    kind: "single",
    rounds: 1,
    restAfterBlockSec: 60,
    items: [item(`${id}-item`, exerciseId, [set(`${id}-set`, weightKg)])],
  };
}

describe("diffTemplateExercises", () => {
  test("reports no change for the same exercises in the same order", () => {
    const template = [single("b1", "ex-a"), single("b2", "ex-b")];
    const session = [single("b1", "ex-a"), single("b2", "ex-b")];

    expect(diffTemplateExercises(template, session)).toEqual({
      added: [],
      removed: [],
      reordered: false,
      changed: false,
    });
  });

  test("ignores weights, targets and set counts", () => {
    const session = [
      {
        ...single("b1", "ex-a", 82.5),
        items: [item("b1-item", "ex-a", [set("s1", 82.5), set("s2", 60)])],
      },
    ];

    const diff = diffTemplateExercises([single("b1", "ex-a", 40)], session);

    expect(diff.changed).toBe(false);
  });

  test("reports added and removed exercises", () => {
    const diff = diffTemplateExercises(
      [single("b1", "ex-a"), single("b2", "ex-b")],
      [single("b1", "ex-a"), single("b3", "ex-c")]
    );

    expect(diff.added).toEqual(["ex-c"]);
    expect(diff.removed).toEqual(["ex-b"]);
    expect(diff.reordered).toBe(false);
    expect(diff.changed).toBe(true);
  });

  test("detects reordering of the same exercises", () => {
    const diff = diffTemplateExercises(
      [single("b1", "ex-a"), single("b2", "ex-b")],
      [single("b1", "ex-b"), single("b2", "ex-a")]
    );

    expect(diff.added).toEqual([]);
    expect(diff.removed).toEqual([]);
    expect(diff.reordered).toBe(true);
    expect(diff.changed).toBe(true);
  });

  test("treats a duplicated exercise as one addition", () => {
    const diff = diffTemplateExercises(
      [single("b1", "ex-a")],
      [single("b1", "ex-a"), single("b2", "ex-a")]
    );

    expect(diff.added).toEqual(["ex-a"]);
    expect(diff.removed).toEqual([]);
    expect(diff.changed).toBe(true);
  });

  test("flattens superset blocks when comparing", () => {
    const superset: TemplateBlock = {
      id: "b1",
      kind: "superset",
      rounds: 2,
      restAfterBlockSec: 90,
      items: [
        item("i1", "ex-a", [set("s1", 40), set("s2", 40)]),
        item("i2", "ex-b", [set("s3", 30), set("s4", 30)]),
      ],
    };
    const reordered: TemplateBlock = {
      ...superset,
      items: [superset.items[1]!, superset.items[0]!],
    };

    const diff = diffTemplateExercises([superset], [reordered]);

    expect(diff.added).toEqual([]);
    expect(diff.removed).toEqual([]);
    expect(diff.reordered).toBe(true);
    expect(diff.changed).toBe(true);
  });
});
