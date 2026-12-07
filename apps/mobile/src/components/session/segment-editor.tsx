import { Ionicons } from "@expo/vector-icons";
import type { PerformedSegment, TrackingType } from "@template/contracts";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Swipeable } from "react-native-gesture-handler";

import { FontSizes, MinTouchTarget, Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

import { NumericStepper } from "./numeric-stepper";
import { fieldsFor, formatFieldValue, parseClock } from "./session-values";

interface SegmentEditorProps {
  segments: PerformedSegment[];
  trackingType: TrackingType;
  variantLabels: Map<string, string>;
  onChange: (index: number, segment: PerformedSegment) => void;
  onRemove: (index: number) => void;
  onOpenVariant: (index: number) => void;
}

/** Editable segments for one set, with swipe-to-delete above one segment. */
export function SegmentEditor({
  segments,
  trackingType,
  variantLabels,
  onChange,
  onRemove,
  onOpenVariant,
}: SegmentEditorProps) {
  const theme = useTheme();
  const fields = fieldsFor(trackingType);
  const canRemove = segments.length > 1;

  return (
    <View style={styles.container}>
      {segments.map((segment, index) => (
        <Swipeable
          key={index}
          enabled={canRemove}
          overshootRight={false}
          rightThreshold={MinTouchTarget}
          renderRightActions={() =>
            canRemove ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={labels.session.removeSegment}
                onPress={() => onRemove(index)}
                style={[styles.swipeDelete, { backgroundColor: theme.surfacePressed }]}
              >
                <Ionicons name="trash-outline" size={20} color={theme.text} />
                <Text style={[styles.swipeDeleteLabel, { color: theme.text }]}>
                  {labels.common.delete}
                </Text>
              </Pressable>
            ) : null
          }
        >
          <View style={[styles.segment, { backgroundColor: theme.background }]}>
            <View style={styles.header}>
              <Text style={[styles.title, { color: theme.textSecondary }]}>
                {labels.session.segment(index + 1)}
              </Text>
              {canRemove ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={labels.session.removeSegment}
                  onPress={() => onRemove(index)}
                  style={styles.deleteButton}
                >
                  <Ionicons name="trash-outline" size={18} color={theme.textSecondary} />
                </Pressable>
              ) : null}
            </View>

            <View style={styles.fields}>
              {fields.map((field) => (
                <NumericStepper
                  key={field.field}
                  label={field.label}
                  value={segment[field.field]}
                  step={field.step}
                  integer={field.integer}
                  unit={field.unit}
                  formatValue={(value) => formatFieldValue(field, value)}
                  parseValue={field.duration ? parseClock : undefined}
                  onChange={(value) => onChange(index, { ...segment, [field.field]: value })}
                />
              ))}
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${labels.session.variant} : ${
                segment.variantId
                  ? (variantLabels.get(segment.variantId) ?? "—")
                  : labels.session.variant
              }`}
              onPress={() => onOpenVariant(index)}
              style={({ pressed }) => [
                styles.variantRow,
                { borderColor: theme.border },
                pressed && { opacity: 0.6 },
              ]}
            >
              <Text style={[styles.variantLabel, { color: theme.textSecondary }]}>
                {labels.session.variant}
              </Text>
              <Text style={[styles.variantValue, { color: theme.text }]} numberOfLines={1}>
                {segment.variantId
                  ? (variantLabels.get(segment.variantId) ?? "—")
                  : labels.templateEditor.noFallbackVariant}
              </Text>
              <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
            </Pressable>
          </View>
        </Swipeable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.two,
  },
  segment: {
    gap: Spacing.two,
    borderRadius: Radius.md,
    paddingVertical: Spacing.one,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: Spacing.four,
  },
  title: {
    fontSize: FontSizes.xs,
    fontWeight: 700,
    textTransform: "uppercase",
  },
  deleteButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  fields: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  variantRow: {
    minHeight: MinTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  variantLabel: {
    fontSize: FontSizes.sm,
  },
  variantValue: {
    flex: 1,
    fontSize: FontSizes.sm,
    fontWeight: 600,
    textAlign: "right",
  },
  swipeDelete: {
    width: 96,
    marginLeft: Spacing.two,
    borderRadius: Radius.md,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.one,
  },
  swipeDeleteLabel: {
    fontSize: FontSizes.xs,
    fontWeight: 700,
  },
});
