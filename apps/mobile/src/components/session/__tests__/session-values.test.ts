import { describe, expect, test } from "bun:test";
import type { TrackingType } from "@template/contracts";

import { labels } from "@/i18n/labels.fr";

import { fieldsFor, formatFieldValue } from "../session-values";

function fieldNames(trackingType: TrackingType): string[] {
  return fieldsFor(trackingType).map((field) => field.field);
}

describe("fieldsFor", () => {
  test("weight and reps always show both fields", () => {
    expect(fieldNames("weight_reps")).toEqual(["weightKg", "reps"]);
  });

  test("bodyweight also shows an optional signed weight field", () => {
    const fields = fieldsFor("bodyweight_reps");
    expect(fieldNames("bodyweight_reps")).toEqual(["weightKg", "reps"]);
    expect(fields[0]?.label).toBe(labels.session.weight);
    expect(fields[0]?.allowNegative).toBe(true);
  });

  test("reps only", () => {
    expect(fieldNames("reps")).toEqual(["reps"]);
  });

  test("duration uses a clock field", () => {
    const fields = fieldsFor("duration");
    expect(fieldNames("duration")).toEqual(["durationSec"]);
    expect(fields[0]?.duration).toBe(true);
    expect(fields[0]?.step).toBe(5);
  });

  test("distance uses meters", () => {
    const fields = fieldsFor("distance");
    expect(fieldNames("distance")).toEqual(["distanceM"]);
    expect(fields[0]?.unit).toBe("m");
  });
});

describe("formatFieldValue", () => {
  test("keeps every tracking type visible", () => {
    const weight = fieldsFor("weight_reps")[0];
    const reps = fieldsFor("weight_reps")[1];
    const duration = fieldsFor("duration")[0];
    const distance = fieldsFor("distance")[0];

    expect(weight && formatFieldValue(weight, 42.5)).toBe("42,5");
    expect(reps && formatFieldValue(reps, 10)).toBe("10");
    expect(duration && formatFieldValue(duration, 125)).toBe("2:05");
    expect(distance && formatFieldValue(distance, 1500).replace(/\s/g, " ")).toBe("1 500");
  });

  test("an empty value is a dash, never a blank field", () => {
    const weight = fieldsFor("bodyweight_reps")[0];
    expect(weight && formatFieldValue(weight, null)).toBe("—");
  });
});
