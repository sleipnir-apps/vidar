import type {
  PerformedExercise,
  PerformedSet,
  PerformedSegment,
  TrackingType,
} from "@template/contracts";
import { Ionicons } from "@expo/vector-icons";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LabeledInput } from "@/components/ui/labeled-input";
import { Pill } from "@/components/ui/pill";
import { VariantPickerSheet } from "@/components/training/variant-picker-sheet";
import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import type { LocalSession } from "@/data/session.repository";
import type { LocalExercise } from "@/db/rows";
import {
  compareWithPrevious,
  hasNewRecords,
  summarizeSession,
  type ExerciseRecords,
} from "@/domain/session-records";
import { formatDuration, formatTime, formatWeight } from "@/domain/format";
import {
  useCorrectSet,
  useExerciseRecords,
  usePreviousSession,
  useSetSessionNotes,
} from "@/features/sessions/use-live-session";
import { useCancelSession } from "@/features/sessions/use-sessions";
import { useVariants } from "@/features/exercises/use-exercise-mutations";
import { useExerciseMap } from "@/features/training/use-exercise-map";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import { showAlert } from "@/lib/alert";
import { goBack } from "@/lib/navigation";

import { SegmentEditor } from "./segment-editor";
import { formatSigned, hasValue, inferTrackingType, segmentsSummary } from "./session-values";

interface SessionSummaryProps {
  session: LocalSession;
}

function fullDate(iso: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(iso));
}

function deltaIcon(value: number): "arrow-up" | "arrow-down" | "remove" {
  if (value > 0) return "arrow-up";
  if (value < 0) return "arrow-down";
  return "remove";
}

function deltaText(value: number, unit: string): string {
  return formatSigned(value, unit);
}

