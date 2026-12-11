import { Ionicons } from "@expo/vector-icons";
import type { PerformedSegment, PerformedSet, TrackingType } from "@template/contracts";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { LabeledInput } from "@/components/ui/labeled-input";
import { FontSizes, MinTouchTarget, Radius, Spacing } from "@/constants/theme";
import type { RatingValues } from "@/domain/session-plan";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

import { RpeSlider } from "./rpe-slider";
import { SegmentEditor } from "./segment-editor";
import { emptySegment } from "./session-values";

interface RatingZoneProps {
  set: PerformedSet;
  trackingType: TrackingType;
  note: string | null;
  variantLabels: Map<string, string>;
  saving: boolean;
  addingSet: boolean;
  error: string | null;
  onOpenVariant: (index: number) => void;
  onOk: (values: RatingValues) => void;
  onAddSet: (values: RatingValues) => void;
}

/** Rating pane shown once a set is validated; never blocks the rest timer. */
export function RatingZone({
  set,
  trackingType,
  note,
  variantLabels,
  saving,
  addingSet,
  error,
  onOpenVariant,
  onOk,
  onAddSet,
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

  function values(): RatingValues {
    return {
      segments,
      feeling,
      rpe,
      note: noteValue.trim() ? noteValue.trim() : null,
    };
  }

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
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

        <View style={styles.field}>
          <Text style={[styles.label, { color: theme.textSecondary }]}>
            {labels.session.ratingFeeling}
          </Text>
          <View style={styles.feelings}>
            {labels.session.feelingsEmojis.map((emoji, index) => {
              const selected = feeling === index + 1;
              return (
                <Pressable
                  key={emoji}
                  accessibilityRole="button"
                  accessibilityLabel={labels.session.feelings[index]}
                  accessibilityState={{ selected }}
                  onPress={() => setFeeling(selected ? null : index + 1)}
                  style={[
                    styles.feeling,
                    {
                      backgroundColor: selected ? theme.inverted : theme.surface,
                      borderColor: selected ? theme.inverted : theme.border,
                    },
                  ]}
                >
                  <Text style={styles.feelingEmoji}>{emoji}</Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={[styles.feelingLabel, { color: theme.textSecondary }]}>
            {feeling === null ? "" : labels.session.feelings[feeling - 1]}
          </Text>
        </View>

        <RpeSlider value={rpe} onChange={setRpe} />

        <LabeledInput
          label={labels.session.ratingNote}
          optional={labels.common.optional}
          value={noteValue}
          onChangeText={setNoteValue}
          placeholder={labels.session.ratingNote}
          multiline
        />

        {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
      </ScrollView>

      <View style={styles.footer}>
        <Button label={labels.session.ratingOk} loading={saving} onPress={() => onOk(values())} />
        <Button
          label={labels.session.addSetAfter}
          variant="secondary"
          loading={addingSet}
          onPress={() => onAddSet(values())}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexShrink: 1,
    minHeight: 0,
    gap: Spacing.two,
  },
  body: {
    flexShrink: 1,
    minHeight: 0,
  },
  bodyContent: {
    gap: Spacing.two,
    paddingBottom: Spacing.one,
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
    gap: Spacing.one,
  },
  field: {
    gap: Spacing.one,
  },
  label: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
  },
  feelings: {
    flexDirection: "row",
    gap: Spacing.one,
  },
  feeling: {
    flex: 1,
    height: MinTouchTarget,
    borderRadius: Radius.sm,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  feelingEmoji: {
    fontSize: 20,
  },
  feelingLabel: {
    minHeight: 18,
    fontSize: FontSizes.xs,
    textAlign: "center",
  },
  error: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
  },
});
