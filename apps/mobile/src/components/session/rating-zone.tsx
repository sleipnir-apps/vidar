import type { PerformedSegment, PerformedSet, TrackingType } from "@template/contracts";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { LabeledInput } from "@/components/ui/labeled-input";
import { Pill } from "@/components/ui/pill";
import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import type { RatingValues } from "@/domain/session-plan";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

import { SegmentEditor } from "./segment-editor";
import { emptySegment } from "./session-values";

interface RatingZoneProps {
  set: PerformedSet;
  trackingType: TrackingType;
  note: string | null;
  variantLabels: Map<string, string>;
  saving: boolean;
  error: string | null;
  onOpenVariant: (index: number) => void;
  onOk: (values: RatingValues) => void;
}

/** Rating pane shown once a set is validated; never blocks the rest timer. */
export function RatingZone({
  set,
  trackingType,
  note,
  variantLabels,
  saving,
  error,
  onOpenVariant,
  onOk,
}: RatingZoneProps) {
  const theme = useTheme();
  const [segments, setSegments] = useState<PerformedSegment[]>(set.segments);
  const [feeling, setFeeling] = useState<number | null>(set.feeling);
  const [rpe, setRpe] = useState<number | null>(set.rpe);
  const [noteValue, setNoteValue] = useState(note ?? "");

  function update(index: number, segment: PerformedSegment) {
    setSegments((current) =>
      current.map((value, position) => (position === index ? segment : value))
    );
  }

  function remove(index: number) {
    setSegments((current) =>
      current.length <= 1 ? current : current.filter((_value, position) => position !== index)
    );
  }

  function add() {
    setSegments((current) => [...current, { ...(current[current.length - 1] ?? emptySegment()) }]);
  }

  return (
    <View style={styles.container}>
      <Text style={[styles.title, { color: theme.text }]}>{labels.session.ratingTitle}</Text>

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

      <View style={styles.field}>
        <Text style={[styles.label, { color: theme.textSecondary }]}>
          {labels.session.ratingFeeling}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.pills}>
            {labels.session.feelings.map((label, index) => (
              <Pill
                key={label}
                label={label}
                selected={feeling === index + 1}
                onPress={() => setFeeling(feeling === index + 1 ? null : index + 1)}
              />
            ))}
          </View>
        </ScrollView>
      </View>

      <View style={styles.field}>
        <Text style={[styles.label, { color: theme.textSecondary }]}>
          {labels.session.ratingRpe}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.pills}>
            {Array.from({ length: 10 }, (_value, index) => index + 1).map((value) => (
              <Pill
                key={value}
                label={String(value)}
                selected={rpe === value}
                onPress={() => setRpe(rpe === value ? null : value)}
              />
            ))}
          </View>
        </ScrollView>
      </View>

      <LabeledInput
        label={labels.session.ratingNote}
        optional={labels.common.optional}
        value={noteValue}
        onChangeText={setNoteValue}
        placeholder={labels.session.ratingNote}
        multiline
      />

      {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}

      <Button
        label={labels.session.ratingOk}
        loading={saving}
        onPress={() =>
          onOk({
            segments,
            feeling,
            rpe,
            note: noteValue.trim() ? noteValue.trim() : null,
          })
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.two,
  },
  title: {
    fontSize: FontSizes.md,
    fontWeight: 700,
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
  field: {
    gap: Spacing.one,
  },
  label: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
  },
  pills: {
    flexDirection: "row",
    gap: Spacing.two,
  },
  error: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
  },
});
