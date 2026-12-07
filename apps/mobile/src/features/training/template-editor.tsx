import { useNavigation } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BlockEditorCard } from "@/components/training/block-editor-card";
import { ExercisePickerSheet } from "@/components/training/exercise-picker-sheet";
import { ActionSheetContent, type ActionSheetItem } from "@/components/ui/action-sheet-content";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { LabeledInput } from "@/components/ui/labeled-input";
import { ScreenHeader } from "@/components/ui/screen-header";
import { FontSizes, Spacing } from "@/constants/theme";
import type { LocalExercise } from "@/db/rows";
import type { WorkoutTemplateData } from "@template/contracts";
import { createSingleBlock, createTemplateItem, validateTemplateDraft } from "@/domain/template";
import { useExerciseMap } from "@/features/training/use-exercise-map";
import { loopDraftStore } from "@/features/training/loop-draft.store";
import {
  useCreateTemplate,
  useTemplate,
  useUpdateTemplate,
} from "@/features/training/use-templates";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import { showAlert } from "@/lib/alert";
import { goBack } from "@/lib/navigation";

interface TemplateEditorProps {
  templateId?: string;
  /** Opened from the loop editor: the created template is handed back. */
  fromLoop?: boolean;
}

const EMPTY_DRAFT: WorkoutTemplateData = { name: "", note: null, blocks: [] };

