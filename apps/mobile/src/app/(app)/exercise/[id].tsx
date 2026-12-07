import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState, useMemo } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { FavoriteButton } from "@/components/favorite-button";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LabeledInput } from "@/components/ui/labeled-input";
import { Pill } from "@/components/ui/pill";
import { ScreenHeader } from "@/components/ui/screen-header";
import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import { useMediaUri } from "@/features/media/use-media-uri";
import {
  useCreateVariant,
  useDeleteCustomExercise,
  useDeleteVariant,
  useToggleFavorite,
  useVariantSuggestions,
  useVariants,
} from "@/features/exercises/use-exercise-mutations";
import { useExercise } from "@/features/exercises/use-exercises";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import { showAlert } from "@/lib/alert";
import { goBack } from "@/lib/navigation";
import type { TrackingType } from "@template/contracts";
import type { ExerciseRecords, BestSet } from "@/domain/session-records";
import { bestWorkSet } from "@/domain/session-records";
import {
  formatDay,
  formatDayLabel,
  formatDistance,
  formatRest,
  formatWeight,
} from "@/domain/format";
import { useExerciseHistory, useExerciseRecords } from "@/features/sessions/use-live-session";

export default function ExerciseDetailScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();
  const id = typeof params.id === "string" ? params.id : "";
  const { exercise, isLoading } = useExercise(id);
  const { variants } = useVariants(id);
  const exerciseHistory = useExerciseHistory(id);
  const exerciseRecords = useExerciseRecords(id, exercise?.trackingType);
  const suggestions = useVariantSuggestions(exercise);
  const toggleFavorite = useToggleFavorite();
  const createVariant = useCreateVariant(id);
  const deleteVariant = useDeleteVariant(id);
  const deleteExercise = useDeleteCustomExercise();

  const [variantsOpen, setVariantsOpen] = useState(false);
  const [variantLabel, setVariantLabel] = useState("");
  const [linkedExerciseId, setLinkedExerciseId] = useState<string | null>(null);

  const variantLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const variant of variants) map.set(variant.id, variant.label);
    return map;
  }, [variants]);

  const gif = useMediaUri(exercise?.id, exercise?.gifUrl, "gif");
  const isCustom = exercise?.source === "custom";

  function handleDelete() {
    if (!exercise) return;
    showAlert(
      labels.exercises.detail.deleteConfirmTitle,
      labels.exercises.detail.deleteConfirmMessage,
      [
        { text: labels.common.cancel, style: "cancel" },
        {
          text: labels.common.delete,
          style: "destructive",
          onPress: () => {
            deleteExercise.mutate(exercise.id, {
              onSuccess: () => goBack("/exercises"),
            });
          },
        },
      ]
    );
  }

  function handleAddVariant() {
    const label = variantLabel.trim();
    if (!label) return;
    createVariant.mutate(
      { label, linkedExerciseId },
      {
        onSuccess: () => {
          setVariantLabel("");
          setLinkedExerciseId(null);
          setVariantsOpen(false);
        },
      }
    );
  }

  if (isLoading) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <ScreenHeader
          title={labels.exercises.title}
          left={<BackButton onPress={() => goBack("/exercises")} />}
        />
        <View style={styles.centered}>
          <ActivityIndicator color={theme.text} />
        </View>
      </SafeAreaView>
    );
  }

  if (!exercise) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <ScreenHeader
          title={labels.exercises.title}
          left={<BackButton onPress={() => goBack("/exercises")} />}
        />
        <View style={styles.centered}>
          <Text style={[styles.muted, { color: theme.textSecondary }]}>
            {labels.exercises.empty}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const steps =
    exercise.instructionSteps.length > 0
      ? exercise.instructionSteps
      : exercise.instructions
        ? [exercise.instructions]
        : [];

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title={exercise.name}
        left={<BackButton onPress={() => goBack("/exercises")} />}
        right={
          <FavoriteButton
            active={exercise.isFavorite}
            onPress={() =>
              toggleFavorite.mutate({
                exerciseId: exercise.id,
                next: !exercise.isFavorite,
              })
            }
          />
        }
      />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={[styles.media, { backgroundColor: theme.surface }]}>
          {gif.uri ? (
            <Image source={{ uri: gif.uri }} style={styles.gif} contentFit="contain" />
          ) : (
            <View style={styles.mediaPlaceholder}>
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

        <Card style={styles.metadata}>
          <MetadataRow label={labels.exercises.filterValues.type} value={exercise.type} />
          <MetadataRow label={labels.exercises.filterValues.target} value={exercise.target} />
          {exercise.secondaryMuscles.length > 0 ? (
            <MetadataRow
              label={labels.exercises.filterValues.muscle}
              value={exercise.secondaryMuscles.join(", ")}
            />
          ) : null}
        </Card>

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

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            {labels.exercises.detail.variants}
          </Text>
          {variants.length > 0 ? (
            variants.map((variant) => (
              <View key={variant.id} style={[styles.variantRow, { borderColor: theme.border }]}>
                <Text style={[styles.variantLabel, { color: theme.text }]}>{variant.label}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={labels.common.delete}
                  onPress={() => deleteVariant.mutate(variant.id)}
                  style={styles.variantDelete}
                >
                  <Ionicons name="trash-outline" size={20} color={theme.textSecondary} />
                </Pressable>
              </View>
            ))
          ) : (
            <Text style={[styles.muted, { color: theme.textSecondary }]}>
              {labels.exercises.detail.noVariants}
            </Text>
          )}
          <Button
            label={labels.exercises.detail.addVariant}
            variant="secondary"
            onPress={() => setVariantsOpen(true)}
          />
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            {labels.history.exerciseHistoryTitle}
          </Text>
          {exerciseRecords.records ? (
            <RecordsCard
              records={exerciseRecords.records}
              trackingType={exercise.trackingType}
              variantLabels={variantLabels}
            />
          ) : null}
          {exerciseHistory.groups.length === 0 ? (
            <Text style={[styles.muted, { color: theme.textSecondary }]}>
              {labels.history.exerciseHistoryEmpty}
            </Text>
          ) : (
            exerciseHistory.groups.slice(0, 20).map((group) => {
              const best = bestWorkSet(group.sets, exercise.trackingType);
              return (
                <Pressable
                  key={group.sessionId}
                  accessibilityRole="button"
                  accessibilityLabel={labels.history.exerciseHistoryTitle}
                  onPress={() => router.push(`/session/${group.sessionId}`)}
                  style={({ pressed }) => [
                    styles.historyRow,
                    { borderColor: theme.border },
                    pressed && { opacity: 0.6 },
                  ]}
                >
                  <View style={styles.historyText}>
                    <Text style={[styles.historyDate, { color: theme.text }]}>
                      {formatDayLabel(formatDay(group.startedAt))}
                    </Text>
                    <Text style={[styles.mutedLeft, { color: theme.textSecondary }]}>
                      {labels.history.exerciseHistoryMeta(
                        group.sets.length,
                        bestLabel(best, exercise.trackingType)
                      )}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
                </Pressable>
              );
            })
          )}
        </View>

        {isCustom ? (
          <View style={styles.section}>
            <Button
              label={labels.common.edit}
              variant="secondary"
              onPress={() => router.push(`/exercise/${exercise.id}/edit`)}
            />
            <Button
              label={labels.common.delete}
              variant="text"
              onPress={handleDelete}
              loading={deleteExercise.isPending}
            />
          </View>
        ) : (
          <Text style={[styles.muted, { color: theme.textSecondary }]}>
            {labels.exercises.detail.catalogReadOnly}
          </Text>
        )}
      </ScrollView>

      <BottomSheet
        visible={variantsOpen}
        onClose={() => setVariantsOpen(false)}
        title={labels.exercises.detail.addVariant}
      >
        <LabeledInput
          label={labels.exercises.form.name}
          value={variantLabel}
          onChangeText={(value) => {
            setVariantLabel(value);
            setLinkedExerciseId(null);
          }}
          placeholder={labels.exercises.detail.variantPlaceholder}
        />
        {suggestions.length > 0 ? (
          <View style={styles.suggestions}>
            <Text style={[styles.suggestionTitle, { color: theme.textSecondary }]}>
              {labels.exercises.detail.variantSuggestions}
            </Text>
            <View style={styles.suggestionPills}>
              {suggestions.slice(0, 8).map((suggestion) => (
                <Pill
                  key={suggestion.id}
                  label={suggestion.label}
                  selected={linkedExerciseId === suggestion.id}
                  onPress={() => {
                    setVariantLabel(suggestion.label);
                    setLinkedExerciseId(linkedExerciseId === suggestion.id ? null : suggestion.id);
                  }}
                />
              ))}
            </View>
          </View>
        ) : null}
        <Button
          label={labels.exercises.detail.variantAdd}
          onPress={handleAddVariant}
          loading={createVariant.isPending}
          disabled={variantLabel.trim().length === 0}
        />
      </BottomSheet>
    </SafeAreaView>
  );
}

