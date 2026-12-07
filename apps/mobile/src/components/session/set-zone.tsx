import type { PerformedSegment, TrackingType } from "@template/contracts";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import type { PastSet } from "@/domain/session-records";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

import { SegmentEditor } from "./segment-editor";
import { emptySegment, segmentsSummary } from "./session-values";

interface SetZoneProps {
  trackingType: TrackingType;
  segments: PerformedSegment[];
  variantLabels: Map<string, string>;
  lastTime: PastSet | null;
  exerciseAvailable: boolean;
  saving: boolean;
  error: string | null;
  onChangeSegments: (segments: PerformedSegment[]) => void;
  onOpenVariant: (index: number) => void;
  onValidate: () => void;
}

/** Bottom work area for the current, not-yet-validated set. */
export function SetZone({
  trackingType,
  segments,
  variantLabels,
  lastTime,
  exerciseAvailable,
  saving,
  error,
  onChangeSegments,
  onOpenVariant,
  onValidate,
}: SetZoneProps) {
  const theme = useTheme();

  function update(index: number, segment: PerformedSegment) {
    onChangeSegments(segments.map((value, position) => (position === index ? segment : value)));
  }

  function remove(index: number) {
    if (segments.length <= 1) return;
    onChangeSegments(segments.filter((_value, position) => position !== index));
  }

  function add() {
    const previous = segments[segments.length - 1] ?? emptySegment();
    onChangeSegments([...segments, { ...previous }]);
  }

  return (
    <View style={styles.container}>
      <View style={styles.lastTime}>
        <Text style={[styles.lastTimeLabel, { color: theme.textSecondary }]}>
          {lastTime ? labels.session.lastTimeTitle : labels.session.firstTime}
        </Text>
        {lastTime ? (
          <Text style={[styles.lastTimeValue, { color: theme.textSecondary }]} numberOfLines={2}>
            {segmentsSummary(lastTime.segments, trackingType)}
            {lastTime.segments[0]?.variantId
              ? ` · ${variantLabels.get(lastTime.segments[0].variantId) ?? ""}`
              : ""}
            {lastTime.feeling !== null ? ` · ${labels.history.feeling} ${lastTime.feeling}/5` : ""}
            {lastTime.rpe !== null ? ` · ${labels.history.rpe} ${lastTime.rpe}` : ""}
          </Text>
        ) : null}
        {!exerciseAvailable ? (
          <Text style={[styles.lastTimeValue, { color: theme.textSecondary }]}>
            {labels.session.unavailableExercise}
          </Text>
        ) : null}
      </View>

      <SegmentEditor
        segments={segments}
        trackingType={trackingType}
        variantLabels={variantLabels}
        onChange={update}
        onRemove={remove}
        onOpenVariant={onOpenVariant}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={labels.session.addSegment}
        onPress={add}
        style={({ pressed }) => [
          styles.addSegment,
          { borderColor: theme.border },
          pressed && { opacity: 0.6 },
        ]}
      >
        <Text style={[styles.addSegmentLabel, { color: theme.text }]}>
          {labels.session.addSegment}
        </Text>
      </Pressable>

      {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}

      <Button label={labels.session.validateAction} onPress={onValidate} loading={saving} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.two,
  },
  lastTime: {
    gap: 2,
  },
  lastTimeLabel: {
    fontSize: FontSizes.xs,
    fontWeight: 700,
    textTransform: "uppercase",
  },
  lastTimeValue: {
    fontSize: FontSizes.sm,
    lineHeight: 18,
    fontVariant: ["tabular-nums"],
  },
  addSegment: {
    minHeight: MinTouchTarget,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  addSegmentLabel: {
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  error: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
  },
});