/** Full-screen workout template editor with explicit save. */
export function TemplateEditor({ templateId, fromLoop = false }: TemplateEditorProps) {
  const theme = useTheme();
  const navigation = useNavigation();
  const { template, isLoading } = useTemplate(templateId);
  const createTemplate = useCreateTemplate();
  const updateTemplate = useUpdateTemplate();

  const [draft, setDraft] = useState<WorkoutTemplateData>(EMPTY_DRAFT);
  const [initialized, setInitialized] = useState(templateId === undefined);
  const [dirty, setDirty] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<string | null>(null);
  const [menuBlockId, setMenuBlockId] = useState<string | null>(null);
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (template && !initialized) {
      setDraft({ name: template.name, note: template.note, blocks: template.blocks });
      setInitialized(true);
    }
  }, [template, initialized]);

  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    const unsubscribe = navigation.addListener("beforeRemove", (event) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      showAlert(labels.templateEditor.discardTitle, labels.templateEditor.discardMessage, [
        { text: labels.common.keepEditing, style: "cancel" },
        {
          text: labels.templateEditor.discardAction,
          style: "destructive",
          onPress: () => navigation.dispatch(event.data.action),
        },
      ]);
    });
    return unsubscribe;
  }, [navigation]);

  const exerciseIds = useMemo(
    () => draft.blocks.flatMap((block) => block.items.map((item) => item.exerciseId)),
    [draft.blocks]
  );
  const { exercises } = useExerciseMap(exerciseIds);
  const validation = useMemo(() => validateTemplateDraft(draft), [draft]);
  const isSaving = createTemplate.isPending || updateTemplate.isPending;

  function update(next: WorkoutTemplateData) {
    setDraft(next);
    setDirty(true);
  }

  function updateBlock(blockId: string, block: WorkoutTemplateData["blocks"][number]) {
    update({
      ...draft,
      blocks: draft.blocks.map((value) => (value.id === blockId ? block : value)),
    });
  }

  function moveBlock(blockId: string, direction: -1 | 1) {
    const index = draft.blocks.findIndex((block) => block.id === blockId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= draft.blocks.length) return;
    const blocks = [...draft.blocks];
    const [moved] = blocks.splice(index, 1);
    blocks.splice(target, 0, moved);
    update({ ...draft, blocks });
  }

  function addExercises(selected: LocalExercise[]) {
    if (selected.length === 0) return;
    const blocks = [...draft.blocks];
    for (const exercise of selected) {
      if (pickerTarget) break;
      blocks.push(createSingleBlock(createTemplateItem(exercise)));
    }
    update({ ...draft, blocks });
    setPickerTarget(null);
  }

  function replaceExercise(selected: LocalExercise[]) {
    const exercise = selected[0];
    if (!exercise || !pickerTarget) return;
    update({
      ...draft,
      blocks: draft.blocks.map((block) =>
        block.id === pickerTarget ? { ...block, items: [createTemplateItem(exercise)] } : block
      ),
    });
    setPickerTarget(null);
  }

  function handlePickerConfirm(selected: LocalExercise[]) {
    if (pickerTarget) replaceExercise(selected);
    else addExercises(selected);
    setPickerOpen(false);
  }

  function openPicker(target: string | null = null) {
    setPickerTarget(target);
    setPickerOpen(true);
  }

  function blockError(blockId: string): string | null {
    const code = validation.blockErrors[blockId];
    if (!code) return null;
    if (code === "singleShape") return labels.templateEditor.invalidSingleShape;
    if (code === "supersetShape") return labels.templateEditor.invalidSupersetShape;
    return labels.templateEditor.invalidCircuitShape;
  }

  function save() {
    setAttempted(true);
    if (!validation.valid) return;

    const payload: WorkoutTemplateData = {
      name: draft.name.trim(),
      note: draft.note && draft.note.trim().length > 0 ? draft.note : null,
      blocks: draft.blocks,
    };

    const onSaved = (created: { id: string; name: string }) => {
      setDirty(false);
      dirtyRef.current = false;
      if (fromLoop) {
        loopDraftStore.setCreatedTemplate({ id: created.id, name: created.name });
      }
      goBack(fromLoop ? "/loop/new" : "/training");
    };

    if (templateId) {
      updateTemplate.mutate(
        { id: templateId, data: payload },
        {
          onSuccess: onSaved,
          onError: () => showAlert(labels.templateEditor.saveError),
        }
      );
    } else {
      createTemplate.mutate(payload, {
        onSuccess: onSaved,
        onError: () => showAlert(labels.templateEditor.saveError),
      });
    }
  }

  function handleBack() {
    if (!dirty) {
      goBack(fromLoop ? "/loop/new" : "/training");
      return;
    }
    showAlert(labels.templateEditor.discardTitle, labels.templateEditor.discardMessage, [
      { text: labels.common.keepEditing, style: "cancel" },
      {
        text: labels.templateEditor.discardAction,
        style: "destructive",
        onPress: () => {
          dirtyRef.current = false;
          goBack(fromLoop ? "/loop/new" : "/training");
        },
      },
    ]);
  }

  if (isLoading || !initialized) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <ScreenHeader
          title={templateId ? labels.templateEditor.editTitle : labels.templateEditor.newTitle}
          left={
            <IconButton
              icon="chevron-back"
              accessibilityLabel={labels.common.back}
              onPress={() => goBack(fromLoop ? "/loop/new" : "/training")}
            />
          }
        />
        <View style={styles.centered}>
          <ActivityIndicator color={theme.text} />
        </View>
      </SafeAreaView>
    );
  }

  const menuBlock = draft.blocks.find((block) => block.id === menuBlockId) ?? null;
  const menuActions: ActionSheetItem[] = [
    {
      label: labels.templateEditor.convertToSuperset,
      icon: "layers-outline",
      soon: true,
    },
    {
      label: labels.templateEditor.convertToCircuit,
      icon: "repeat-outline",
      soon: true,
    },
    {
      label: labels.templateEditor.dissociate,
      icon: "unlink-outline",
      soon: true,
    },
    {
      label: labels.templateEditor.changeExercise,
      icon: "swap-horizontal-outline",
      onPress: () => {
        if (menuBlock) openPicker(menuBlock.id);
      },
    },
    {
      label: labels.templateEditor.removeExercise,
      icon: "trash-outline",
      destructive: true,
      onPress: () => {
        if (menuBlock) {
          update({
            ...draft,
            blocks: draft.blocks.filter((block) => block.id !== menuBlock.id),
          });
        }
      },
    },
  ];

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title={templateId ? labels.templateEditor.editTitle : labels.templateEditor.newTitle}
        left={
          <IconButton
            icon="chevron-back"
            accessibilityLabel={labels.common.back}
            onPress={handleBack}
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
            label={labels.templateEditor.nameLabel}
            value={draft.name}
            onChangeText={(name) => update({ ...draft, name })}
            placeholder={labels.templateEditor.namePlaceholder}
            error={
              attempted && validation.nameError ? labels.templateEditor.invalidName : undefined
            }
          />
          <LabeledInput
            label={labels.templateEditor.noteLabel}
            value={draft.note ?? ""}
            onChangeText={(note) => update({ ...draft, note: note.length > 0 ? note : null })}
            placeholder={labels.templateEditor.notePlaceholder}
            multiline
            style={styles.noteInput}
          />

          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              {labels.templateEditor.blocksTitle}
            </Text>
            <Text style={[styles.sectionCount, { color: theme.textSecondary }]}>
              {draft.blocks.length}
            </Text>
          </View>

          {attempted && validation.general.includes("blocksRequired") ? (
            <Text style={[styles.error, { color: theme.danger }]}>
              {labels.templateEditor.invalidBlocks}
            </Text>
          ) : null}

          {draft.blocks.length === 0 ? (
            <Text style={[styles.empty, { color: theme.textSecondary }]}>
              {labels.templateEditor.blocksEmpty}
            </Text>
          ) : null}

          {draft.blocks.map((block, index) => {
            const item = block.items[0];
            return (
              <BlockEditorCard
                key={block.id}
                block={block}
                index={index}
                exercise={item ? (exercises.get(item.exerciseId) ?? null) : null}
                error={attempted ? blockError(block.id) : null}
                setErrors={
                  attempted
                    ? Object.fromEntries(
                        Object.entries(validation.setErrors).map(([id, code]) => [id, code])
                      )
                    : {}
                }
                onItemError={
                  attempted && item && validation.itemErrors[item.id]
                    ? labels.templateEditor.invalidSets
                    : null
                }
                canMoveUp={index > 0}
                canMoveDown={index < draft.blocks.length - 1}
                onChange={(next) => updateBlock(block.id, next)}
                onRemove={() =>
                  update({
                    ...draft,
                    blocks: draft.blocks.filter((value) => value.id !== block.id),
                  })
                }
                onMoveUp={() => moveBlock(block.id, -1)}
                onMoveDown={() => moveBlock(block.id, 1)}
                onOpenMenu={() => setMenuBlockId(block.id)}
                onChangeExercise={() => openPicker(block.id)}
              />
            );
          })}

          <Button
            label={labels.templateEditor.addExercise}
            variant="secondary"
            onPress={() => openPicker(null)}
          />
        </ScrollView>

        <View style={[styles.footer, { borderTopColor: theme.border }]}>
          <Button
            label={labels.templateEditor.save}
            onPress={save}
            loading={isSaving}
            disabled={isSaving}
          />
        </View>
      </KeyboardAvoidingView>

      <ExercisePickerSheet
        visible={pickerOpen}
        onClose={() => {
          setPickerOpen(false);
          setPickerTarget(null);
        }}
        onConfirm={handlePickerConfirm}
        existingIds={exerciseIds}
        title={
          pickerTarget ? labels.templateEditor.changeExercise : labels.templateEditor.pickerTitle
        }
      />

      <BottomSheet
        visible={menuBlockId !== null}
        onClose={() => setMenuBlockId(null)}
        title={labels.training.actionsTitle}
      >
        <ActionSheetContent
          actions={menuActions}
          onAction={(action) => {
            setMenuBlockId(null);
            action.onPress?.();
          }}
        />
      </BottomSheet>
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
  },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    paddingBottom: Spacing.six,
  },
  noteInput: {
    minHeight: 88,
    textAlignVertical: "top",
    paddingTop: Spacing.two,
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
  sectionCount: {
    fontSize: FontSizes.md,
    fontVariant: ["tabular-nums"],
  },
  empty: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
  },
  error: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
  },
  footer: {
    padding: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