function bestLabel(best: BestSet | null, trackingType: TrackingType): string {
  if (!best) return labels.history.noBestSet;
  switch (trackingType) {
    case "weight_reps":
      return `${formatWeight(best.weightKg)} × ${best.reps ?? "—"}`;
    case "bodyweight_reps":
    case "reps":
      return `${best.reps ?? 0} reps`;
    case "duration":
      return formatRest(best.durationSec ?? 0);
    case "distance":
      return formatDistance(best.distanceM);
  }
}

function RecordsCard({
  records,
  trackingType,
  variantLabels,
}: {
  records: ExerciseRecords;
  trackingType: TrackingType;
  variantLabels: Map<string, string>;
}) {
  const theme = useTheme();
  const variants = Object.entries(records.byVariant);
  return (
    <Card style={styles.records}>
      <Text style={[styles.recordsTitle, { color: theme.text }]}>
        {labels.history.recordsTitle}
      </Text>
      <RecordLines records={records} trackingType={trackingType} />
      <Text style={[styles.recordsHint, { color: theme.textSecondary }]}>
        {labels.history.recordsByVariant}
      </Text>
      {variants.map(([variantId, variantRecords]) => (
        <View key={variantId} style={[styles.variantRecords, { borderColor: theme.border }]}>
          <Text style={[styles.variantName, { color: theme.textSecondary }]}>
            {variantLabels.get(variantId) ?? variantId}
          </Text>
          <RecordLines records={variantRecords} trackingType={trackingType} />
        </View>
      ))}
    </Card>
  );
}

