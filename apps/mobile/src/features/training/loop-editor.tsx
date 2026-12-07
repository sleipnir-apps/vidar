import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { TemplatePickerSheet } from "@/components/training/template-picker-sheet";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { LabeledInput } from "@/components/ui/labeled-input";
import { ScreenHeader } from "@/components/ui/screen-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { FontSizes, MinTouchTarget, Radius, Spacing } from "@/constants/theme";
import { newId } from "@/db/rows";
import type { RoutineEntry } from "@template/contracts";
import { resolveCursorAfterEdit } from "@/domain/loop-rules";
import { loopDraftStore, type LoopDraft } from "@/features/training/loop-draft.store";
import {
  useRoutines,
  useRoutine,
  useCreateRoutine,
  useUpdateRoutine,
} from "@/features/training/use-routines";
import { useTemplates } from "@/features/training/use-templates";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import { showAlert } from "@/lib/alert";
import { goBack } from "@/lib/navigation";

interface LoopEditorProps {
  routineId?: string;
}

const EMPTY_DRAFT: LoopDraft = {
  name: "",
  isCyclic: true,
  status: "archived",
  entries: [],
  cursorIndex: 0,
  cycleCount: 0,
};

/** Full-screen loop editor: ordered entries, type, starting point, activation. */
export function LoopEditor({ routineId }: LoopEditorProps) {
  const theme = useTheme();
  const router = useRouter();
  const navigation = useNavigation();
  const { routine, isLoading } = useRoutine(routineId);
  const { routines, active } = useRoutines();
  const { templates } = useTemplates();
  const createRoutine = useCreateRoutine();
  const updateRoutine = useUpdateRoutine();

  const [draft, setDraft] = useState<LoopDraft>(EMPTY_DRAFT);
  const [initialized, setInitialized] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [activate, setActivate] = useState(false);
  const [activateTouched, setActivateTouched] = useState(false);
  const dirtyRef = useRef(false);

  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    if (initialized) return;
    if (routineId) {
      if (!routine) return;
      setDraft({
        name: routine.name,
        isCyclic: routine.isCyclic,
        status: routine.status,
        entries: routine.entries,
        cursorIndex: routine.cursorIndex,
        cycleCount: routine.cycleCount,
      });
      setActivate(routine.status === "active");
      setInitialized(true);
      return;
    }
    const pending = loopDraftStore.read();
    setDraft(pending ?? EMPTY_DRAFT);
    setActivate(pending ? pending.status === "active" : active === null);
    setInitialized(true);
  }, [routineId, routine, active, initialized]);

  // The template editor hands the freshly created workout back here.
  useFocusEffect(
    useCallback(() => {
      const created = loopDraftStore.takeCreatedTemplate();
      if (!created) return;
      setDraft((current) => {
        const entries: RoutineEntry[] = [
          ...current.entries,
          { id: newId(), workoutTemplateId: created.id },
        ];
        const next = {
          ...current,
          entries,
          cursorIndex: current.entries.length === 0 ? 0 : current.cursorIndex,
        };
        loopDraftStore.save(next);
        return next;
      });
      setDirty(true);
    }, [])
  );

  const templateNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const template of templates) map.set(template.id, template.name);
    return map;
  }, [templates]);

  function update(next: LoopDraft) {
    setDraft(next);
    setDirty(true);
    loopDraftStore.save(next);
  }

  function applyEntries(entries: RoutineEntry[]) {
    update({
      ...draft,
      entries,
      cursorIndex: resolveCursorAfterEdit(draft.entries, draft.cursorIndex, entries),
    });
  }

  function moveEntry(entryId: string, direction: -1 | 1) {
    const index = draft.entries.findIndex((entry) => entry.id === entryId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= draft.entries.length) return;
    const entries = [...draft.entries];
    const [moved] = entries.splice(index, 1);
    entries.splice(target, 0, moved);
    applyEntries(entries);
  }

  function removeEntry(entryId: string) {
    applyEntries(draft.entries.filter((entry) => entry.id !== entryId));
  }

  function handleBack(discard = false) {
    const leave = () => {
      loopDraftStore.clear();
      dirtyRef.current = false;
      goBack("/training");
    };
    if (discard || !dirty) {
      leave();
      return;
    }
    showAlert(labels.loopEditor.discardTitle, labels.loopEditor.discardMessage, [
      { text: labels.common.keepEditing, style: "cancel" },
      { text: labels.templateEditor.discardAction, style: "destructive", onPress: leave },
    ]);
  }

  useEffect(() => {
    const unsubscribe = navigation.addListener("beforeRemove", (event) => {
      if (!dirtyRef.current) {
        loopDraftStore.clear();
        return;
      }
      event.preventDefault();
      showAlert(labels.loopEditor.discardTitle, labels.loopEditor.discardMessage, [
        { text: labels.common.keepEditing, style: "cancel" },
        {
          text: labels.templateEditor.discardAction,
          style: "destructive",
          onPress: () => {
            loopDraftStore.clear();
            dirtyRef.current = false;
            navigation.dispatch(event.data.action);
          },
        },
      ]);
    });
    return unsubscribe;
  }, [navigation]);

  const otherActive = routines.find((value) => value.status === "active" && value.id !== routineId);

  const effectiveActivate = activate;

  useEffect(() => {
    if (!initialized || activateTouched || routineId) return;
    setActivate(active === null);
  }, [active, initialized, activateTouched, routineId]);

  const validation = {
    name: draft.name.trim().length === 0,
    entries: draft.entries.length === 0,
  };

  const preview = useMemo(() => {
    if (draft.entries.length === 0) return "";
    const names = draft.entries.map(
      (entry) => templateNames.get(entry.workoutTemplateId) ?? labels.loopEditor.missingTemplate
    );
    const suffix = draft.isCyclic
      ? labels.loopEditor.previewBackToStart
      : labels.loopEditor.previewEnd;
    return `${names.join(" → ")} → ${suffix}`;
  }, [draft.entries, draft.isCyclic, templateNames]);

  function save() {
    setAttempted(true);
    if (validation.name || validation.entries) return;
    const data = {
      name: draft.name.trim(),
      status: effectiveActivate ? ("active" as const) : ("archived" as const),
      isCyclic: draft.isCyclic,
      entries: draft.entries,
      cursorIndex: Math.min(draft.cursorIndex, draft.entries.length - 1),
      cycleCount: draft.cycleCount,
    };

    const onSaved = () => {
      loopDraftStore.clear();
      setDirty(false);
      dirtyRef.current = false;
      goBack("/training");
    };
    const onError = () => showAlert(labels.loopEditor.saveError);

    if (routineId) {
      updateRoutine.mutate(
        { id: routineId, data, activate: effectiveActivate },
        { onSuccess: onSaved, onError }
      );
    } else {
      createRoutine.mutate({ data, activate: effectiveActivate }, { onSuccess: onSaved, onError });
    }
  }

  if (isLoading || (!initialized && !routine && routineId === undefined)) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <ScreenHeader
          title={routineId ? labels.loopEditor.editTitle : labels.loopEditor.newTitle}
          left={
            <IconButton
              icon="chevron-back"
              accessibilityLabel={labels.common.back}
              onPress={() => goBack("/training")}
            />
          }
        />
        <View style={styles.centered}>
          <ActivityIndicator color={theme.text} />
        </View>
      </SafeAreaView>
    );
  }

  if (routineId && !routine) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <ScreenHeader
          title={labels.loopEditor.editTitle}
          left={
            <IconButton
              icon="chevron-back"
              accessibilityLabel={labels.common.back}
              onPress={() => goBack("/training")}
            />
          }
        />
        <View style={styles.centered}>
          <Text style={[styles.empty, { color: theme.textSecondary }]}>
            {labels.training.loopsEmpty}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const isSaving = createRoutine.isPending || updateRoutine.isPending;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title={routineId ? labels.loopEditor.editTitle : labels.loopEditor.newTitle}
        left={
          <IconButton
            icon="chevron-back"
            accessibilityLabel={labels.common.back}
            onPress={() => handleBack()}
          />
        }
        right={
          <Button
            label={labels.common.save}
            variant="text"
            onPress={save}
            loading={isSaving}
            disabled={isSaving}
          />
        }
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <LabeledInput
            label={labels.loopEditor.nameLabel}
            value={draft.name}
            onChangeText={(name) => update({ ...draft, name })}
            placeholder={labels.loopEditor.namePlaceholder}
            error={attempted && validation.name ? labels.loopEditor.validationName : undefined}
          />

          <View style={styles.section}>
            <Text style={[styles.sectionLabel, { color: theme.text }]}>
              {labels.loopEditor.typeLabel}
            </Text>
            <SegmentedControl
              value={draft.isCyclic ? "cyclic" : "finite"}
              onChange={(value) => update({ ...draft, isCyclic: value === "cyclic" })}
              options={[
                { value: "cyclic", label: labels.loopEditor.cyclic },
                { value: "finite", label: labels.loopEditor.finite },
              ]}
            />
            <Text style={[styles.hint, { color: theme.textSecondary }]}>
              {draft.isCyclic ? labels.loopEditor.cyclicHint : labels.loopEditor.finiteHint}
            </Text>
          </View>

          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              {labels.loopEditor.entriesTitle}
            </Text>
            <Text style={[styles.count, { color: theme.textSecondary }]}>
              {draft.entries.length}
            </Text>
          </View>

          {attempted && validation.entries ? (
            <Text style={[styles.error, { color: theme.danger }]}>
              {labels.loopEditor.validationEntries}
            </Text>
          ) : null}

          {draft.entries.length === 0 ? (
            <Text style={[styles.empty, { color: theme.textSecondary }]}>
              {labels.loopEditor.entriesEmpty}
            </Text>
          ) : null}

          {draft.entries.map((entry, index) => {
            const isCursor = index === draft.cursorIndex;
            return (
              <View
                key={entry.id}
                style={[
                  styles.entryCard,
                  {
                    backgroundColor: theme.surface,
                    borderColor: isCursor ? theme.text : theme.border,
                  },
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={labels.loopEditor.startAt}
                  accessibilityState={{ selected: isCursor }}
                  onPress={() => update({ ...draft, cursorIndex: index })}
                  style={styles.entryMain}
                >
                  <View
                    style={[
                      styles.cursorDot,
                      {
                        borderColor: theme.text,
                        backgroundColor: isCursor ? theme.text : "transparent",
                      },
                    ]}
                  />
                  <View style={styles.entryText}>
                    <Text style={[styles.entryIndex, { color: theme.textSecondary }]}>
                      {index + 1}
                    </Text>
                    <Text style={[styles.entryName, { color: theme.text }]} numberOfLines={2}>
                      {templateNames.get(entry.workoutTemplateId) ??
                        labels.loopEditor.missingTemplate}
                    </Text>
                  </View>
                </Pressable>
                <View style={styles.entryActions}>
                  <IconButton
                    icon="chevron-up"
                    size={18}
                    accessibilityLabel={labels.loopEditor.moveUp}
                    disabled={index === 0}
                    onPress={() => moveEntry(entry.id, -1)}
                  />
                  <IconButton
                    icon="chevron-down"
                    size={18}
                    accessibilityLabel={labels.loopEditor.moveDown}
                    disabled={index === draft.entries.length - 1}
                    onPress={() => moveEntry(entry.id, 1)}
                  />
                  <IconButton
                    icon="close"
                    size={18}
                    accessibilityLabel={labels.loopEditor.removeEntry}
                    onPress={() => removeEntry(entry.id)}
                  />
                </View>
              </View>
            );
          })}

          <Button
            label={labels.loopEditor.addEntry}
            variant="secondary"
            onPress={() => setPickerOpen(true)}
          />
          <Button
            label={labels.loopEditor.createTemplate}
            variant="secondary"
            onPress={() => {
              loopDraftStore.save(draft);
              router.push("/template/new?fromLoop=1");
            }}
          />

          {draft.entries.length > 0 ? (
            <View style={styles.preview}>
              <Text style={[styles.sectionLabel, { color: theme.text }]}>
                {labels.loopEditor.preview}
              </Text>
              <Text style={[styles.previewText, { color: theme.textSecondary }]}>{preview}</Text>
              <Text style={[styles.previewText, { color: theme.textSecondary }]}>
                {labels.loopEditor.startAt} :{" "}
                {templateNames.get(draft.entries[draft.cursorIndex]?.workoutTemplateId ?? "") ??
                  labels.loopEditor.missingTemplate}
              </Text>
            </View>
          ) : null}

          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={labels.loopEditor.activate}
            accessibilityState={{ checked: effectiveActivate }}
            onPress={() => {
              setActivateTouched(true);
              setActivate((value) => !value);
            }}
            style={[
              styles.activateRow,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Ionicons
              name={effectiveActivate ? "checkbox" : "square-outline"}
              size={24}
              color={theme.text}
            />
            <View style={styles.activateText}>
              <Text style={[styles.activateLabel, { color: theme.text }]}>
                {labels.loopEditor.activate}
              </Text>
              {effectiveActivate && otherActive ? (
                <Text style={[styles.hint, { color: theme.textSecondary }]}>
                  {labels.loopEditor.activateWarning}
                </Text>
              ) : null}
            </View>
          </Pressable>
        </ScrollView>

        <View style={[styles.footer, { borderTopColor: theme.border }]}>
          <Button
            label={labels.loopEditor.save}
            onPress={save}
            loading={isSaving}
            disabled={isSaving}
          />
        </View>
      </KeyboardAvoidingView>

      <TemplatePickerSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        templates={templates}
        onConfirm={(templateIds) => {
          const entries = [
            ...draft.entries,
            ...templateIds.map((workoutTemplateId) => ({
              id: newId(),
              workoutTemplateId,
            })),
          ];
          applyEntries(entries);
          setPickerOpen(false);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  flex: { flex: 1 },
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
  section: {
    gap: Spacing.two,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sectionTitle: {
    fontSize: FontSizes.lg,
    fontWeight: 700,
  },
  sectionLabel: {
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
  count: {
    fontSize: FontSizes.md,
    fontVariant: ["tabular-nums"],
  },
  hint: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
  },
  error: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
  },
  empty: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
  },
  entryCard: {
    minHeight: 64,
    borderRadius: Radius.md,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: Spacing.two,
  },
  entryMain: {
    flex: 1,
    minHeight: MinTouchTarget + 16,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  cursorDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
  },
  entryText: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  entryIndex: {
    width: 20,
    fontSize: FontSizes.sm,
    fontWeight: 700,
    fontVariant: ["tabular-nums"],
  },
  entryName: {
    flex: 1,
    fontSize: FontSizes.md,
    fontWeight: 600,
  },
  entryActions: {
    flexDirection: "row",
  },
  preview: {
    gap: Spacing.one,
    paddingVertical: Spacing.two,
  },
  previewText: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
  },
  activateRow: {
    minHeight: MinTouchTarget + 8,
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.two,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  activateText: {
    flex: 1,
    gap: 2,
  },
  activateLabel: {
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
  footer: {
    padding: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
