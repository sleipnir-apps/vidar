import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ActionSheetContent, type ActionSheetItem } from "@/components/ui/action-sheet-content";
import { ResumeBanner } from "@/components/session/resume-banner";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconButton } from "@/components/ui/icon-button";
import { ScreenHeader } from "@/components/ui/screen-header";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import type { RoutineDto, WorkoutTemplateDto } from "@template/contracts";
import { countTemplateExercises, estimateTemplateDurationSec } from "@/domain/template";
import { formatDuration } from "@/domain/format";
import {
  useRoutines,
  useRoutineAction,
  useDuplicateRoutine,
} from "@/features/training/use-routines";
import {
  useDeleteTemplate,
  useDuplicateTemplate,
  useTemplates,
} from "@/features/training/use-templates";
import { useSyncRefresh } from "@/hooks/use-sync-refresh";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import { showAlert } from "@/lib/alert";

type TrainingTab = "sessions" | "loops";

export default function TrainingScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [tab, setTab] = useState<TrainingTab>("sessions");

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScreenHeader title={labels.training.title} />
      <View style={styles.banner}>
        <ResumeBanner />
      </View>
      <View style={styles.segments}>
        <SegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { value: "sessions", label: labels.training.schedules },
            { value: "loops", label: labels.training.loops },
          ]}
        />
      </View>
      {tab === "sessions" ? <TemplatesList /> : <LoopsList />}
      <View style={[styles.footer, { borderTopColor: theme.border }]}>
        <Button
          label={tab === "sessions" ? labels.training.createTemplate : labels.training.createLoop}
          onPress={() => router.push(tab === "sessions" ? "/template/new" : "/loop/new")}
        />
      </View>
    </SafeAreaView>
  );
}