function RecordLines({
  records,
  trackingType,
}: {
  records: ExerciseRecords;
  trackingType: TrackingType;
}) {
  const theme = useTheme();
  const lines: string[] = [];
  if (records.maxWeightKg) {
    lines.push(labels.history.recordWeight(formatWeight(records.maxWeightKg.value)));
  }
  if (records.bestOneRm) {
    lines.push(labels.history.recordOneRm(formatWeight(records.bestOneRm.value)));
  }
  if (records.maxReps) {
    lines.push(labels.history.recordReps(records.maxReps.value));
  }
  if (records.maxSessionVolume) {
    lines.push(
      labels.history.recordVolume(
        labels.history.volumeKg(
          records.maxSessionVolume.value.toLocaleString("fr-FR", {
            maximumFractionDigits: 1,
          })
        )
      )
    );
  }
  if (records.maxDurationSec) {
    lines.push(labels.history.recordDuration(formatRest(records.maxDurationSec.value)));
  }
  if (records.maxDistanceM) {
    lines.push(labels.history.recordDistance(formatDistance(records.maxDistanceM.value)));
  }
  if (trackingType === "weight_reps") {
    for (const entry of records.maxRepsAtWeight.slice(0, 3)) {
      lines.push(labels.history.repsAtWeight(entry.value, formatWeight(entry.weightKg)));
    }
  }
  return (
    <View style={styles.recordLines}>
      {lines.map((line) => (
        <Text key={line} style={[styles.recordLine, { color: theme.text }]}>
          {line}
        </Text>
      ))}
    </View>
  );
}

function BackButton({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={labels.common.close}
      onPress={onPress}
      style={styles.back}
    >
      <Ionicons name="chevron-back" size={24} color={theme.text} />
    </Pressable>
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
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: Spacing.four,
  },
  back: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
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
    gap: Spacing.three,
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
    fontSize: FontSizes.lg,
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
  variantRow: {
    minHeight: MinTouchTarget,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  variantLabel: {
    flex: 1,
    fontSize: FontSizes.md,
  },
  variantDelete: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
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
  records: {
    gap: Spacing.two,
  },
  recordsTitle: {
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
  recordsHint: {
    fontSize: FontSizes.xs,
    lineHeight: 16,
  },
  recordLines: {
    gap: 2,
  },
  recordLine: {
    fontSize: FontSizes.sm,
    fontVariant: ["tabular-nums"],
  },
  variantRecords: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.two,
    gap: 2,
  },
  variantName: {
    fontSize: FontSizes.sm,
    fontWeight: 700,
  },
  suggestions: {
    gap: Spacing.two,
  },
  suggestionTitle: {
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  suggestionPills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
});
