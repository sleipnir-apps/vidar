import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FontSizes, Spacing } from "@/constants/theme";
import { formatDuration } from "@/domain/format";
import { buildPlanFor, isStepDone } from "@/domain/session-plan";
import { useInProgressSession, useInProgressSessions } from "@/features/sessions/use-live-session";
import { useCancelSession } from "@/features/sessions/use-sessions";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import { showAlert } from "@/lib/alert";

const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;

/** Offers to resume a live session, including one left on another device. */
export function ResumeBanner() {
  const theme = useTheme();
  const router = useRouter();
  const { session } = useInProgressSession();
  const { sessions } = useInProgressSessions();
  const cancelSession = useCancelSession();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!session) return;
    const interval = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(interval);
  }, [session]);

  const progress = useMemo(() => {
    if (!session) return { done: 0, total: 0 };
    const plan = buildPlanFor(session.snapshot, session.skippedExerciseIds);
    const state = {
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
      skippedExerciseIds: session.skippedExerciseIds,
    };
    return {
      done: plan.filter((step) => isStepDone(state, step)).length,
      total: plan.length,
    };
  }, [session]);

  if (!session) return null;

  const elapsedSec = Math.max(
    0,
    Math.floor((now - Date.parse(session.startedAt) - session.pausedMs) / 1000)
  );
  const old = now - Date.parse(session.startedAt) > TWELVE_HOURS_MS;
  const others = sessions.filter((value) => value.id !== session.id);

  function resume() {
    router.push(`/session/${session?.id}`);
  }

  function finishEarly() {
    router.push(`/session/${session?.id}?early=1`);
  }

  function abandon() {
    showAlert(labels.session.abandonConfirmTitle, labels.session.abandonConfirmMessage, [
      { text: labels.common.cancel, style: "cancel" },
      {
        text: labels.home.abandonAction,
        style: "destructive",
        onPress: () => {
          cancelSession.mutate(session?.id ?? "", {
            onError: () => showAlert(labels.session.abandonError),
          });
        },
      },
    ]);
  }

  return (
    <Card style={styles.card}>
      <View style={styles.header}>
        <Ionicons name="play-circle-outline" size={20} color={theme.text} />
        <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
          {session.snapshot.name}
        </Text>
      </View>
      <Text style={[styles.meta, { color: theme.textSecondary }]}>
        {labels.home.elapsed(formatDuration(elapsedSec))} ·{" "}
        {labels.home.resumeProgress(progress.done, progress.total)}
      </Text>
      {progress.done === 0 ? (
        <Text style={[styles.meta, { color: theme.textSecondary }]}>{labels.home.noProgress}</Text>
      ) : null}
      {old ? (
        <Text style={[styles.old, { color: theme.textSecondary }]}>{labels.home.oldSession}</Text>
      ) : null}
      {others.length > 0 ? (
        <Text style={[styles.old, { color: theme.textSecondary }]}>
          {labels.home.otherInProgress} · {others.length}
        </Text>
      ) : null}
      <View style={styles.actions}>
        <Button
          label={labels.home.resumeAction}
          onPress={resume}
          disabled={cancelSession.isPending}
        />
        {old ? (
          <Button label={labels.session.finishAction} variant="secondary" onPress={finishEarly} />
        ) : null}
        <Button
          label={labels.home.abandonAction}
          variant="text"
          onPress={abandon}
          loading={cancelSession.isPending}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  name: {
    flex: 1,
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
  meta: {
    fontSize: FontSizes.sm,
    fontVariant: ["tabular-nums"],
  },
  old: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
});
