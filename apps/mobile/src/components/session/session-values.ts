import type { PerformedSegment, SetTarget, TrackingType } from "@template/contracts";

import { formatDistance } from "@/domain/format";
import { labels } from "@/i18n/labels.fr";

export type SegmentField = "weightKg" | "reps" | "durationSec" | "distanceM";

export interface SegmentFieldConfig {
  field: SegmentField;
  step: number;
  integer: boolean;
  label: string;
  unit: string;
  duration: boolean;
  /** Weight can be negative when it represents assistance. */
  allowNegative?: boolean;
}

/**
 * Fields shown for one tracking type. Weight is always present for both
 * weighted and bodyweight exercises: bodyweight simply starts empty (optional
 * signed charge) instead of disappearing.
 */
export function fieldsFor(trackingType: TrackingType): SegmentFieldConfig[] {
  const weight: SegmentFieldConfig = {
    field: "weightKg",
    step: 2.5,
    integer: false,
    label: labels.session.weight,
    unit: "kg",
    duration: false,
    allowNegative: true,
  };
  const reps: SegmentFieldConfig = {
    field: "reps",
    step: 1,
    integer: true,
    label: labels.session.reps,
    unit: "",
    duration: false,
  };

  switch (trackingType) {
    case "weight_reps":
      return [weight, reps];
    case "bodyweight_reps":
      return [weight, reps];
    case "reps":
      return [reps];
    case "duration":
      return [
        {
          field: "durationSec",
          step: 5,
          integer: true,
          label: labels.session.durationField,
          unit: "",
          duration: true,
        },
      ];
    case "distance":
      return [
        {
          field: "distanceM",
          step: 10,
          integer: false,
          label: labels.session.distanceField,
          unit: "m",
          duration: false,
        },
      ];
  }
}

/** Best-effort tracking type for a planned set when the exercise is gone. */
export function inferTrackingType(target: SetTarget): TrackingType {
  if (target.durationSec !== null) return "duration";
  if (target.distanceM !== null) return "distance";
  if (target.weightKg !== null) return "weight_reps";
  return "reps";
}

export function emptySegment(variantId: string | null = null): PerformedSegment {
  return {
    variantId,
    reps: null,
    weightKg: null,
    durationSec: null,
    distanceM: null,
  };
}

export function hasValue(segment: PerformedSegment): boolean {
  return (
    segment.reps !== null ||
    segment.weightKg !== null ||
    segment.durationSec !== null ||
    segment.distanceM !== null
  );
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}

export function parseClock(text: string): number | null {
  const trimmed = text.trim().replace(",", ".");
  if (!trimmed) return null;
  if (trimmed.includes(":")) {
    const [minutes, seconds] = trimmed.split(":");
    const parsedMinutes = Number(minutes);
    const parsedSeconds = Number(seconds);
    if (!Number.isFinite(parsedMinutes) && !Number.isFinite(parsedSeconds)) return null;
    return Math.max(
      0,
      Math.round((Number.isFinite(parsedMinutes) ? parsedMinutes : 0) * 60) +
        (Number.isFinite(parsedSeconds) ? parsedSeconds : 0)
    );
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : null;
}

function formatNumber(value: number, integer: boolean): string {
  if (integer) return String(Math.round(value));
  return value.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
}

/** Large value shown in a stepper, without its unit. */
export function formatFieldValue(field: SegmentFieldConfig, value: number | null): string {
  if (value === null) return "—";
  if (field.duration) return formatClock(value);
  return formatNumber(value, field.integer);
}

/** One segment as a compact read-only sentence. */
export function segmentSummary(segment: PerformedSegment, trackingType: TrackingType): string {
  switch (trackingType) {
    case "weight_reps": {
      if (segment.weightKg === null && segment.reps === null) return labels.session.toDefine;
      return `${
        segment.weightKg === null
          ? labels.session.toDefine
          : `${formatNumber(segment.weightKg, false)} kg`
      } × ${segment.reps ?? labels.session.toDefine}`;
    }
    case "bodyweight_reps":
    case "reps":
      return segment.reps === null ? labels.session.toDefine : `${segment.reps} reps`;
    case "duration":
      return segment.durationSec === null
        ? labels.session.toDefine
        : formatClock(segment.durationSec);
    case "distance":
      return segment.distanceM === null
        ? labels.session.toDefine
        : formatDistance(segment.distanceM);
  }
}

export function segmentsSummary(segments: PerformedSegment[], trackingType: TrackingType): string {
  return segments.map((segment) => segmentSummary(segment, trackingType)).join(" + ");
}

/** Signed value for comparisons, e.g. "+12,5 kg" or "−3 reps". */
export function formatSigned(value: number, unit: string): string {
  const rounded = Math.round(value * 100) / 100;
  const sign = rounded > 0 ? "+" : rounded < 0 ? "−" : "";
  return `${sign}${formatNumber(Math.abs(rounded), Number.isInteger(rounded))}${unit ? ` ${unit}` : ""}`;
}
