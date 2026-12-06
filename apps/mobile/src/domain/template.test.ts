import { describe, expect, test } from "bun:test";
import type { WorkoutTemplateData } from "@template/contracts";

import {
  cloneTemplateData,
  countTemplateExercises,
  createDefaultSets,
  createSingleBlock,
  createTemplateItem,
  estimateTemplateDurationSec,
  validateTemplateDraft,
} from "./template";

function templateData(): WorkoutTemplateData {
  return {
    name: "Haut du corps",
    note: "Semaine 1",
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
            note: "Tempo 3-1-1",
            restSec: 60,
            fallbackVariantId: "variant-1",
            sets: [
              {
                id: "set-1",
                kind: "work",
                restSec: 90,
                target: { reps: 10, weightKg: 40, durationSec: null, distanceM: null },
              },
              {
                id: "set-2",
                kind: "work",
                restSec: null,
                target: { reps: 8, weightKg: 45, durationSec: null, distanceM: null },
              },
            ],
          },
        ],
      },
    ],
  };
}

describe("createDefaultSets", () => {
  test("pre-fills three work sets with tracking-specific targets", () => {
    const sets = createDefaultSets("weight_reps");
    expect(sets).toHaveLength(3);
    expect(sets.every((set) => set.kind === "work")).toBe(true);
    expect(sets[0].target.reps).toBe(10);
    expect(sets[0].target.weightKg).toBeNull();

    expect(createDefaultSets("duration")[0].target.durationSec).toBe(60);
    expect(createDefaultSets("distance")[0].target.distanceM).toBe(1000);
  });

  test("gives every set a distinct id", () => {
    const ids = createDefaultSets("reps").map((set) => set.id);
    expect(new Set(ids).size).toBe(3);
  });
});

test("createSingleBlock wraps one item with one round", () => {
  const item = createTemplateItem({ id: "exercise-1", trackingType: "reps" });
  expect(item.sets).toHaveLength(3);
  const block = createSingleBlock(item);
  expect(block.kind).toBe("single");
  expect(block.rounds).toBe(1);
  expect(block.items).toEqual([item]);
});

describe("cloneTemplateData", () => {
  test("deep-copies every id and target, sharing no reference", () => {
    const source = templateData();
    const clone = cloneTemplateData(source, " (copie)");

    expect(clone.name).toBe("Haut du corps (copie)");
    expect(clone.note).toBe(source.note);
    expect(clone.blocks[0]).not.toBe(source.blocks[0]);
    expect(clone.blocks[0].id).not.toBe(source.blocks[0].id);
    expect(clone.blocks[0].items[0]).not.toBe(source.blocks[0].items[0]);
    expect(clone.blocks[0].items[0].id).not.toBe(source.blocks[0].items[0].id);
    expect(clone.blocks[0].items[0].sets[0].id).not.toBe(source.blocks[0].items[0].sets[0].id);
    expect(clone.blocks[0].items[0].sets[0].target).not.toBe(
      source.blocks[0].items[0].sets[0].target
    );

    clone.blocks[0].items[0].sets[0].target.reps = 99;
    expect(source.blocks[0].items[0].sets[0].target.reps).toBe(10);
  });

  test("truncates an over-long duplicated name", () => {
    const source = { ...templateData(), name: "x".repeat(120) };
    expect(cloneTemplateData(source, " (copie)").name).toHaveLength(120);
  });
});

test("counts exercises across blocks", () => {
  const data = templateData();
  expect(countTemplateExercises(data.blocks)).toBe(1);
  data.blocks.push({
    ...data.blocks[0],
    id: "block-2",
    kind: "superset",
    rounds: 2,
    items: [data.blocks[0].items[0], { ...data.blocks[0].items[0], id: "item-2" }],
  });
  expect(countTemplateExercises(data.blocks)).toBe(3);
});

test("estimates duration including effort and rest", () => {
  expect(estimateTemplateDurationSec(templateData().blocks)).toBe(40 + 90 + 40 + 60);
});

describe("validateTemplateDraft", () => {
  test("accepts a complete template", () => {
    expect(validateTemplateDraft(templateData()).valid).toBe(true);
  });

  test("reports a missing name and empty blocks", () => {
    const result = validateTemplateDraft({ name: "  ", note: null, blocks: [] });
    expect(result.valid).toBe(false);
    expect(result.nameError).toBe("nameRequired");
    expect(result.general).toContain("blocksRequired");
  });

  test("checks block shapes", () => {
    const data = templateData();
    data.blocks[0].items.push({ ...data.blocks[0].items[0], id: "item-2" });
    expect(validateTemplateDraft(data).blockErrors["block-1"]).toBe("singleShape");

    data.blocks[0] = { ...data.blocks[0], kind: "superset", items: [data.blocks[0].items[0]] };
    expect(validateTemplateDraft(data).blockErrors["block-1"]).toBe("supersetShape");

    data.blocks[0] = {
      ...data.blocks[0],
      kind: "circuit",
      items: data.blocks[0].items.slice(0, 2),
    };
    expect(validateTemplateDraft(data).blockErrors["block-1"]).toBe("circuitShape");
  });

  test("requires at least one set and a target on work sets", () => {
    const data = templateData();
    data.blocks[0].items[0].sets = [];
    const noSets = validateTemplateDraft(data);
    expect(noSets.itemErrors["item-1"]).toBe("setsRequired");

    data.blocks[0].items[0].sets = [
      {
        id: "set-1",
        kind: "work",
        restSec: null,
        target: { reps: null, weightKg: null, durationSec: null, distanceM: null },
      },
    ];
    expect(validateTemplateDraft(data).setErrors["set-1"]).toBe("setTargetRequired");
  });

  test("allows a warmup set without targets", () => {
    const data = templateData();
    data.blocks[0].items[0].sets = [
      {
        id: "set-1",
        kind: "warmup",
        restSec: null,
        target: { reps: null, weightKg: null, durationSec: null, distanceM: null },
      },
    ];
    expect(validateTemplateDraft(data).valid).toBe(true);
  });
});