/** Read-only recap of a finished session, with note, records and comparison. */
export function SessionSummary({ session }: SessionSummaryProps) {
  const theme = useTheme();
  const exerciseIds = useMemo(
    () => session.performed.map((exercise) => exercise.exerciseId),
    [session.performed]
  );
  const { exercises } = useExerciseMap(exerciseIds);
  const trackingByExercise = useMemo(() => {
    const map = new Map<string, TrackingType>();
    for (const performed of session.performed) {
      const exercise = exercises.get(performed.exerciseId);
      map.set(
        performed.exerciseId,
        exercise?.trackingType ?? inferTrackingType(performed.sets[0]?.segments[0] ?? emptyTarget())
      );
    }
    return map;
  }, [session.performed, exercises]);
  const totals = useMemo(
    () => summarizeSession(session.performed, trackingByExercise),
    [session.performed, trackingByExercise]
  );
  const { previous } = usePreviousSession(session);
  const comparisons = useMemo(() => {
    if (!previous) return [];
    return compareWithPrevious(session.performed, previous.performed, trackingByExercise);
  }, [session.performed, previous, trackingByExercise]);
  const setNotes = useSetSessionNotes();
  const cancelSession = useCancelSession();
  const [note, setNote] = useState(session.notes ?? "");
  const [correcting, setCorrecting] = useState(false);
  const [correctingSet, setCorrectingSet] = useState<{
    performed: PerformedExercise;
    set: PerformedSet;
  } | null>(null);

  function saveNote() {
    setNotes.mutate(
      { sessionId: session.id, notes: note.trim() ? note.trim() : null },
      { onError: () => showAlert(labels.session.saveError) }
    );
  }

  function confirmDelete() {
    showAlert(
      labels.history.deleteConfirmTitle,
      labels.history.deleteConfirmMessage(session.snapshot.name),
      [
        { text: labels.common.cancel, style: "cancel" },
        {
          text: labels.common.delete,
          style: "destructive",
          onPress: () =>
            cancelSession.mutate(session.id, {
              onSuccess: () => goBack("/history"),
              onError: () => showAlert(labels.history.deleteError),
            }),
        },
      ]
    );
  }

  function enableCorrection() {
    showAlert(labels.history.correctConfirmTitle, labels.history.correctConfirmMessage, [
      { text: labels.common.cancel, style: "cancel" },
      { text: labels.history.correctAction, onPress: () => setCorrecting(true) },
    ]);
  }

  return (
    <View style={styles.container}>
      <View style={styles.titleBlock}>
        <Text style={[styles.name, { color: theme.text }]}>{session.snapshot.name}</Text>
        <Text style={[styles.meta, { color: theme.textSecondary }]}>
          {fullDate(session.startedAt)} · {formatTime(session.startedAt)}
        </Text>
        <View style={styles.badgeRow}>
          <Pill
            label={
              session.status === "completed" ? labels.session.completed : labels.session.endedEarly
            }
          />
          {session.status === "ended_early" && !session.countedInLoop ? (
            <Pill label={labels.history.badgeNotCounted} />
          ) : null}
        </View>
      </View>

      <Card style={styles.totals}>
        <View style={styles.totalRow}>
          <Text style={[styles.totalLabel, { color: theme.textSecondary }]}>
            {labels.history.duration}
          </Text>
          <Text style={[styles.totalValue, { color: theme.text }]}>
            {formatDuration(session.durationSec)}
          </Text>
        </View>
        <View style={styles.totalRow}>
          <Text style={[styles.totalLabel, { color: theme.textSecondary }]}>
            {labels.history.exerciseCount}
          </Text>
          <Text style={[styles.totalValue, { color: theme.text }]}>{totals.exerciseCount}</Text>
        </View>
        <View style={styles.totalRow}>
          <Text style={[styles.totalLabel, { color: theme.textSecondary }]}>
            {labels.history.workSetCount}
          </Text>
          <Text style={[styles.totalValue, { color: theme.text }]}>{totals.workSetCount}</Text>
        </View>
        <View style={styles.totalRow}>
          <Text style={[styles.totalLabel, { color: theme.textSecondary }]}>
            {labels.history.volume}
          </Text>
          <Text style={[styles.totalValue, { color: theme.text }]}>
            {labels.history.volumeKg(
              totals.volumeKg.toLocaleString("fr-FR", { maximumFractionDigits: 1 })
            )}
          </Text>
        </View>
        <Text style={[styles.formula, { color: theme.textSecondary }]}>
          {labels.history.volumeFormula}
        </Text>
      </Card>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          {labels.history.comparisonTitle}
        </Text>
        {!previous || comparisons.length === 0 ? (
          <Text style={[styles.muted, { color: theme.textSecondary }]}>
            {labels.history.noPrevious}
          </Text>
        ) : (
          comparisons.map((comparison) => {
            const name =
              exercises.get(comparison.exerciseId)?.name ??
              session.performed.find((item) => item.exerciseId === comparison.exerciseId)
                ?.exerciseName ??
              labels.session.unavailableExercise;
            const tracking = trackingByExercise.get(comparison.exerciseId) ?? "weight_reps";
            const volumeUnit = tracking === "weight_reps" ? "kg" : "";
            return (
              <View
                key={comparison.exerciseId}
                style={[styles.comparisonRow, { borderColor: theme.border }]}
              >
                <Text style={[styles.comparisonName, { color: theme.text }]} numberOfLines={1}>
                  {name}
                </Text>
                <View style={styles.comparisonValues}>
                  {tracking === "weight_reps" ? (
                    <View style={styles.comparisonValue}>
                      <Ionicons
                        name={deltaIcon(comparison.volumeDeltaKg)}
                        size={16}
                        color={theme.text}
                      />
                      <Text style={[styles.comparisonText, { color: theme.text }]}>
                        {labels.history.comparisonVolume(
                          deltaText(comparison.volumeDeltaKg, volumeUnit)
                        )}
                      </Text>
                    </View>
                  ) : null}
                  <View style={styles.comparisonValue}>
                    <Ionicons
                      name={deltaIcon(comparison.bestSetDelta)}
                      size={16}
                      color={theme.text}
                    />
                    <Text style={[styles.comparisonText, { color: theme.text }]}>
                      {labels.history.comparisonBest(deltaText(comparison.bestSetDelta, ""))}
                    </Text>
                  </View>
                </View>
              </View>
            );
          })
        )}
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          {labels.history.summaryTitle}
        </Text>
        {session.performed.map((performed) => (
          <ExerciseSummaryCard
            key={`${performed.blockId}:${performed.exerciseId}`}
            sessionId={session.id}
            performed={performed}
            trackingType={
              trackingByExercise.get(performed.exerciseId) ??
              inferTrackingType(performed.sets[0]?.segments[0] ?? emptyTarget())
            }
            exercise={exercises.get(performed.exerciseId) ?? null}
            correcting={correcting}
            onCorrect={(set) => setCorrectingSet({ performed, set })}
          />
        ))}
      </View>

      <View style={styles.section}>
        <LabeledInput
          label={labels.history.note}
          value={note}
          onChangeText={setNote}
          placeholder={labels.history.notePlaceholder}
          multiline
        />
        <Button
          label={labels.history.saveNote}
          variant="secondary"
          onPress={saveNote}
          loading={setNotes.isPending}
        />
      </View>

      <View style={styles.section}>
        {!correcting ? (
          <Button
            label={labels.history.correctAction}
            variant="secondary"
            onPress={enableCorrection}
          />
        ) : (
          <Text style={[styles.muted, { color: theme.textSecondary }]}>
            {labels.history.correctConfirmMessage}
          </Text>
        )}
        <Button
          label={labels.common.delete}
          variant="text"
          onPress={confirmDelete}
          loading={cancelSession.isPending}
        />
      </View>

      {correctingSet ? (
        <CorrectionSheet
          key={correctingSet.set.id}
          sessionId={session.id}
          exercise={exercises.get(correctingSet.performed.exerciseId) ?? null}
          performed={correctingSet.performed}
          set={correctingSet.set}
          trackingType={trackingByExercise.get(correctingSet.performed.exerciseId) ?? "weight_reps"}
          onClose={() => setCorrectingSet(null)}
        />
      ) : null}
    </View>
  );
}

