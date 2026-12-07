import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { MonthCalendar } from "@/components/home/month-calendar";
import { ResumeBanner } from "@/components/session/resume-banner";
import { SettingsSheet } from "@/components/settings-sheet";
import { SyncIndicator } from "@/components/sync-indicator";
import { ActionSheetContent, type ActionSheetItem } from "@/components/ui/action-sheet-content";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconButton } from "@/components/ui/icon-button";
import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import type { RoutineDto, WorkoutTemplateDto } from "@template/contracts";
import { currentMonth, type MonthRef } from "@/domain/calendar";
import { formatDayLabel, formatDuration } from "@/domain/format";
import { nextEntry } from "@/domain/loop-rules";
import { countTemplateExercises } from "@/domain/template";
import {
  startErrorMessage,
  useCalendarCounts,
  useSessionsForDay,
  useStartSession,
} from "@/features/sessions/use-sessions";
import { useInProgressSession } from "@/features/sessions/use-live-session";
import { useRoutineAction, useRoutines } from "@/features/training/use-routines";
import { useTemplates } from "@/features/training/use-templates";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import { showAlert } from "@/lib/alert";

export default function HomeScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [month, setMonth] = useState<MonthRef>(currentMonth);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const counts = useCalendarCounts(month);
  const daySessions = useSessionsForDay(selectedDay);
  const { active } = useRoutines();
  const { templates } = useTemplates();
  const action = useRoutineAction();
  const startSession = useStartSession();
  const liveSession = useInProgressSession();

  const templateById = useMemo(() => {
    const map = new Map<string, WorkoutTemplateDto>();
    for (const template of templates) map.set(template.id, template);
    return map;
  }, [templates]);

  const entry = nextEntry(active);
  const nextTemplate = entry ? (templateById.get(entry.workoutTemplateId) ?? null) : null;

  function start() {
    if (!nextTemplate || !active) return;
    startSession.mutate(
      { templateId: nextTemplate.id, loopId: active.id },
      {
        onSuccess: (session) => router.push(`/session/${session.id}`),
        onError: (error) => {
          const code = startErrorMessage(error);
          if (code === "alreadyInProgress") {
            showAlert(labels.home.startAlreadyInProgress, undefined, [
              { text: labels.common.cancel, style: "cancel" },
              {
                text: labels.home.resumeAction,
                onPress: () => {
                  if (liveSession.session) {
                    router.push(`/session/${liveSession.session.id}`);
                  }
                },
              },
            ]);
            return;
          }
          const message =
            code === "templateNotFound"
              ? labels.home.startTemplateNotFound
              : code === "templateEmpty"
                ? labels.home.startTemplateEmpty
                : labels.home.startError;
          showAlert(message);
        },
      }
    );
  }

  function skip() {
    if (!active || !nextTemplate) return;
    showAlert(labels.home.skipConfirmTitle, labels.home.skipConfirmMessage(nextTemplate.name), [
      { text: labels.common.cancel, style: "cancel" },
      {
        text: labels.home.skipAction,
        onPress: () => action.mutate({ id: active.id, action: "advance" }),
      },
    ]);
  }

  const createActions: ActionSheetItem[] = [
    {
      label: labels.home.createTemplate,
      icon: "barbell-outline",
      onPress: () => router.push("/template/new"),
    },
    {
      label: labels.home.createLoop,
      icon: "repeat-outline",
      onPress: () => router.push("/loop/new"),
    },
  ];

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={[styles.title, { color: theme.text }]}>{labels.home.title}</Text>
            <SyncIndicator />
          </View>
          <IconButton
            icon="settings-outline"
            accessibilityLabel={labels.home.settingsAccessibility}
            onPress={() => setSettingsOpen(true)}
          />
        </View>

        <ResumeBanner />

        <MonthCalendar
          month={month}
          counts={counts}
          onChangeMonth={setMonth}
          onSelectDay={setSelectedDay}
        />

        <NextSessionCard
          active={active}
          template={nextTemplate}
          hasTemplateReference={entry !== null}
          starting={startSession.isPending}
          onStart={start}
          onSkip={skip}
          onCreateLoop={() => router.push("/loop/new")}
        />

        <Button
          label={labels.home.createAction}
          variant="secondary"
          onPress={() => setCreateOpen(true)}
        />
      </ScrollView>

      <SettingsSheet visible={settingsOpen} onClose={() => setSettingsOpen(false)} />

      <BottomSheet
        visible={selectedDay !== null}
        onClose={() => setSelectedDay(null)}
        title={selectedDay ? labels.home.daySessionsTitle(formatDayLabel(selectedDay)) : ""}
      >
        {daySessions.sessions.length === 0 ? (
          <Text style={[styles.muted, { color: theme.textSecondary }]}>
            {labels.home.daySessionsEmpty}
          </Text>
        ) : (
          daySessions.sessions.map((session) => (
            <Pressable
              key={session.id}
              accessibilityRole="button"
              accessibilityLabel={session.snapshot.name}
              onPress={() => {
                setSelectedDay(null);
                router.push(`/session/${session.id}`);
              }}
              style={({ pressed }) => [
                styles.sessionRow,
                { borderColor: theme.border },
                pressed && { opacity: 0.6 },
              ]}
            >
              <View style={styles.sessionText}>
                <Text style={[styles.sessionName, { color: theme.text }]}>
                  {session.snapshot.name}
                </Text>
                <Text style={[styles.muted, { color: theme.textSecondary }]}>
                  {session.status === "in_progress"
                    ? labels.home.daySessionInProgress
                    : labels.home.daySessionDuration(formatDuration(session.durationSec))}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
            </Pressable>
          ))
        )}
      </BottomSheet>

      <BottomSheet
        visible={createOpen}
        onClose={() => setCreateOpen(false)}
        title={labels.home.createTitle}
      >
        <ActionSheetContent
          actions={createActions}
          onAction={(item) => {
            setCreateOpen(false);
            item.onPress?.();
          }}
        />
      </BottomSheet>
    </SafeAreaView>
  );
}

