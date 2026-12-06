import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconButton } from "@/components/ui/icon-button";
import { ScreenHeader } from "@/components/ui/screen-header";
import { FontSizes, Spacing } from "@/constants/theme";
import { countTemplateExercises } from "@/domain/template";
import { formatDuration, formatTime } from "@/domain/format";
import { useCancelSession, useSessionById } from "@/features/sessions/use-sessions";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import { showAlert } from "@/lib/alert";

/** Provisional screen for an in-progress session, and step-5 placeholder for the rest. */
export default function SessionScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();
  const id = typeof params.id === "string" ? params.id : "";
  const { session, isLoading } = useSessionById(id);
  const cancelSession = useCancelSession();

  function cancel() {
    showAlert(labels.session.cancelConfirmTitle, labels.session.cancelConfirmMessage, [
      { text: labels.common.cancel, style: "cancel" },
      {
        text: labels.session.cancelAction,
        style: "destructive",
        onPress: () => {
          cancelSession.mutate(id, {
            onSuccess: () => router.back(),
            onError: () => showAlert(labels.session.cancelError),
          });
        },
      },
    ]);
  }

  if (isLoading) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <ScreenHeader
          title={labels.session.detailTitle}
          left={
            <IconButton
              icon="chevron-back"
              accessibilityLabel={labels.common.back}
              onPress={() => router.back()}
            />
          }
        />
        <View style={styles.centered}>
          <ActivityIndicator color={theme.text} />
        </View>
      </SafeAreaView>
    );
  }

  if (!session) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <ScreenHeader
          title={labels.session.detailTitle}
          left={
            <IconButton
              icon="chevron-back"
              accessibilityLabel={labels.common.back}
              onPress={() => router.back()}
            />
          }
        />
        <View style={styles.centered}>
          <Text style={[styles.muted, { color: theme.textSecondary }]}>
            {labels.session.missing}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const isLive = session.status === "in_progress";
  const exerciseCount = countTemplateExercises(session.snapshot.blocks);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title={isLive ? labels.session.liveTitle : labels.session.detailTitle}
        left={
          <IconButton
            icon="chevron-back"
            accessibilityLabel={labels.common.back}
            onPress={() => router.back()}
          />
        }
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={[styles.name, { color: theme.text }]}>{session.snapshot.name}</Text>
        <View style={styles.metaRow}>
          <Text style={[styles.meta, { color: theme.textSecondary }]}>
            {labels.session.startedAt(formatTime(session.startedAt))}
          </Text>
          <Text style={[styles.meta, { color: theme.textSecondary }]}>
            {labels.session.exercises(exerciseCount)}
          </Text>
        </View>

        {isLive ? (
          <>
            <Card style={styles.card}>
              <Text style={[styles.cardText, { color: theme.text }]}>
                {labels.session.livePlaceholder}
              </Text>
            </Card>
            <Button
              label={labels.session.cancelAction}
              variant="secondary"
              loading={cancelSession.isPending}
              onPress={cancel}
            />
          </>
        ) : (
          <>
            <Card style={styles.card}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>
                {session.status === "completed"
                  ? labels.session.completed
                  : labels.session.endedEarly}
              </Text>
              {session.durationSec !== null ? (
                <Text style={[styles.cardText, { color: theme.textSecondary }]}>
                  {labels.session.duration(formatDuration(session.durationSec))}
                </Text>
              ) : null}
              <Text style={[styles.cardText, { color: theme.textSecondary }]}>
                {labels.session.detailSoon}
              </Text>
            </Card>
            <View style={styles.noteBlock}>
              <Text style={[styles.noteTitle, { color: theme.text }]}>{labels.session.note}</Text>
              <Text style={[styles.cardText, { color: theme.textSecondary }]}>
                {session.notes ?? labels.session.noNote}
              </Text>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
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
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    paddingBottom: Spacing.six,
  },
  name: {
    fontSize: FontSizes.xl,
    fontWeight: 700,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.three,
  },
  meta: {
    fontSize: FontSizes.sm,
    fontVariant: ["tabular-nums"],
  },
  card: {
    gap: Spacing.two,
  },
  cardTitle: {
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
  cardText: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
  },
  noteBlock: {
    gap: Spacing.one,
  },
  noteTitle: {
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
  muted: {
    fontSize: FontSizes.sm,
    textAlign: "center",
  },
});
