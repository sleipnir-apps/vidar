import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ExerciseRecordsCard, bestSetLabel } from "@/components/exercise/exercise-records-card";
import { Pill } from "@/components/ui/pill";
import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import { bestWorkSet } from "@/domain/session-records";
import { formatDay, formatDayLabel } from "@/domain/format";
import { useExercise } from "@/features/exercises/use-exercises";
import { useVariants } from "@/features/exercises/use-exercise-mutations";
import { useMediaUri } from "@/features/media/use-media-uri";
import { useExerciseHistory, useExerciseRecords } from "@/features/sessions/use-live-session";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

interface ExerciseInfoModalProps {
  exerciseId: string;
  onClose: () => void;
}

/**
 * Read-only exercise sheet opened from the live screen. It is a modal so the
 * live tree stays mounted: current step, rest deadline and pending rating are
 * untouched while it is open.
 */
export function ExerciseInfoModal({ exerciseId, onClose }: ExerciseInfoModalProps) {
  const theme = useTheme();
  const { exercise, isLoading } = useExercise(exerciseId);
  const { variants } = useVariants(exerciseId);
  const media = useMediaUri(exercise?.id, exercise?.gifUrl, "gif");
  const history = useExerciseHistory(exerciseId);
  const records = useExerciseRecords(exerciseId, exercise?.trackingType);
  const variantLabels = new Map(variants.map((variant) => [variant.id, variant.label]));

  const steps =
    exercise && exercise.instructionSteps.length > 0
      ? exercise.instructionSteps
      : exercise?.instructions
        ? [exercise.instructions]
        : [];

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen">
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={labels.common.close}
            onPress={onClose}
            style={styles.close}
          >
            <Ionicons name="chevron-back" size={24} color={theme.text} />
          </Pressable>
          <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>
            {exercise?.name ?? labels.session.exerciseInfoTitle}
          </Text>
          <View style={styles.close} />
        </View>

        {isLoading ? (
          <View style={styles.centered}>
            <Text style={[styles.muted, { color: theme.textSecondary }]}>
              {labels.common.loading}
            </Text>
          </View>
        ) : !exercise ? (
          <View style={styles.centered}>
            <Text style={[styles.muted, { color: theme.textSecondary }]}>
              {labels.session.unavailableExercise}
            </Text>
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <View style={[styles.media, { backgroundColor: theme.surface }]}>
              {media.uri ? (
                <Image source={{ uri: media.uri }} style={styles.gif} contentFit="contain" />
              ) : (
                <View style={styles.mediaPlaceholder}>
                  <Ionicons name="image-outline" size={40} color={theme.textSecondary} />
                  <Text style={[styles.muted, { color: theme.textSecondary }]}>
                    {labels.session.previewPlaceholder}
                  </Text>
                </View>
              )}
            </View>

            <View style={styles.badges}>
              <Pill label={exercise.bodyPart} />
              <Pill label={exercise.equipment} />
              <Pill label={labels.exercises.tracking[exercise.trackingType]} />
            </View>

            <View style={[styles.metadata, { borderColor: theme.border }]}>
              <MetadataRow label={labels.exercises.filterValues.target} value={exercise.target} />
              {exercise.secondaryMuscles.length > 0 ? (
                <MetadataRow
                  label={labels.exercises.filterValues.muscle}
                  value={exercise.secondaryMuscles.join(", ")}
                />
              ) : null}
              <MetadataRow
                label={labels.exercises.filterValues.equipment}
                value={exercise.equipment}
              />
            </View>

            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                {labels.exercises.detail.instructions}
              </Text>
              {steps.length > 0 ? (
                steps.map((step, index) => (
                  <View key={`${index}-${step}`} style={styles.step}>
                    <Text style={[styles.stepNumber, { color: theme.textSecondary }]}>
                      {index + 1}
                    </Text>
                    <Text style={[styles.stepText, { color: theme.text }]}>{step}</Text>
                  </View>
                ))
              ) : (
                <Text style={[styles.mutedLeft, { color: theme.textSecondary }]}>
                  {labels.exercises.detail.noInstructions}
                </Text>
              )}
            </View>

            <View style={styles.section}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                {labels.history.exerciseHistoryTitle}
              </Text>
              {records.records ? (
                <ExerciseRecordsCard
                  records={records.records}
                  trackingType={exercise.trackingType}
                  variantLabels={variantLabels}
                />
              ) : null}
              {history.groups.length === 0 ? (
                <Text style={[styles.mutedLeft, { color: theme.textSecondary }]}>
                  {labels.history.exerciseHistoryEmpty}
                </Text>
              ) : (
                history.groups.slice(0, 20).map((group) => {
                  const best = bestWorkSet(group.sets, exercise.trackingType);
                  return (
                    <View
                      key={group.sessionId}
                      style={[styles.historyRow, { borderColor: theme.border }]}
                    >
                      <View style={styles.historyText}>
                        <Text style={[styles.historyDate, { color: theme.text }]}>
                          {formatDayLabel(formatDay(group.startedAt))}
                        </Text>
                        <Text style={[styles.mutedLeft, { color: theme.textSecondary }]}>
                          {labels.history.exerciseHistoryMeta(
                            group.sets.length,
                            bestSetLabel(best, exercise.trackingType)
                          )}
                        </Text>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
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
  safeArea: { flex: 1 },
  header: {
    minHeight: MinTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: Spacing.two,
    gap: Spacing.two,
  },
  close: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    flex: 1,
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: Spacing.four,
  },
  content: {
    padding: Spacing.three,
    gap: Spacing.four,
    paddingBottom: Spacing.six,
  },
  media: {
    height: 240,
    borderRadius: 16,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  gif: {
    width: "100%",
    height: "100%",
  },
  mediaPlaceholder: {
    alignItems: "center",
    gap: Spacing.two,
    padding: Spacing.three,
  },
  badges: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  metadata: {
    gap: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.two,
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
  historyRow: {
    minHeight: MinTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  historyText: {
    flex: 1,
    gap: 2,
  },
  historyDate: {
    fontSize: FontSizes.md,
    fontWeight: 600,
  },
  muted: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
    textAlign: "center",
  },
  mutedLeft: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
    fontVariant: ["tabular-nums"],
  },
});