interface NextSessionCardProps {
  active: RoutineDto | null;
  template: WorkoutTemplateDto | null;
  hasTemplateReference: boolean;
  starting: boolean;
  onStart: () => void;
  onSkip: () => void;
  onCreateLoop: () => void;
}

function NextSessionCard({
  active,
  template,
  hasTemplateReference,
  starting,
  onStart,
  onSkip,
  onCreateLoop,
}: NextSessionCardProps) {
  const theme = useTheme();

  return (
    <Card style={styles.next}>
      <Text style={[styles.cardTitle, { color: theme.text }]}>{labels.home.nextSessionTitle}</Text>

      {!active ? (
        <>
          <Text style={[styles.muted, { color: theme.textSecondary }]}>
            {labels.home.nextSessionNoLoop}
          </Text>
          <Button label={labels.home.createLoopAction} onPress={onCreateLoop} />
        </>
      ) : !hasTemplateReference ? (
        <Text style={[styles.muted, { color: theme.textSecondary }]}>
          {labels.home.nextSessionNoEntry}
        </Text>
      ) : !template ? (
        <>
          <Text style={[styles.muted, { color: theme.textSecondary }]}>
            {labels.home.startTemplateNotFound}
          </Text>
          <Button label={labels.home.skip} variant="secondary" onPress={onSkip} />
        </>
      ) : (
        <>
          <Text style={[styles.templateName, { color: theme.text }]}>{template.name}</Text>
          <Text style={[styles.muted, { color: theme.textSecondary }]}>
            {labels.home.nextSessionLoop(active.name)} ·{" "}
            {labels.home.nextSessionPosition(active.cursorIndex + 1, active.entries.length)} ·{" "}
            {labels.home.nextSessionExerciseCount(countTemplateExercises(template.blocks))}
          </Text>
          <View style={styles.actions}>
            <Button
              label={labels.home.start}
              onPress={onStart}
              loading={starting}
              disabled={template.blocks.length === 0}
            />
            <Button label={labels.home.skip} variant="secondary" onPress={onSkip} />
          </View>
          {template.blocks.length === 0 ? (
            <Text style={[styles.muted, { color: theme.textSecondary }]}>
              {labels.home.startTemplateEmpty}
            </Text>
          ) : null}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: {
    padding: Spacing.three,
    gap: Spacing.three,
    paddingBottom: Spacing.six,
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
  title: {
    fontSize: FontSizes.xl,
    fontWeight: 700,
  },
  next: {
    gap: Spacing.two,
  },
  cardTitle: {
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
  templateName: {
    fontSize: FontSizes.lg,
    fontWeight: 700,
  },
  muted: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
  },
  actions: {
    flexDirection: "row",
    gap: Spacing.two,
  },
  sessionRow: {
    minHeight: MinTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sessionText: {
    flex: 1,
    gap: 2,
  },
  sessionName: {
    fontSize: FontSizes.md,
    fontWeight: 600,
  },
});
