import type { LocalSession } from "@/data/session.repository";
import type { LocalExercise } from "@/db/rows";
import type { PlanStep } from "@/domain/session-plan";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";

import { ExercisePickerSheet } from "@/components/training/exercise-picker-sheet";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import { isStepDone } from "@/domain/session-plan";
import { TemplateUpdateSwitch } from "./template-update-switch";
import {
  useAddExerciseToSession,
  useAddStep,
  useRemoveExerciseFromSession,
  useRemoveStep,
  useReorderSessionExercises,
} from "@/features/sessions/use-live-session";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import { showAlert } from "@/lib/alert";

interface SessionOptionsSheetProps {
  visible: boolean;
  onClose: () => void;
  session: LocalSession;
  plan: PlanStep[];
  stepIndex: number;
  exercises: Map<string, LocalExercise>;
  templateExists: boolean;
  keepAwakeEnabled: boolean;
  onToggleKeepAwake: (enabled: boolean) => void;
  notificationsAllowed: boolean;
  notificationsKnown: boolean;
  onOpenSetVariant: () => void;
  onOpenFallbackVariant: (permanent: boolean) => void;
  onFinish: () => void;
  onAbandon: () => void;
}

type Placement = "end" | "after";

/** Session options: plan edits, variant fallback, awake setting and ending. */
export function SessionOptionsSheet({
  visible,
  onClose,
  session,
  plan,
  stepIndex,
  exercises,
  templateExists,
  keepAwakeEnabled,
  onToggleKeepAwake,
  notificationsAllowed,
  notificationsKnown,
  onOpenSetVariant,
  onOpenFallbackVariant,
  onFinish,
  onAbandon,
}: SessionOptionsSheetProps) {
  const theme = useTheme();
  const [addPermanent, setAddPermanent] = useState(false);
  const [setPermanent, setSetPermanent] = useState(false);
  const [removePermanent, setRemovePermanent] = useState(false);
  const [orderPermanent, setOrderPermanent] = useState(false);
  const [variantPermanent, setVariantPermanent] = useState(false);
  const [placement, setPlacement] = useState<Placement>("end");
  const [pickerOpen, setPickerOpen] = useState(false);
  const addStep = useAddStep();
  const removeStep = useRemoveStep();
  const addExercise = useAddExerciseToSession();
  const removeExercise = useRemoveExerciseFromSession();
  const reorder = useReorderSessionExercises();

  const step = plan[stepIndex] ?? null;
  const block = step ? session.snapshot.blocks.find((value) => value.id === step.blockId) : null;
  const item = block?.items.find((value) => value.id === step?.itemId) ?? null;
  const startedBlocks = new Set(session.performed.map((exercise) => exercise.blockId));
  const stepDone = step ? isStepDone(session, step) : false;
  const busy =
    addStep.isPending ||
    removeStep.isPending ||
    addExercise.isPending ||
    removeExercise.isPending ||
    reorder.isPending;

  function alertError() {
    showAlert(labels.session.saveError);
  }

  function move(index: number, direction: -1 | 1) {
    if (busy) return;
    reorder.mutate(
      {
        sessionId: session.id,
        fromBlockIndex: index,
        toBlockIndex: index + direction,
        permanent: orderPermanent,
      },
      { onError: alertError }
    );
  }

  function addSelected(selected: LocalExercise[]) {
    setPickerOpen(false);
    if (!step && placement === "after") return;
    void (async () => {
      try {
        for (const exercise of selected) {
          await addExercise.mutateAsync({
            sessionId: session.id,
            exercise: {
              id: exercise.id,
              name: exercise.name,
              trackingType: exercise.trackingType,
            },
            permanent: addPermanent,
            afterBlockIndex: placement === "after" ? (step?.blockIndex ?? null) : null,
          });
        }
      } catch {
        alertError();
      }
    })();
  }

  function removeCurrentExercise() {
    if (!block || !item) return;
    const name = exercises.get(item.exerciseId)?.name ?? labels.session.unavailableExercise;
    showAlert(
      labels.session.removeExerciseConfirmTitle,
      labels.session.removeExerciseConfirmMessage(name),
      [
        { text: labels.common.cancel, style: "cancel" },
        {
          text: labels.common.remove,
          style: "destructive",
          onPress: () =>
            removeExercise.mutate(
              {
                sessionId: session.id,
                blockId: block.id,
                itemId: item.id,
                permanent: removePermanent,
              },
              { onError: alertError }
            ),
        },
      ]
    );
  }

  function removeCurrentSet() {
    if (stepDone) {
      showAlert(labels.session.removeSetLast);
      return;
    }
    removeStep.mutate(
      { sessionId: session.id, stepIndex, permanent: setPermanent },
      {
        onError: (error) =>
          showAlert(
            error instanceof Error && error.message === "lastSet"
              ? labels.session.removeSetLast
              : labels.session.saveError
          ),
      }
    );
  }

  return (
    <>
      <BottomSheet visible={visible} onClose={onClose} title={labels.session.optionsTitle}>
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            {labels.session.reorderTitle}
          </Text>
          <Text style={[styles.muted, { color: theme.textSecondary }]}>
            {labels.session.optionsExerciseHint}
          </Text>
          <TemplateUpdateSwitch
            templateExists={templateExists}
            value={orderPermanent}
            explanation={labels.session.templateUpdateOrder}
            onValueChange={setOrderPermanent}
          />
          {session.snapshot.blocks.map((currentBlock, index) => {
            const name =
              exercises.get(currentBlock.items[0]?.exerciseId ?? "")?.name ??
              labels.session.unavailableExercise;
            const locked = startedBlocks.has(currentBlock.id) || busy;
            return (
              <View key={currentBlock.id} style={[styles.row, { borderColor: theme.border }]}>
                <Text style={[styles.rowLabel, { color: theme.text }]} numberOfLines={1}>
                  {index + 1}. {name}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={labels.common.up}
                  accessibilityState={{ disabled: locked || index === 0 }}
                  disabled={locked || index === 0}
                  onPress={() => move(index, -1)}
                  style={[styles.iconAction, (locked || index === 0) && { opacity: 0.3 }]}
                >
                  <Ionicons name="chevron-up" size={20} color={theme.text} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={labels.common.down}
                  accessibilityState={{
                    disabled: locked || index === session.snapshot.blocks.length - 1,
                  }}
                  disabled={locked || index === session.snapshot.blocks.length - 1}
                  onPress={() => move(index, 1)}
                  style={[
                    styles.iconAction,
                    (locked || index === session.snapshot.blocks.length - 1) && { opacity: 0.3 },
                  ]}
                >
                  <Ionicons name="chevron-down" size={20} color={theme.text} />
                </Pressable>
              </View>
            );
          })}
        </View>

        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            {labels.session.addExerciseAction}
          </Text>
          <SegmentedControl<Placement>
            value={placement}
            onChange={setPlacement}
            options={[
              { value: "end", label: labels.session.addAtEnd },
              { value: "after", label: labels.session.addAfterCurrent },
            ]}
          />
          <Button
            label={labels.session.addExerciseAction}
            variant="secondary"
            onPress={() => setPickerOpen(true)}
            disabled={busy || (placement === "after" && !step)}
          />
          <TemplateUpdateSwitch
            templateExists={templateExists}
            value={addPermanent}
            explanation={labels.session.templateUpdateAdd}
            onValueChange={setAddPermanent}
          />
        </View>

        {step ? (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              {labels.session.setLabel} {step.setIndex + 1}
            </Text>
            <TemplateUpdateSwitch
              templateExists={templateExists}
              value={setPermanent}
              explanation={labels.session.templateUpdateSets}
              onValueChange={setSetPermanent}
            />
            <View style={styles.actions}>
              <Button
                label={labels.session.addSetAction}
                variant="secondary"
                onPress={() =>
                  addStep.mutate(
                    { sessionId: session.id, stepIndex, permanent: setPermanent },
                    { onError: alertError }
                  )
                }
                disabled={busy}
              />
              <Button
                label={labels.session.removeSetAction}
                variant="secondary"
                onPress={removeCurrentSet}
                disabled={busy}
              />
            </View>
          </View>
        ) : null}

        {step ? (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              {labels.session.variant}
            </Text>
            <Button
              label={labels.session.variantThisSet}
              variant="secondary"
              onPress={onOpenSetVariant}
            />
            <Button
              label={labels.session.variantFollowingSets}
              variant="secondary"
              onPress={() => onOpenFallbackVariant(false)}
            />
            <TemplateUpdateSwitch
              templateExists={templateExists}
              value={variantPermanent}
              explanation={labels.session.templateUpdateVariant}
              onValueChange={setVariantPermanent}
            />
            <Button
              label={labels.session.variantFallbackAction}
              variant="secondary"
              onPress={() => onOpenFallbackVariant(variantPermanent)}
            />
          </View>
        ) : null}

        <View style={styles.section}>
          <View style={styles.switchRow}>
            <Text style={[styles.switchLabel, { color: theme.text }]}>
              {labels.session.keepAwake}
            </Text>
            <Switch value={keepAwakeEnabled} onValueChange={onToggleKeepAwake} />
          </View>
          {notificationsKnown && !notificationsAllowed ? (
            <Text style={[styles.muted, { color: theme.textSecondary }]}>
              {labels.session.notificationsDenied}
            </Text>
          ) : null}
        </View>

        {step ? (
          <View style={styles.section}>
            <TemplateUpdateSwitch
              templateExists={templateExists}
              value={removePermanent}
              explanation={labels.session.templateUpdateRemove}
              onValueChange={setRemovePermanent}
            />
            <Button
              label={labels.session.removeExerciseAction}
              variant="secondary"
              onPress={removeCurrentExercise}
              disabled={busy}
            />
          </View>
        ) : null}

        <View style={styles.section}>
          <Button label={labels.session.endSession} onPress={onFinish} />
          <Button label={labels.session.abandonAction} variant="text" onPress={onAbandon} />
        </View>
      </BottomSheet>

      <ExercisePickerSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onConfirm={addSelected}
        title={labels.session.addExerciseAction}
      />
    </>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.two,
  },
  sectionTitle: {
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
  row: {
    minHeight: MinTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowLabel: {
    flex: 1,
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  iconAction: {
    width: 40,
    height: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  switchRow: {
    minHeight: MinTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  switchLabel: {
    flex: 1,
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  actions: {
    flexDirection: "row",
    gap: Spacing.two,
  },
  muted: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
  },
});
