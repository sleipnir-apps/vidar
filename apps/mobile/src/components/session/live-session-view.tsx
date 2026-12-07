import type { PerformedSegment, SetTarget, TemplateItem } from "@template/contracts";
import { Ionicons } from "@expo/vector-icons";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { useEffect, useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { VariantPickerSheet } from "@/components/training/variant-picker-sheet";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { FontSizes, Radius, Spacing } from "@/constants/theme";
import { SettingsRepository } from "@/data/settings.repository";
import type { LocalSession } from "@/data/session.repository";
import { getDatabase } from "@/db/database";
import { lastTimeForStep, prefillForStep } from "@/domain/session-records";
import {
  buildPlan,
  isRestActive,
  isSessionComplete,
  isStepDone,
  performedSetFor,
  type LiveState,
  type PlanStep,
  type RatingValues,
} from "@/domain/session-plan";
import { useVariants } from "@/features/exercises/use-exercise-mutations";
import {
  useApplyRating,
  useFinishSession,
  useGoToStep,
  useKeepAwakePreference,
  usePastSetsForExercise,
  useSetSessionFallbackVariant,
  useSkipRest,
  useValidateStep,
} from "@/features/sessions/use-live-session";
import { useCancelSession } from "@/features/sessions/use-sessions";
import {
  cancelRestNotification,
  configureRestNotifications,
  scheduleRestNotification,
} from "@/features/sessions/rest-notifications";
import { useExerciseMap } from "@/features/training/use-exercise-map";
import { useTemplates } from "@/features/training/use-templates";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import { showAlert } from "@/lib/alert";
import { goBack } from "@/lib/navigation";
import { useSession } from "@/store/session.store";

import { RatingZone } from "./rating-zone";
import { RestTimer } from "./rest-timer";
import { SessionOptionsSheet } from "./session-options-sheet";
import { SetZone } from "./set-zone";
import { hasValue, inferTrackingType } from "./session-values";

const KEEP_AWAKE_TAG = "live-session";
const NOTIFICATIONS_ASKED_KEY = "restNotificationsAsked";

type NotificationStatus = "unknown" | "granted" | "denied";

type VariantTarget =
  { kind: "segment"; index: number } | { kind: "set" } | { kind: "fallback"; permanent: boolean };

interface LiveSessionViewProps {
  session: LocalSession;
  initialFinishEarly?: boolean;
}

function stateOf(session: LocalSession): LiveState {
  return {
    status: session.status,
    snapshot: session.snapshot,
    performed: session.performed,
    notes: session.notes,
    restEndsAt: session.restEndsAt,
    currentStepIndex: session.currentStepIndex,
    pendingRating: session.pendingRating,
    restDurationSec: session.restDurationSec,
    restStepIndex: session.restStepIndex,
    pausedMs: session.pausedMs,
  };
}

function templateItemFor(step: PlanStep): TemplateItem {
  return {
    id: step.itemId,
    exerciseId: step.exerciseId,
    note: null,
    restSec: null,
    fallbackVariantId: null,
    sets: [step.set],
  };
}

/** The whole live workout experience: header, rest, set/rating zones and options. */
export function LiveSessionView({ session, initialFinishEarly = false }: LiveSessionViewProps) {
  const theme = useTheme();
  const userId = useSession().user?.id ?? "";
  const plan = useMemo(() => buildPlan(session.snapshot), [session.snapshot]);
  const state = useMemo(() => stateOf(session), [session]);
  const stepIndex = Math.min(Math.max(session.currentStepIndex, 0), Math.max(plan.length - 1, 0));
  const step = plan[stepIndex] ?? null;
  const block = step
    ? (session.snapshot.blocks.find((value) => value.id === step.blockId) ?? null)
    : null;
  const item =
    block && step ? (block.items.find((value) => value.id === step.itemId) ?? null) : null;
  const exerciseIds = useMemo(
    () =>
      session.snapshot.blocks.flatMap((value) =>
        value.items.map((currentItem) => currentItem.exerciseId)
      ),
    [session.snapshot.blocks]
  );
  const { exercises } = useExerciseMap(exerciseIds);
  const exercise = step ? (exercises.get(step.exerciseId) ?? null) : null;
  const trackingType =
    exercise?.trackingType ?? inferTrackingType(step?.set.target ?? emptyTarget());
  const { variants } = useVariants(step?.exerciseId);
  const pastSets = usePastSetsForExercise(step?.exerciseId);
  const variantLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const variant of variants) map.set(variant.id, variant.label);
    return map;
  }, [variants]);

  const validateStep = useValidateStep();
  const applyRating = useApplyRating();
  const goToStep = useGoToStep();
  const skipRest = useSkipRest();
  const finishSession = useFinishSession();
  const cancelSession = useCancelSession();
  const setFallbackVariant = useSetSessionFallbackVariant();
  const keepAwake = useKeepAwakePreference();
  const { templates } = useTemplates();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(initialFinishEarly);
  const [draft, setDraft] = useState<{ stepId: string; segments: PerformedSegment[] } | null>(null);
  const [variantTarget, setVariantTarget] = useState<VariantTarget | null>(null);
  const [setError, setSetError] = useState<string | null>(null);
  const [ratingError, setRatingError] = useState<string | null>(null);
  const [notificationStatus, setNotificationStatus] = useState<NotificationStatus>("unknown");

  const doneCount = plan.filter((currentStep) => isStepDone(state, currentStep)).length;
  const complete = isSessionComplete(state, plan);
  const restActive = isRestActive(state, Date.now());
  const templateExists = session.templateId
    ? templates.some((template) => template.id === session.templateId)
    : false;

  const prefill = useMemo(() => {
    if (!step) return null;
    return prefillForStep(step, item ?? templateItemFor(step), pastSets.sets);
  }, [step, item, pastSets.sets]);

  const segments =
    draft && step && draft.stepId === step.id ? draft.segments : (prefill?.segments ?? []);
  const existingSet = step ? performedSetFor(state, step.id) : null;
  const note =
    step && existingSet
      ? (session.performed.find((value) => value.exerciseId === step.exerciseId)?.note ?? null)
      : null;
  const lastTime = step && pastSets.sets.length > 0 ? lastTimeForStep(step, pastSets.sets) : null;

  useEffect(() => {
    if (keepAwake.enabled) {
      void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
    } else {
      void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
    }
    return () => {
      void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
    };
  }, [keepAwake.enabled]);

  useEffect(() => {
    let cancelled = false;
    if (Platform.OS === "web") {
      setNotificationStatus("denied");
      return () => {
        cancelled = true;
      };
    }
    void (async () => {
      const db = await getDatabase();
      const settings = new SettingsRepository(db);
      const asked = await settings.getAppSetting(userId, NOTIFICATIONS_ASKED_KEY);
      if (cancelled) return;
      if (asked === null) {
        showAlert(
          labels.session.notificationsPermissionTitle,
          labels.session.notificationsPermissionMessage,
          [
            {
              text: labels.session.notificationsLater,
              style: "cancel",
              onPress: () => {
                void settings.setAppSetting(userId, NOTIFICATIONS_ASKED_KEY, "later");
              },
            },
            {
              text: labels.session.notificationsAllow,
              onPress: () => {
                void settings.setAppSetting(userId, NOTIFICATIONS_ASKED_KEY, "asked");
                void configureRestNotifications()
                  .then((granted) => {
                    if (!cancelled) setNotificationStatus(granted ? "granted" : "denied");
                  })
                  .catch(() => {
                    if (!cancelled) setNotificationStatus("denied");
                  });
              },
            },
          ]
        );
        setNotificationStatus("denied");
        return;
      }
      if (asked !== "asked") {
        setNotificationStatus("denied");
        return;
      }
      const granted = await configureRestNotifications().catch(() => false);
      if (!cancelled) setNotificationStatus(granted ? "granted" : "denied");
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (notificationStatus !== "granted") return;
    if (!session.restEndsAt || Date.parse(session.restEndsAt) <= Date.now()) {
      void cancelRestNotification();
      return;
    }
    const nextIndex = (session.restStepIndex ?? stepIndex) + 1;
    const next = plan[nextIndex] ?? null;
    if (!next) {
      void scheduleRestNotification(Date.parse(session.restEndsAt), labels.session.restDoneTitle);
      return;
    }
    const name = exercises.get(next.exerciseId)?.name ?? labels.session.unavailableExercise;
    const nextItem = session.snapshot.blocks
      .find((value) => value.id === next.blockId)
      ?.items.find((value) => value.id === next.itemId);
    const setLabel =
      next.set.kind === "warmup"
        ? labels.session.warmup
        : labels.session.setPosition(next.setIndex + 1, nextItem?.sets.length ?? next.setIndex + 1);
    void scheduleRestNotification(
      Date.parse(session.restEndsAt),
      labels.session.restDoneBody(name, setLabel)
    );
  }, [
    notificationStatus,
    session.restEndsAt,
    session.restStepIndex,
    plan,
    exercises,
    stepIndex,
    session.snapshot.blocks,
  ]);

  function updateSegments(next: PerformedSegment[]) {
    if (!step) return;
    setSetError(null);
    setDraft({ stepId: step.id, segments: next });
  }

  function openSetVariant(index: number) {
    setVariantTarget({ kind: "segment", index });
  }

  function handleVariantSelected(variantId: string | null) {
    const target = variantTarget;
    setVariantTarget(null);
    if (!target || !step) return;
    if (target.kind === "segment") {
      updateSegments(
        segments.map((segment, index) =>
          index === target.index ? { ...segment, variantId } : segment
        )
      );
      return;
    }
    if (target.kind === "set") {
      updateSegments(segments.map((segment) => ({ ...segment, variantId })));
      return;
    }
    setFallbackVariant.mutate(
      {
        sessionId: session.id,
        blockId: step.blockId,
        itemId: step.itemId,
        variantId,
        permanent: target.permanent,
      },
      { onError: () => showAlert(labels.session.saveError) }
    );
  }

  function validate() {
    if (!step) return;
    const cleaned = segments.filter(hasValue);
    if (cleaned.length === 0) {
      setSetError(labels.session.valuesRequired);
      return;
    }
    setSetError(null);
    validateStep.mutate(
      {
        sessionId: session.id,
        stepIndex,
        values: { segments: cleaned },
        exerciseName: exercise?.name ?? labels.session.unavailableExercise,
      },
      {
        onSuccess: () => {
          setDraft(null);
          setRatingError(null);
        },
        onError: () => setSetError(labels.session.saveError),
      }
    );
  }

  function submitRating(values: RatingValues) {
    if (!step) return;
    const cleaned = values.segments.filter(hasValue);
    if (cleaned.length === 0) {
      setRatingError(labels.session.valuesRequired);
      return;
    }
    setRatingError(null);
    applyRating.mutate(
      {
        sessionId: session.id,
        stepIndex,
        rating: { ...values, segments: cleaned },
        exerciseName: exercise?.name ?? labels.session.unavailableExercise,
      },
      {
        onError: () => setRatingError(labels.session.saveError),
      }
    );
  }

  function navigate(nextIndex: number) {
    if (nextIndex < 0 || nextIndex >= plan.length) return;
    setSetError(null);
    setRatingError(null);
    goToStep.mutate({ sessionId: session.id, stepIndex: nextIndex });
  }

  function handleSkipRest() {
    void cancelRestNotification();
    skipRest.mutate({ sessionId: session.id });
  }

  function finish() {
    setOptionsOpen(false);
    if (doneCount === 0) {
      showAlert(labels.session.finishNoSets);
      return;
    }
    if (complete) {
      runFinish(false, true);
      return;
    }
    setFinishOpen(true);
  }

  function runFinish(early: boolean, countInLoop: boolean) {
    setFinishOpen(false);
    finishSession.mutate(
      { sessionId: session.id, early, countInLoop },
      {
        onSuccess: () => {
          void cancelRestNotification();
        },
        onError: () => showAlert(labels.session.finishError),
      }
    );
  }

  function abandon() {
    setOptionsOpen(false);
    showAlert(labels.session.abandonConfirmTitle, labels.session.abandonConfirmMessage, [
      { text: labels.common.cancel, style: "cancel" },
      {
        text: labels.session.abandonAction,
        style: "destructive",
        onPress: () => {
          void cancelRestNotification();
          cancelSession.mutate(session.id, {
            onSuccess: () => goBack("/"),
            onError: () => showAlert(labels.session.abandonError),
          });
        },
      },
    ]);
  }

  if (!step) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <View style={styles.empty}>
          <Text style={[styles.muted, { color: theme.textSecondary }]}>
            {labels.session.noMoreSteps}
          </Text>
          <Button label={labels.session.endSession} onPress={finish} />
        </View>
      </SafeAreaView>
    );
  }

  const exerciseName = exercise?.name ?? labels.session.unavailableExercise;
  const blockExerciseNames = block
    ? block.items.map(
        (value) => exercises.get(value.exerciseId)?.name ?? labels.session.unavailableExercise
      )
    : [];
  const roundLabel =
    block && block.kind !== "single" ? labels.session.round(step.round, block.rounds) : null;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <IconButton
            icon="chevron-back"
            accessibilityLabel={labels.common.back}
            onPress={() => goBack("/")}
          />
          <View style={styles.headerText}>
            <Text style={[styles.exerciseName, { color: theme.text }]} numberOfLines={2}>
              {exerciseName}
            </Text>
            {block && block.kind !== "single" ? (
              <Text style={[styles.blockList, { color: theme.textSecondary }]} numberOfLines={2}>
                {blockExerciseNames.join(" · ")}
              </Text>
            ) : null}
            <View style={styles.metaRow}>
              <Text style={[styles.meta, { color: theme.textSecondary }]}>
                {labels.session.exercisePosition(
                  step.blockIndex + 1,
                  session.snapshot.blocks.length
                )}
              </Text>
              <Text style={[styles.meta, { color: theme.textSecondary }]}>
                {step.set.kind === "warmup"
                  ? labels.session.warmup
                  : labels.session.setPosition(
                      step.setIndex + 1,
                      item?.sets.length ?? step.setIndex + 1
                    )}
              </Text>
              {roundLabel ? (
                <Text style={[styles.meta, { color: theme.textSecondary }]}>{roundLabel}</Text>
              ) : null}
            </View>
          </View>
          <IconButton
            icon="ellipsis-horizontal"
            accessibilityLabel={labels.session.options}
            onPress={() => setOptionsOpen(true)}
          />
        </View>

        <View style={[styles.progressTrack, { backgroundColor: theme.surface }]}>
          <View
            style={[
              styles.progressFill,
              {
                backgroundColor: theme.inverted,
                width: `${plan.length === 0 ? 0 : (doneCount / plan.length) * 100}%`,
              },
            ]}
          />
        </View>
        <Text style={[styles.progressLabel, { color: theme.textSecondary }]}>
          {labels.session.progress(doneCount, plan.length)}
        </Text>
      </View>

      <View style={styles.navigation}>
        <IconButton
          icon="chevron-back"
          accessibilityLabel={labels.session.previousAction}
          onPress={() => navigate(stepIndex - 1)}
          disabled={stepIndex === 0}
        />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pills}
        >
          {plan.map((currentStep) => {
            const selected = currentStep.index === stepIndex;
            const done = isStepDone(state, currentStep);
            return (
              <Pressable
                key={currentStep.id}
                accessibilityRole="button"
                accessibilityLabel={`${labels.session.setPosition(
                  currentStep.setIndex + 1,
                  item?.sets.length ?? currentStep.setIndex + 1
                )}${done ? ` · ${labels.session.exerciseDone}` : ""}`}
                accessibilityState={{ selected }}
                onPress={() => navigate(currentStep.index)}
                style={[
                  styles.pill,
                  {
                    backgroundColor: selected ? theme.inverted : theme.surface,
                    borderColor: selected ? theme.inverted : theme.border,
                  },
                ]}
              >
                {done ? (
                  <Ionicons
                    name="checkmark"
                    size={14}
                    color={selected ? theme.onInverted : theme.text}
                  />
                ) : null}
                <Text
                  style={[
                    styles.pillLabel,
                    { color: selected ? theme.onInverted : theme.textSecondary },
                  ]}
                >
                  {currentStep.setIndex + 1}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <IconButton
          icon="chevron-forward"
          accessibilityLabel={labels.session.nextAction}
          onPress={() => navigate(stepIndex + 1)}
          disabled={stepIndex >= plan.length - 1}
        />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {restActive && session.restEndsAt ? (
            <RestTimer
              endsAt={session.restEndsAt}
              durationSec={session.restDurationSec}
              onSkip={handleSkipRest}
            />
          ) : null}

          {existingSet ? (
            <RatingZone
              key={`${step.id}:${existingSet.completedAt ?? ""}`}
              set={existingSet}
              trackingType={trackingType}
              note={note}
              variantLabels={variantLabels}
              saving={applyRating.isPending}
              error={ratingError}
              onOpenVariant={openSetVariant}
              onOk={submitRating}
            />
          ) : (
            <SetZone
              trackingType={trackingType}
              segments={segments}
              variantLabels={variantLabels}
              lastTime={lastTime}
              exerciseAvailable={exercise !== null}
              saving={validateStep.isPending}
              error={setError}
              onChangeSegments={updateSegments}
              onOpenVariant={openSetVariant}
              onValidate={validate}
            />
          )}

          {complete ? (
            <Button
              label={labels.session.finishAction}
              onPress={finish}
              loading={finishSession.isPending}
            />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      <SessionOptionsSheet
        visible={optionsOpen}
        onClose={() => setOptionsOpen(false)}
        session={session}
        plan={plan}
        stepIndex={stepIndex}
        exercises={exercises}
        templateExists={templateExists}
        keepAwakeEnabled={keepAwake.enabled}
        onToggleKeepAwake={keepAwake.setEnabled}
        notificationsAllowed={notificationStatus === "granted"}
        notificationsKnown={notificationStatus !== "unknown"}
        onOpenSetVariant={() => {
          setOptionsOpen(false);
          setVariantTarget({ kind: "set" });
        }}
        onOpenFallbackVariant={(permanent) => {
          setOptionsOpen(false);
          setVariantTarget({ kind: "fallback", permanent });
        }}
        onFinish={finish}
        onAbandon={abandon}
      />

      <VariantPickerSheet
        visible={variantTarget !== null}
        onClose={() => setVariantTarget(null)}
        exercise={exercise}
        value={
          variantTarget?.kind === "segment"
            ? (segments[variantTarget.index]?.variantId ?? null)
            : variantTarget?.kind === "set"
              ? (segments[0]?.variantId ?? null)
              : (item?.fallbackVariantId ?? null)
        }
        onSelect={handleVariantSelected}
      />

      <BottomSheet
        visible={finishOpen}
        onClose={() => setFinishOpen(false)}
        title={labels.session.finishEarlyTitle}
      >
        <Text style={[styles.muted, { color: theme.textSecondary }]}>
          {labels.session.finishEarlyMessage(doneCount, plan.length)}
        </Text>
        <Button label={labels.session.countInLoop} onPress={() => runFinish(true, true)} />
        <Button
          label={labels.session.doNotCountInLoop}
          variant="secondary"
          onPress={() => runFinish(true, false)}
        />
        <Button label={labels.common.cancel} variant="text" onPress={() => setFinishOpen(false)} />
      </BottomSheet>
    </SafeAreaView>
  );
}

function emptyTarget(): SetTarget {
  return { reps: null, weightKg: null, durationSec: null, distanceM: null };
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
  header: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    gap: Spacing.two,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.two,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  exerciseName: {
    fontSize: FontSizes.lg,
    fontWeight: 700,
  },
  blockList: {
    fontSize: FontSizes.xs,
    lineHeight: 16,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  meta: {
    fontSize: FontSizes.sm,
    fontVariant: ["tabular-nums"],
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    overflow: "hidden",
  },
  progressFill: {
    height: 4,
  },
  progressLabel: {
    fontSize: FontSizes.xs,
    fontVariant: ["tabular-nums"],
  },
  navigation: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
  },
  pills: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
    paddingHorizontal: Spacing.one,
  },
  pill: {
    minWidth: 36,
    height: 36,
    borderRadius: Radius.xl,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    paddingHorizontal: Spacing.one,
  },
  pillLabel: {
    fontSize: FontSizes.xs,
    fontWeight: 700,
    fontVariant: ["tabular-nums"],
  },
  content: {
    flexGrow: 1,
    justifyContent: "flex-end",
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.four,
    gap: Spacing.three,
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.three,
    padding: Spacing.four,
  },
  muted: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
    textAlign: "center",
  },
});