function TemplatesList() {
  const theme = useTheme();
  const router = useRouter();
  const { templates } = useTemplates();
  const { active } = useRoutines();
  const deleteTemplate = useDeleteTemplate();
  const duplicateTemplate = useDuplicateTemplate();
  const { refreshing, onRefresh } = useSyncRefresh();
  const [search, setSearch] = useState("");
  const [menu, setMenu] = useState<WorkoutTemplateDto | null>(null);

  const activeTemplateIds = useMemo(
    () => new Set((active?.entries ?? []).map((entry) => entry.workoutTemplateId)),
    [active]
  );
  const filtered = search
    ? templates.filter((template) => template.name.toLowerCase().includes(search.toLowerCase()))
    : templates;

  function confirmDelete(template: WorkoutTemplateDto) {
    showAlert(
      labels.training.deleteTemplateTitle,
      labels.training.deleteTemplateMessage(template.name),
      [
        { text: labels.common.cancel, style: "cancel" },
        {
          text: labels.common.delete,
          style: "destructive",
          onPress: () => {
            deleteTemplate.mutate(template.id, {
              onSuccess: (result) => {
                if (result) {
                  showAlert(
                    labels.training.deleteTemplateUsedTitle,
                    labels.training.deleteTemplateUsedMessage(
                      result.loops.map((loop) => loop.name).join(", ")
                    )
                  );
                }
              },
            });
          },
        },
      ]
    );
  }

  const actions: ActionSheetItem[] = menu
    ? [
        {
          label: labels.common.edit,
          icon: "create-outline",
          onPress: () => router.push(`/template/${menu.id}/edit`),
        },
        {
          label: labels.common.duplicate,
          icon: "copy-outline",
          onPress: () => duplicateTemplate.mutate(menu.id),
        },
        {
          label: labels.common.delete,
          icon: "trash-outline",
          destructive: true,
          onPress: () => confirmDelete(menu),
        },
      ]
    : [];

  return (
    <>
      {templates.length > 8 ? (
        <View style={styles.searchRow}>
          <SearchField
            value={search}
            onChangeText={setSearch}
            placeholder={labels.training.searchPlaceholder}
          />
        </View>
      ) : null}
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.text} />
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="barbell-outline" size={32} color={theme.textSecondary} />
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              {templates.length === 0
                ? labels.training.sessionsEmpty
                : labels.templateEditor.pickerNoResult}
            </Text>
            {templates.length === 0 ? (
              <Button
                label={labels.training.createTemplate}
                variant="secondary"
                onPress={() => router.push("/template/new")}
              />
            ) : null}
          </View>
        }
        renderItem={({ item }) => {
          const inLoop = activeTemplateIds.has(item.id);
          return (
            <Card style={styles.card}>
              <View style={styles.cardRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={item.name}
                  onPress={() => router.push(`/template/${item.id}/edit`)}
                  style={({ pressed }) => [styles.cardText, pressed && { opacity: 0.75 }]}
                >
                  <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={2}>
                    {item.name}
                  </Text>
                  <Text style={[styles.cardMeta, { color: theme.textSecondary }]}>
                    {labels.training.sessionMeta(
                      countTemplateExercises(item.blocks),
                      formatDuration(estimateTemplateDurationSec(item.blocks))
                    )}
                  </Text>
                  {inLoop ? (
                    <View style={styles.badgeRow}>
                      <Ionicons name="repeat-outline" size={14} color={theme.textSecondary} />
                      <Text style={[styles.badge, { color: theme.textSecondary }]}>
                        {labels.training.inActiveLoop}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
                <IconButton
                  icon="ellipsis-horizontal"
                  accessibilityLabel={labels.common.more}
                  onPress={() => setMenu(item)}
                />
              </View>
            </Card>
          );
        }}
      />

      <BottomSheet
        visible={menu !== null}
        onClose={() => setMenu(null)}
        title={labels.training.actionsTitle}
      >
        <ActionSheetContent
          actions={actions}
          onAction={(action) => {
            setMenu(null);
            action.onPress?.();
          }}
        />
      </BottomSheet>
    </>
  );
}

function LoopsList() {
  const theme = useTheme();
  const router = useRouter();
  const { routines, active } = useRoutines();
  const { templates } = useTemplates();
  const action = useRoutineAction();
  const duplicate = useDuplicateRoutine();
  const { refreshing, onRefresh } = useSyncRefresh();
  const [menu, setMenu] = useState<RoutineDto | null>(null);
  const [archivedOpen, setArchivedOpen] = useState(false);

  const templateNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const template of templates) map.set(template.id, template.name);
    return map;
  }, [templates]);

  const activeLoops = routines.filter((routine) => routine.status === "active");
  const otherLoops = routines.filter((routine) => routine.status !== "active");
  const data = archivedOpen ? [...activeLoops, ...otherLoops] : activeLoops;

  function statusLabel(routine: RoutineDto): string {
    if (routine.status === "active") return labels.training.statusActive;
    if (routine.status === "completed") return labels.training.statusCompleted;
    return labels.training.statusArchived;
  }

  function activate(routine: RoutineDto) {
    const other = routines.find((value) => value.status === "active" && value.id !== routine.id);
    const run = () => action.mutate({ id: routine.id, action: "activate" });
    if (!other) {
      run();
      return;
    }
    showAlert(routine.name, labels.training.activateWarning, [
      { text: labels.common.cancel, style: "cancel" },
      { text: labels.training.activate, onPress: run },
    ]);
  }

  function confirmDelete(routine: RoutineDto) {
    showAlert(labels.training.deleteLoopTitle, labels.training.deleteLoopMessage(routine.name), [
      { text: labels.common.cancel, style: "cancel" },
      {
        text: labels.common.delete,
        style: "destructive",
        onPress: () => action.mutate({ id: routine.id, action: "delete" }),
      },
    ]);
  }

  const statusAction: ActionSheetItem | null = menu
    ? menu.status !== "active"
      ? {
          label: labels.training.activate,
          icon: "play-outline",
          onPress: () => activate(menu),
        }
      : {
          label: labels.training.archive,
          icon: "archive-outline",
          onPress: () => action.mutate({ id: menu.id, action: "archive" }),
        }
    : null;

  const actions: ActionSheetItem[] =
    menu && statusAction
      ? [
          {
            label: labels.common.edit,
            icon: "create-outline",
            onPress: () => router.push(`/loop/${menu.id}/edit`),
          },
          statusAction,
          {
            label: labels.common.duplicate,
            icon: "copy-outline",
            onPress: () => duplicate.mutate(menu.id),
          },
          {
            label: labels.common.delete,
            icon: "trash-outline",
            destructive: true,
            onPress: () => confirmDelete(menu),
          },
        ]
      : [];

  return (
    <>
      <FlatList
        data={data}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.text} />
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="repeat-outline" size={32} color={theme.textSecondary} />
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              {labels.training.loopsEmpty}
            </Text>
            <Button
              label={labels.training.createLoop}
              variant="secondary"
              onPress={() => router.push("/loop/new")}
            />
          </View>
        }
        ListFooterComponent={
          otherLoops.length > 0 ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: archivedOpen }}
              onPress={() => setArchivedOpen((value) => !value)}
              style={[styles.archiveToggle, { borderColor: theme.border }]}
            >
              <Ionicons
                name={archivedOpen ? "chevron-down" : "chevron-forward"}
                size={18}
                color={theme.textSecondary}
              />
              <Text style={[styles.archiveLabel, { color: theme.textSecondary }]}>
                {labels.training.archivedSection} ({otherLoops.length})
              </Text>
            </Pressable>
          ) : null
        }
        renderItem={({ item }) => {
          const nextEntry = item.status === "active" ? item.entries[item.cursorIndex] : null;
          const nextName = nextEntry ? templateNames.get(nextEntry.workoutTemplateId) : null;
          return (
            <Card style={styles.card}>
              <View style={styles.cardRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={item.name}
                  onPress={() => router.push(`/loop/${item.id}/edit`)}
                  style={({ pressed }) => [styles.cardText, pressed && { opacity: 0.75 }]}
                >
                  <Text style={[styles.cardTitle, { color: theme.text }]} numberOfLines={2}>
                    {item.name}
                  </Text>
                  <Text style={[styles.cardMeta, { color: theme.textSecondary }]}>
                    {labels.training.loopMeta(item.entries.length)} · {statusLabel(item)}
                  </Text>
                  {nextName ? (
                    <Text style={[styles.cardMeta, { color: theme.textSecondary }]}>
                      {labels.training.nextTemplate(nextName)}
                    </Text>
                  ) : null}
                </Pressable>
                {active?.id === item.id ? (
                  <Ionicons name="play-circle" size={22} color={theme.text} />
                ) : null}
                <IconButton
                  icon="ellipsis-horizontal"
                  accessibilityLabel={labels.common.more}
                  onPress={() => setMenu(item)}
                />
              </View>
            </Card>
          );
        }}
      />

      <BottomSheet
        visible={menu !== null}
        onClose={() => setMenu(null)}
        title={labels.training.actionsTitle}
      >
        <ActionSheetContent
          actions={actions}
          onAction={(actionItem) => {
            setMenu(null);
            actionItem.onPress?.();
          }}
        />
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  banner: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  segments: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  searchRow: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  listContent: {
    padding: Spacing.three,
    paddingBottom: Spacing.six,
    gap: Spacing.two,
    flexGrow: 1,
  },
  card: {
    padding: Spacing.three,
  },
  cardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  cardText: {
    flex: 1,
    gap: 2,
  },
  cardTitle: {
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
  cardMeta: {
    fontSize: FontSizes.sm,
  },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
    paddingTop: 2,
  },
  badge: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.three,
    paddingVertical: Spacing.six,
  },
  emptyText: {
    fontSize: FontSizes.md,
    textAlign: "center",
    lineHeight: 22,
  },
  archiveToggle: {
    minHeight: MinTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: Spacing.two,
  },
  archiveLabel: {
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  footer: {
    padding: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
