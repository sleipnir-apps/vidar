import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/ui/search-field";
import { FontSizes, Spacing } from "@/constants/theme";
import type { WorkoutTemplateDto } from "@template/contracts";
import { countTemplateExercises, estimateTemplateDurationSec } from "@/domain/template";
import { formatDuration } from "@/domain/format";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

interface TemplatePickerSheetProps {
  visible: boolean;
  onClose: () => void;
  templates: WorkoutTemplateDto[];
  onConfirm: (templateIds: string[]) => void;
}

/** Multi-select list of existing workouts, used by the loop editor. */
export function TemplatePickerSheet({
  visible,
  onClose,
  templates,
  onConfirm,
}: TemplatePickerSheetProps) {
  const theme = useTheme();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const debounced = useDebouncedValue(search, 150);
  const filtered = debounced
    ? templates.filter((template) => template.name.toLowerCase().includes(debounced.toLowerCase()))
    : templates;

  function toggle(id: string) {
    setSelected((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id]
    );
  }

  function close() {
    setSelected([]);
    setSearch("");
    onClose();
  }

  return (
    <BottomSheet visible={visible} onClose={close} title={labels.loopEditor.pickerTitle}>
      <SearchField value={search} onChangeText={setSearch} placeholder={labels.common.search} />
      {filtered.length === 0 ? (
        <Text style={[styles.muted, { color: theme.textSecondary }]}>
          {labels.training.sessionsEmpty}
        </Text>
      ) : (
        filtered.map((template) => {
          const isSelected = selected.includes(template.id);
          return (
            <Pressable
              key={template.id}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              onPress={() => toggle(template.id)}
              style={({ pressed }) => [
                styles.row,
                { borderColor: theme.border },
                pressed && { opacity: 0.6 },
              ]}
            >
              <View style={styles.rowText}>
                <Text style={[styles.rowName, { color: theme.text }]} numberOfLines={2}>
                  {template.name}
                </Text>
                <Text style={[styles.rowMeta, { color: theme.textSecondary }]}>
                  {labels.training.sessionMeta(
                    countTemplateExercises(template.blocks),
                    formatDuration(estimateTemplateDurationSec(template.blocks))
                  )}
                </Text>
              </View>
              <Ionicons
                name={isSelected ? "checkbox" : "square-outline"}
                size={24}
                color={isSelected ? theme.text : theme.textSecondary}
              />
            </Pressable>
          );
        })
      )}
      <Button
        label={`${labels.common.add} · ${selected.length}`}
        disabled={selected.length === 0}
        onPress={() => {
          onConfirm(selected);
          setSelected([]);
        }}
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
    minHeight: 64,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowName: {
    fontSize: FontSizes.md,
    fontWeight: 600,
  },
  rowMeta: {
    fontSize: FontSizes.xs,
  },
  muted: {
    fontSize: FontSizes.sm,
    textAlign: "center",
    paddingVertical: Spacing.three,
  },
});
