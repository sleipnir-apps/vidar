import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { ExerciseThumbnail } from "@/components/exercise-thumbnail";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { NumericField } from "@/components/ui/numeric-field";
import { Pill } from "@/components/ui/pill";
import { RestPickerSheet } from "@/components/training/rest-picker-sheet";
import { VariantPickerSheet } from "@/components/training/variant-picker-sheet";
import { FontSizes, MinTouchTarget, Radius, Spacing } from "@/constants/theme";
import type { LocalExercise } from "@/db/rows";
import { newId } from "@/db/rows";
import type { TemplateBlock, TemplateSet, TemplateSetKind } from "@template/contracts";
import { formatRest } from "@/domain/format";
import { createDefaultSets } from "@/domain/template";
import { useVariants } from "@/features/exercises/use-exercise-mutations";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

interface BlockEditorCardProps {
  block: TemplateBlock;
  exercise: LocalExercise | null;
  index: number;
  error?: string | null;
  setErrors: Record<string, string>;
  onItemError?: string | null;
  onChange: (block: TemplateBlock) => void;
  onRemove: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onOpenMenu: () => void;
  onChangeExercise: () => void;
}

/** One simple block: its exercise, note, fallback variant and planned sets. */
export function BlockEditorCard({
  block,
  exercise,
  index,
  error,
  setErrors,
  onItemError,
  onChange,
  onRemove,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
  onOpenMenu,
  onChangeExercise,
}: BlockEditorCardProps) {
  const theme = useTheme();
  const item = block.items[0];
  const [restTarget, setRestTarget] = useState<
    { kind: "item" } | { kind: "set"; id: string } | null
  >(null);
  const [variantOpen, setVariantOpen] = useState(false);
  const { variants } = useVariants(exercise?.id);
  const fallbackLabel =
    item?.fallbackVariantId !== null && item?.fallbackVariantId !== undefined
      ? (variants.find((variant) => variant.id === item.fallbackVariantId)?.label ??
        labels.templateEditor.variantUnavailable)
      : labels.templateEditor.noFallbackVariant;

  if (!item) return null;

  const tracking = exercise?.trackingType ?? null;
  const defaultRest = item.restSec ?? 90;

  function patchItem(patch: Partial<typeof item>) {
    onChange({
      ...block,
      items: block.items.map((value) => (value.id === item.id ? { ...value, ...patch } : value)),
    });
  }

  function patchSet(setId: string, patch: Partial<TemplateSet>) {
    patchItem({
      sets: item.sets.map((set) => (set.id === setId ? { ...set, ...patch } : set)),
    });
  }

  function patchTarget(setId: string, patch: Partial<TemplateSet["target"]>) {
    const set = item.sets.find((value) => value.id === setId);
    if (!set) return;
    patchSet(setId, { target: { ...set.target, ...patch } });
  }

  function newIdSet(source: TemplateSet, kind: TemplateSetKind = source.kind): TemplateSet {
    return {
      ...source,
      id: newId(),
      kind,
      target: { ...source.target },
    };
  }

  function addSet(kind: TemplateSetKind) {
    const base =
      item.sets.find((set) => set.kind === "work") ?? createDefaultSets(tracking ?? "reps")[0];
    patchItem({ sets: [...item.sets, newIdSet({ ...base, kind }, kind)] });
  }

  function addFour() {
    const base = item.sets[item.sets.length - 1] ?? createDefaultSets(tracking ?? "reps")[0];
    patchItem({
      sets: [...item.sets, ...Array.from({ length: 4 }, () => newIdSet(base, "work"))],
    });
  }

  function duplicateSet(set: TemplateSet) {
    patchItem({ sets: [...item.sets, newIdSet(set)] });
  }

  function removeSet(setId: string) {
    patchItem({ sets: item.sets.filter((set) => set.id !== setId) });
  }

  return (
    <View style={[styles.card, { backgroundColor: theme.surface }]}>
      <View style={styles.header}>
        {exercise ? (
          <ExerciseThumbnail exercise={exercise} size={48} />
        ) : (
          <View style={[styles.missingThumb, { backgroundColor: theme.background }]}>
            <Ionicons name="alert-circle-outline" size={22} color={theme.textSecondary} />
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={labels.templateEditor.changeExercise}
          onPress={onChangeExercise}
          style={styles.headerText}
        >
          <Text style={[styles.exerciseName, { color: theme.text }]} numberOfLines={2}>
            {exercise?.name ?? labels.templateEditor.missingExercise}
          </Text>
          <Text style={[styles.exerciseMeta, { color: theme.textSecondary }]} numberOfLines={1}>
            {exercise
              ? `${labels.templateEditor.exerciseIndex(index + 1)} · ${labels.exercises.tracking[exercise.trackingType]}`
              : labels.templateEditor.missingExercise}
          </Text>
        </Pressable>
        <IconButton
          icon="ellipsis-horizontal"
          accessibilityLabel={labels.common.more}
          onPress={onOpenMenu}
        />
        <View style={styles.moveColumn}>
          <IconButton
            icon="chevron-up"
            size={18}
            accessibilityLabel={labels.templateEditor.moveUp}
            disabled={!canMoveUp}
            onPress={onMoveUp}
          />
          <IconButton
            icon="chevron-down"
            size={18}
            accessibilityLabel={labels.templateEditor.moveDown}
            disabled={!canMoveDown}
            onPress={onMoveDown}
          />
        </View>
      </View>

      {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}

      {exercise ? (
        <>
          <View style={styles.section}>
            <TextInput
              accessibilityLabel={labels.templateEditor.exerciseNote}
              value={item.note ?? ""}
              onChangeText={(note) => patchItem({ note: note.length > 0 ? note : null })}
              placeholder={labels.templateEditor.exerciseNotePlaceholder}
              placeholderTextColor={theme.textSecondary}
              style={[styles.noteInput, { color: theme.text, borderColor: theme.border }]}
            />
          </View>

          <View style={styles.inlineRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={labels.templateEditor.fallbackVariant}
              onPress={() => setVariantOpen(true)}
              style={({ pressed }) => [
                styles.inlineButton,
                { borderColor: theme.border },
                pressed && { opacity: 0.6 },
              ]}
            >
              <Text style={[styles.inlineLabel, { color: theme.textSecondary }]}>
                {labels.templateEditor.fallbackVariant}
              </Text>
              <Text style={[styles.inlineValue, { color: theme.text }]} numberOfLines={1}>
                {fallbackLabel}
              </Text>
            </Pressable>
          </View>

          <View style={styles.restRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={labels.templateEditor.restDefault}
              onPress={() => setRestTarget({ kind: "item" })}
              style={({ pressed }) => [
                styles.inlineButton,
                { borderColor: theme.border },
                pressed && { opacity: 0.6 },
              ]}
            >
              <Text style={[styles.inlineLabel, { color: theme.textSecondary }]}>
                {labels.templateEditor.restDefault}
              </Text>
              <Text style={[styles.inlineValue, { color: theme.text }]}>
                {formatRest(defaultRest)}
              </Text>
            </Pressable>
            <Button
              label={labels.templateEditor.restApplyAll}
              variant="secondary"
              onPress={() =>
                patchItem({ sets: item.sets.map((set) => ({ ...set, restSec: item.restSec })) })
              }
            />
          </View>

          {item.sets.length === 0 ? (
            <Text style={[styles.error, { color: theme.danger }]}>
              {labels.templateEditor.invalidSets}
            </Text>
          ) : null}

          {item.sets.map((set, setIndex) => {
            const setError = setErrors[set.id] ?? null;
            return (
              <View key={set.id} style={[styles.setCard, { backgroundColor: theme.background }]}>
                <View style={styles.setHeader}>
                  <Text style={[styles.setIndex, { color: theme.text }]}>
                    {labels.templateEditor.setIndex(setIndex + 1)}
                  </Text>
                  <Pill
                    label={
                      set.kind === "warmup"
                        ? labels.templateEditor.warmup
                        : labels.templateEditor.work
                    }
                    selected={set.kind === "warmup"}
                    onPress={() =>
                      patchSet(set.id, {
                        kind: set.kind === "warmup" ? "work" : "warmup",
                      })
                    }
                    accessibilityLabel={
                      set.kind === "warmup"
                        ? labels.templateEditor.makeWork
                        : labels.templateEditor.makeWarmup
                    }
                  />
                  <View style={styles.setActions}>
                    <IconButton
                      icon="copy-outline"
                      size={18}
                      accessibilityLabel={labels.templateEditor.duplicateSet}
                      onPress={() => duplicateSet(set)}
                    />
                    <IconButton
                      icon="trash-outline"
                      size={18}
                      accessibilityLabel={labels.templateEditor.deleteSet}
                      onPress={() => removeSet(set.id)}
                    />
                  </View>
                </View>

                <View style={styles.fields}>
                  <SetFields
                    tracking={tracking}
                    set={set}
                    error={setError !== null}
                    onChange={(patch) => patchTarget(set.id, patch)}
                  />
                </View>

                {setError ? (
                  <Text style={[styles.error, { color: theme.danger }]}>
                    {labels.templateEditor.invalidTarget}
                  </Text>
                ) : null}

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={labels.templateEditor.rest}
                  onPress={() => setRestTarget({ kind: "set", id: set.id })}
                  style={({ pressed }) => [
                    styles.restButton,
                    { borderColor: theme.border },
                    pressed && { opacity: 0.6 },
                  ]}
                >
                  <Text style={[styles.inlineLabel, { color: theme.textSecondary }]}>
                    {labels.templateEditor.rest}
                  </Text>
                  <Text style={[styles.inlineValue, { color: theme.text }]}>
                    {set.restSec === null
                      ? `${formatRest(defaultRest)} · ${labels.templateEditor.restDefault}`
                      : formatRest(set.restSec)}
                  </Text>
                </Pressable>
              </View>
            );
          })}

          <View style={styles.addRow}>
            <Button
              label={labels.templateEditor.addSet}
              variant="secondary"
              onPress={() => addSet("work")}
            />
            <Button
              label={labels.templateEditor.addWarmup}
              variant="secondary"
              onPress={() => addSet("warmup")}
            />
            <Button
              label={labels.templateEditor.addFourSets}
              variant="secondary"
              accessibilityLabel={labels.templateEditor.addFourSetsAccessibility}
              onPress={addFour}
            />
          </View>
        </>
      ) : null}

      {onItemError ? (
        <Text style={[styles.error, { color: theme.danger }]}>{onItemError}</Text>
      ) : null}

      <Button label={labels.templateEditor.removeExercise} variant="text" onPress={onRemove} />

      <RestPickerSheet
        visible={restTarget !== null}
        onClose={() => setRestTarget(null)}
        value={
          restTarget?.kind === "item"
            ? item.restSec
            : restTarget?.kind === "set"
              ? (item.sets.find((set) => set.id === restTarget.id)?.restSec ?? null)
              : null
        }
        allowDefault={restTarget?.kind === "set"}
        defaultLabel={formatRest(defaultRest)}
        onSelect={(seconds) => {
          if (restTarget?.kind === "item") patchItem({ restSec: seconds });
          if (restTarget?.kind === "set") patchSet(restTarget.id, { restSec: seconds });
        }}
      />

      <VariantPickerSheet
        visible={variantOpen}
        onClose={() => setVariantOpen(false)}
        exercise={exercise}
        value={item.fallbackVariantId}
        onSelect={(variantId) => patchItem({ fallbackVariantId: variantId })}
      />
    </View>
  );
}

interface SetFieldsProps {
  tracking: LocalExercise["trackingType"] | null;
  set: TemplateSet;
  error: boolean;
  onChange: (patch: Partial<TemplateSet["target"]>) => void;
}

function SetFields({ tracking, set, error, onChange }: SetFieldsProps) {
  if (!tracking) return null;

  const weight = (
    <NumericField
      label={labels.templateEditor.weight}
      value={set.target.weightKg}
      onChange={(value) => onChange({ weightKg: value })}
      hint={labels.templateEditor.weightHint}
      error={
        error && set.target.weightKg === null ? labels.templateEditor.invalidTarget : undefined
      }
    />
  );
  const reps = (
    <NumericField
      label={labels.templateEditor.reps}
      value={set.target.reps}
      onChange={(value) => onChange({ reps: value === null ? null : Math.round(value) })}
      error={error && set.target.reps === null ? labels.templateEditor.invalidTarget : undefined}
    />
  );
  const duration = (
    <NumericField
      label={labels.templateEditor.duration}
      value={set.target.durationSec}
      duration
      onChange={(value) => onChange({ durationSec: value === null ? null : Math.round(value) })}
      error={
        error && set.target.durationSec === null ? labels.templateEditor.invalidTarget : undefined
      }
    />
  );

  switch (tracking) {
    case "weight_reps":
      return (
        <>
          {weight}
          {reps}
        </>
      );
    case "bodyweight_reps":
      return (
        <>
          {reps}
          {weight}
        </>
      );
    case "reps":
      return reps;
    case "duration":
      return duration;
    case "distance":
      return (
        <>
          <NumericField
            label={labels.templateEditor.distance}
            value={set.target.distanceM}
            onChange={(value) => onChange({ distanceM: value })}
            error={
              error && set.target.distanceM === null
                ? labels.templateEditor.invalidTarget
                : undefined
            }
          />
          <NumericField
            label={labels.templateEditor.durationOptional}
            value={set.target.durationSec}
            duration
            onChange={(value) =>
              onChange({ durationSec: value === null ? null : Math.round(value) })
            }
          />
        </>
      );
  }
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.lg,
    padding: Spacing.three,
    gap: Spacing.three,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  missingThumb: {
    width: 48,
    height: 48,
    borderRadius: Radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  exerciseName: {
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
  exerciseMeta: {
    fontSize: FontSizes.xs,
  },
  moveColumn: {
    gap: 0,
  },
  section: {
    gap: Spacing.two,
  },
  noteInput: {
    minHeight: MinTouchTarget,
    borderWidth: 1,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.two,
    fontSize: FontSizes.sm,
  },
  inlineRow: {
    flexDirection: "row",
    gap: Spacing.two,
  },
  inlineButton: {
    flex: 1,
    minHeight: MinTouchTarget,
    borderWidth: 1,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.two,
    justifyContent: "center",
    gap: 2,
  },
  inlineLabel: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
  },
  inlineValue: {
    fontSize: FontSizes.sm,
    fontWeight: 700,
    fontVariant: ["tabular-nums"],
  },
  restRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  setCard: {
    borderRadius: Radius.md,
    padding: Spacing.two,
    gap: Spacing.two,
  },
  setHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  setIndex: {
    flex: 1,
    fontSize: FontSizes.sm,
    fontWeight: 700,
    fontVariant: ["tabular-nums"],
  },
  setActions: {
    flexDirection: "row",
  },
  fields: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  restButton: {
    minHeight: MinTouchTarget,
    borderWidth: 1,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.two,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  addRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  error: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
  },
});
