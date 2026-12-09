import { describe, expect, test } from "bun:test";
import type { PerformedSegment, TrackingType } from "@template/contracts";
import { createElement as h } from "react";

import { setupNativeMocks } from "./rn-test-setup";

await setupNativeMocks();

const { render } = await import("@testing-library/react-native");
const { SegmentEditor } = await import("../segment-editor");

function segment(overrides: Partial<PerformedSegment> = {}): PerformedSegment {
  return {
    variantId: null,
    reps: null,
    weightKg: null,
    durationSec: null,
    distanceM: null,
    ...overrides,
  };
}

function renderEditor(trackingType: TrackingType, segments: PerformedSegment[]) {
  return render(
    h(SegmentEditor, {
      segments,
      trackingType,
      variantLabels: new Map<string, string>(),
      onChange: () => {},
      onRemove: () => {},
      onOpenVariant: () => {},
    })
  );
}

describe("SegmentEditor fields per tracking type", () => {
  test("weight and reps show both values", () => {
    const result = renderEditor("weight_reps", [segment({ weightKg: 42.5, reps: 10 })]);

    expect(result.getByText("Poids (kg)")).toBeTruthy();
    expect(result.getByText("42,5")).toBeTruthy();
    expect(result.getByText("Répétitions")).toBeTruthy();
    expect(result.getByText("10")).toBeTruthy();
  });

  test("bodyweight keeps the optional charge field", () => {
    const result = renderEditor("bodyweight_reps", [segment({ reps: 8 })]);

    expect(result.getByText("Poids (kg)")).toBeTruthy();
    expect(result.getByText("—")).toBeTruthy();
    expect(result.getByText("Répétitions")).toBeTruthy();
    expect(result.getByText("8")).toBeTruthy();
  });

  test("reps only hides weight", () => {
    const result = renderEditor("reps", [segment({ reps: 12 })]);

    expect(result.queryByText("Poids (kg)")).toBeNull();
    expect(result.getByText("Répétitions")).toBeTruthy();
    expect(result.getByText("12")).toBeTruthy();
  });

  test("duration shows a clock", () => {
    const result = renderEditor("duration", [segment({ durationSec: 125 })]);

    expect(result.getByText("Durée (s)")).toBeTruthy();
    expect(result.getByText("2:05")).toBeTruthy();
  });

  test("distance shows meters", () => {
    const result = renderEditor("distance", [segment({ distanceM: 1500 })]);

    expect(result.getByText("Distance (m)")).toBeTruthy();
    expect(result.getByText(/1\s500/)).toBeTruthy();
  });

  test("segment headers appear only when there is more than one segment", () => {
    const single = renderEditor("reps", [segment({ reps: 5 })]);
    expect(single.queryByText("Segment 1")).toBeNull();

    const multiple = renderEditor("reps", [segment({ reps: 5 }), segment({ reps: 5 })]);
    expect(multiple.getByText("Segment 1")).toBeTruthy();
    expect(multiple.getByText("Segment 2")).toBeTruthy();
  });
});
