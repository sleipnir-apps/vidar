import type { LocalSession } from "@/data/session.repository";
import type { LocalExercise } from "@/db/rows";
import type { PlanStep } from "@/domain/session-plan";
import { StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { FontSizes, Spacing } from "@/constants/theme";
import {
  useAddStep,
  useRemoveExerciseFromSession,
  useRemoveStep,
} from "@/features/sessions/use-live-session";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import { showAlert } from "@/lib/alert";

interface ExerciseEditSheetProps {
  visible: boolean;
  onClose: () => void;
  session: LocalSession;
  plan: PlanStep[];
  stepIndex: number;
  exercises: Map<string, LocalExercise>;
  onOpenFallbackVariant: () => void;
}

/**
 * Per-exercise edits during a live session. Everything here only changes this
 * session: the template is offered at the end, once the diff is known.
 */
export function ExerciseEditSheet({
  visible,
  onClose,
  session,
  plan,
  stepIndex,
  exercises,
  onOpenFallbackVariant,
}: ExerciseEditSheetProps) {
  const theme = useTheme();
  const addStep = useAddStep();
  const removeStep = useRemoveStep();
  const removeExercise = useRemoveExerciseFromSession();

  const step = plan[stepIndex] ?? null;
  const block = step ? session.snapshot.blocks.find((value) => value.id === step.blockId) : null;
  const item = block?.items.find((value) => value.id === step?.itemId) ?? null;
  const name = step
    ? (exercises.get(step.exerciseId)?.name ?? labels.session.unavailableExercise)
    : "";
  const lastSet = step
    ? ([...plan]
        .reverse()
        .find(
          (candidate) => candidate.blockId === step.blockId && candidate.itemId === step.itemId
        ) ?? null)
    : null;
  const busy = addStep.isPending || removeStep.isPending || removeExercise.isPending;

  function alertError() {
    showAlert(labels.session.saveError);
  }

  function confirmRemove() {
    if (!block || !item) return;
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
                permanent: false,
              },
              { onError: alertError, onSuccess: onClose }
            ),
        },
      ]
    );
  }

  return (
    <BottomSheet visible={visible} onClose={onClose} title={labels.session.exerciseEditTitle}>
      <Text style={[styles.name, { color: theme.text }]} numberOfLines={2}>
        {name}
      </Text>

      <View style={styles.actions}>
        <Button
          label={labels.session.addSetAction}
          variant="secondary"
          disabled={busy || !step}
          onPress={() =>
            addStep.mutate(
              { sessionId: session.id, stepIndex, permanent: false },
              { onError: alertError }
            )
          }
        />
        <Button
          label={labels.session.removeSetAction}
          variant="secondary"
          disabled={busy || !lastSet}
          onPress={() =>
            lastSet &&
            removeStep.mutate(
              { sessionId: session.id, stepIndex: lastSet.index, permanent: false },
              {
                onError: (error) =>
                  showAlert(
                    error instanceof Error && error.message === "lastSet"
                      ? labels.session.removeSetLast
                      : labels.session.saveError
                  ),
              }
            )
          }
        />
        <Button
          label={labels.session.variantFallbackAction}
          variant="secondary"
          onPress={() => {
            onClose();
            onOpenFallbackVariant();
          }}
        />
      </View>

      <Button label={labels.session.removeExerciseAction} variant="text" onPress={confirmRemove} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  name: {
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
  actions: {
    gap: Spacing.two,
  },
});