function emptyTarget(): PerformedSegment {
  return { variantId: null, reps: null, weightKg: null, durationSec: null, distanceM: null };
}

interface ExerciseSummaryCardProps {
  sessionId: string;
  performed: PerformedExercise;
  trackingType: TrackingType;
  exercise: LocalExercise | null;
  correcting: boolean;
  onCorrect: (set: PerformedSet) => void;
}

function ExerciseSummaryCard({
  sessionId,
  performed,
  trackingType,
  exercise,
  correcting,
  onCorrect,
}: ExerciseSummaryCardProps) {
  const theme = useTheme();
  const { variants } = useVariants(performed.exerciseId);
  const { records, sets: pastSets } = useExerciseRecords(performed.exerciseId, trackingType);
  const variantLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const variant of variants) map.set(variant.id, variant.label);
    return map;
  }, [variants]);
  const newRecord = useMemo(() => {
    const currentSets = pastSets.filter((set) => set.sessionId === sessionId);
    const previousSets = pastSets.filter((set) => set.sessionId !== sessionId);
    return currentSets.length > 0 && hasNewRecords(currentSets, previousSets, trackingType);
  }, [pastSets, sessionId, trackingType]);

  return (
    <Card style={styles.exerciseCard}>
      <View style={styles.exerciseHeader}>
        <Text style={[styles.exerciseName, { color: theme.text }]} numberOfLines={2}>
          {exercise?.name ?? performed.exerciseName}
        </Text>
        {newRecord ? (
          <View style={[styles.recordBadge, { backgroundColor: theme.inverted }]}>
            <Ionicons name="trophy-outline" size={14} color={theme.onInverted} />
            <Text style={[styles.recordBadgeLabel, { color: theme.onInverted }]}>
              {labels.history.newRecord}
            </Text>
          </View>
        ) : null}
      </View>

      {performed.note ? (
        <Text style={[styles.exerciseNote, { color: theme.textSecondary }]}>
          {labels.history.exerciseNote} · {performed.note}
        </Text>
      ) : null}

      {performed.sets.map((set, index) => {
        const firstSegment = set.segments[0] ?? emptyTarget();
        const variantId = firstSegment.variantId ?? performed.variantId;
        return (
          <View key={set.id} style={[styles.setRow, { borderColor: theme.border }]}>
            <View style={styles.setText}>
              <Text style={[styles.setTitle, { color: theme.text }]}>
                {set.kind === "warmup"
                  ? labels.history.warmupShort
                  : `${labels.session.setLabel} ${index + 1}`}
                {" · "}
                {segmentsSummary(set.segments, trackingType)}
              </Text>
              <Text style={[styles.setMeta, { color: theme.textSecondary }]} numberOfLines={1}>
                {set.segments.length > 1
                  ? `${labels.history.segments(set.segments.length)} · `
                  : ""}
                {variantId ? (variantLabels.get(variantId) ?? "") : ""}
                {set.feeling !== null ? ` · ${labels.history.feeling} ${set.feeling}/5` : ""}
                {set.rpe !== null ? ` · ${labels.history.rpe} ${set.rpe}` : ""}
              </Text>
            </View>
            {correcting ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={labels.history.correctSetTitle}
                onPress={() => onCorrect(set)}
                style={styles.correctButton}
              >
                <Text style={[styles.correctLabel, { color: theme.text }]}>
                  {labels.session.editSet}
                </Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}

      {records && hasRecords(records) ? (
        <View style={styles.records}>
          <Text style={[styles.recordsTitle, { color: theme.textSecondary }]}>
            {labels.history.recordsTitle}
          </Text>
          <RecordLines records={records} trackingType={trackingType} />
        </View>
      ) : null}
    </Card>
  );
}

function hasRecords(records: ExerciseRecords): boolean {
  return (
    records.maxWeightKg !== null ||
    records.maxReps !== null ||
    records.bestOneRm !== null ||
    records.maxSessionVolume !== null ||
    records.maxDurationSec !== null ||
    records.maxDistanceM !== null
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
        `${records.maxSessionVolume.value.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} kg`
      )
    );
  }
  if (records.maxDurationSec) {
    lines.push(labels.history.recordDuration(formatDuration(records.maxDurationSec.value)));
  }
  if (records.maxDistanceM) {
    lines.push(labels.history.recordDistance(`${records.maxDistanceM.value} m`));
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

interface CorrectionSheetProps {
  sessionId: string;
  exercise: LocalExercise | null;
  performed: PerformedExercise;
  set: PerformedSet;
  trackingType: TrackingType;
  onClose: () => void;
}

function CorrectionSheet({
  sessionId,
  exercise,
  performed,
  set,
  trackingType,
  onClose,
}: CorrectionSheetProps) {
  const theme = useTheme();
  const correctSet = useCorrectSet();
  const { variants } = useVariants(performed.exerciseId);
  const [segments, setSegments] = useState<PerformedSegment[]>(set.segments);
  const [feeling, setFeeling] = useState<number | null>(set.feeling);
  const [rpe, setRpe] = useState<number | null>(set.rpe);
  const [variantIndex, setVariantIndex] = useState<number | null>(null);
  const variantLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const variant of variants) map.set(variant.id, variant.label);
    return map;
  }, [variants]);

  function save() {
    const cleaned = segments.filter(hasValue);
    if (cleaned.length === 0) return;
    correctSet.mutate(
      {
        sessionId,
        setId: set.id,
        segmentValues: cleaned,
        feeling,
        rpe,
      },
      {
        onSuccess: onClose,
        onError: () => showAlert(labels.history.correctError),
      }
    );
  }

  return (
    <>
      <BottomSheet visible onClose={onClose} title={labels.history.correctSetTitle}>
        <SegmentEditor
          segments={segments}
          trackingType={trackingType}
          variantLabels={variantLabels}
          onChange={(index, segment) =>
            setSegments((current) =>
              current.map((value, position) => (position === index ? segment : value))
            )
          }
          onRemove={(index) =>
            setSegments((current) =>
              current.length <= 1
                ? current
                : current.filter((_value, position) => position !== index)
            )
          }
          onOpenVariant={setVariantIndex}
        />

        <View style={styles.field}>
          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
            {labels.history.feeling}
          </Text>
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
        </View>

        <View style={styles.field}>
          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>
            {labels.history.rpe}
          </Text>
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
        </View>

        <Button
          label={labels.history.correctSave}
          onPress={save}
          loading={correctSet.isPending}
          disabled={!segments.some(hasValue)}
        />
      </BottomSheet>

      <VariantPickerSheet
        visible={variantIndex !== null}
        onClose={() => setVariantIndex(null)}
        exercise={exercise}
        value={variantIndex !== null ? (segments[variantIndex]?.variantId ?? null) : null}
        onSelect={(variantId) => {
          if (variantIndex === null) return;
          setSegments((current) =>
            current.map((segment, index) =>
              index === variantIndex ? { ...segment, variantId } : segment
            )
          );
          setVariantIndex(null);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.four,
  },
  titleBlock: {
    gap: Spacing.one,
  },
  name: {
    fontSize: FontSizes.xl,
    fontWeight: 700,
  },
  meta: {
    fontSize: FontSizes.sm,
    fontVariant: ["tabular-nums"],
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
    paddingTop: Spacing.one,
  },
  totals: {
    gap: Spacing.two,
  },
  totalRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  totalLabel: {
    fontSize: FontSizes.sm,
  },
  totalValue: {
    fontSize: FontSizes.md,
    fontWeight: 700,
    fontVariant: ["tabular-nums"],
  },
  formula: {
    fontSize: FontSizes.xs,
    lineHeight: 16,
  },
  section: {
    gap: Spacing.two,
  },
  sectionTitle: {
    fontSize: FontSizes.lg,
    fontWeight: 700,
  },
  muted: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
  },
  comparisonRow: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.two,
    gap: Spacing.one,
  },
  comparisonName: {
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  comparisonValues: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.three,
  },
  comparisonValue: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
  },
  comparisonText: {
    fontSize: FontSizes.sm,
    fontVariant: ["tabular-nums"],
  },
  exerciseCard: {
    gap: Spacing.two,
  },
  exerciseHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  exerciseName: {
    flex: 1,
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
  recordBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
    borderRadius: 12,
    paddingHorizontal: Spacing.two,
    paddingVertical: 2,
  },
  recordBadgeLabel: {
    fontSize: FontSizes.xs,
    fontWeight: 700,
  },
  exerciseNote: {
    fontSize: FontSizes.sm,
  },
  setRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.two,
    minHeight: MinTouchTarget,
  },
  setText: {
    flex: 1,
    gap: 2,
  },
  setTitle: {
    fontSize: FontSizes.sm,
    fontWeight: 600,
    fontVariant: ["tabular-nums"],
  },
  setMeta: {
    fontSize: FontSizes.xs,
  },
  correctButton: {
    minHeight: MinTouchTarget,
    minWidth: 72,
    alignItems: "center",
    justifyContent: "center",
  },
  correctLabel: {
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  records: {
    gap: Spacing.one,
    paddingTop: Spacing.one,
  },
  recordsTitle: {
    fontSize: FontSizes.xs,
    fontWeight: 700,
    textTransform: "uppercase",
  },
  recordLines: {
    gap: 2,
  },
  recordLine: {
    fontSize: FontSizes.sm,
    fontVariant: ["tabular-nums"],
  },
  field: {
    gap: Spacing.one,
  },
  fieldLabel: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
  },
  pills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
});
