import { Ionicons } from "@expo/vector-icons";
import type { PerformedSegment, TrackingType } from "@template/contracts";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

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
      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={[styles.lastTimeValue, { color: theme.textSecondary }]} numberOfLines={2}>
          {lastTime
            ? `${labels.session.lastTimeTitle} · ${segmentsSummary(
                lastTime.segments,
                trackingType
              )}${
                lastTime.segments[0]?.variantId
                  ? ` · ${variantLabels.get(lastTime.segments[0].variantId) ?? ""}`
                  : ""
              }${
                lastTime.feeling !== null
                  ? ` · ${labels.history.feeling} ${lastTime.feeling}/5`
                  : ""
              }${lastTime.rpe !== null ? ` · ${labels.history.rpe} ${lastTime.rpe}` : ""}`
            : trackingType === "weight_reps"
              ? `${labels.session.lastTimeTitle} · ${labels.session.toDefine}`
              : labels.session.firstTime}
        </Text>
        {!exerciseAvailable ? (
          <Text style={[styles.lastTimeValue, { color: theme.textSecondary }]}>
            {labels.session.unavailableExercise}
          </Text>
        ) : null}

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
          style={({ pressed }) => [styles.addSegment, pressed && { opacity: 0.6 }]}
        >
          <Ionicons name="add" size={18} color={theme.textSecondary} />
          <Text style={[styles.addSegmentLabel, { color: theme.textSecondary }]}>
            {labels.session.addSegment}
          </Text>
        </Pressable>
        <Text style={[styles.hint, { color: theme.textSecondary }]}>
          {labels.session.addSegmentHint}
        </Text>

        {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
      </ScrollView>

      <View style={styles.footer}>
        <Button label={labels.session.validateAction} onPress={onValidate} loading={saving} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.two,
  },
  body: {
    flexShrink: 1,
  },
  bodyContent: {
    gap: Spacing.two,
    paddingBottom: Spacing.one,
  },
  lastTimeValue: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
    fontVariant: ["tabular-nums"],
  },
  addSegment: {
    minHeight: MinTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.one,
  },
  addSegmentLabel: {
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  hint: {
    fontSize: FontSizes.xs,
    textAlign: "center",
  },
  footer: {
    paddingTop: Spacing.one,
  },
  error: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
  },
});
