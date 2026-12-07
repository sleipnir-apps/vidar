import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { FontSizes, Radius, Spacing } from "@/constants/theme";
import type { LocalExercise } from "@/db/rows";
import { useMediaUri } from "@/features/media/use-media-uri";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

interface ExercisePreviewSheetProps {
  /** `null` keeps the sheet closed. */
  exercise: LocalExercise | null;
  onClose: () => void;
}

/**
 * Read-only exercise detail shown over the current screen. It keeps the list
 * underneath mounted, so closing it returns to the same scroll position.
 */
export function ExercisePreviewSheet({ exercise, onClose }: ExercisePreviewSheetProps) {
  const theme = useTheme();
  const { uri } = useMediaUri(exercise?.id, exercise?.gifUrl, "gif");

  if (!exercise) return null;

  const steps =
    exercise.instructionSteps.length > 0
      ? exercise.instructionSteps
      : exercise.instructions
        ? [exercise.instructions]
        : [];

  return (
    <BottomSheet
      visible
      onClose={onClose}
      title={exercise.name}
      footer={<Button label={labels.common.back} variant="secondary" onPress={onClose} />}
    >
      <View style={[styles.media, { backgroundColor: theme.surface }]}>
        {uri ? (
          <Image source={{ uri }} style={styles.gif} contentFit="contain" />
        ) : (
          <View style={styles.placeholder}>
            <Ionicons name="image-outline" size={40} color={theme.textSecondary} />
            <Text style={[styles.muted, { color: theme.textSecondary }]}>
              {labels.exercises.detail.mediaPlaceholder}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.badges}>
        <Pill label={exercise.bodyPart} />
        <Pill label={exercise.equipment} />
        <Pill label={labels.exercises.tracking[exercise.trackingType]} />
      </View>

      <MetadataRow label={labels.exercises.filterValues.type} value={exercise.type} />
      <MetadataRow label={labels.exercises.filterValues.target} value={exercise.target} />
      {exercise.secondaryMuscles.length > 0 ? (
        <MetadataRow
          label={labels.exercises.filterValues.muscle}
          value={exercise.secondaryMuscles.join(", ")}
        />
      ) : null}

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          {labels.exercises.detail.instructions}
        </Text>
        {steps.length > 0 ? (
          steps.map((step, index) => (
            <View key={`${index}-${step}`} style={styles.step}>
              <Text style={[styles.stepNumber, { color: theme.textSecondary }]}>{index + 1}</Text>
              <Text style={[styles.stepText, { color: theme.text }]}>{step}</Text>
            </View>
          ))
        ) : (
          <Text style={[styles.muted, { color: theme.textSecondary }]}>
            {labels.exercises.detail.noInstructions}
          </Text>
        )}
      </View>
    </BottomSheet>
  );
}

function MetadataRow({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={styles.metadataRow}>
      <Text style={[styles.metadataLabel, { color: theme.textSecondary }]}>{label}</Text>
      <Text style={[styles.metadataValue, { color: theme.text }]} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  media: {
    height: 220,
    borderRadius: Radius.lg,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  gif: {
    width: "100%",
    height: "100%",
  },
  placeholder: {
    alignItems: "center",
    gap: Spacing.two,
    padding: Spacing.three,
  },
  badges: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  metadataRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: Spacing.three,
  },
  metadataLabel: {
    fontSize: FontSizes.sm,
  },
  metadataValue: {
    flex: 1,
    textAlign: "right",
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  section: {
    gap: Spacing.two,
  },
  sectionTitle: {
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
  step: {
    flexDirection: "row",
    gap: Spacing.three,
    alignItems: "flex-start",
  },
  stepNumber: {
    width: 20,
    fontSize: FontSizes.md,
    fontWeight: 700,
    fontVariant: ["tabular-nums"],
    textAlign: "right",
  },
  stepText: {
    flex: 1,
    fontSize: FontSizes.md,
    lineHeight: 22,
  },
  muted: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
    textAlign: "center",
  },
});
