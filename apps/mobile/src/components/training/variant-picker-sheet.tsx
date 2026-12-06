import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { LabeledInput } from "@/components/ui/labeled-input";
import { Pill } from "@/components/ui/pill";
import { FontSizes, Spacing } from "@/constants/theme";
import type { LocalExercise } from "@/db/rows";
import {
  useCreateVariant,
  useVariantSuggestions,
  useVariants,
} from "@/features/exercises/use-exercise-mutations";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

interface VariantPickerSheetProps {
  visible: boolean;
  onClose: () => void;
  exercise: LocalExercise | null;
  value: string | null;
  onSelect: (variantId: string | null) => void;
}

/** Chooses a fallback variant, or creates one on the fly. */
export function VariantPickerSheet({
  visible,
  onClose,
  exercise,
  value,
  onSelect,
}: VariantPickerSheetProps) {
  const theme = useTheme();
  const { variants } = useVariants(exercise?.id);
  const suggestions = useVariantSuggestions(exercise);
  const createVariant = useCreateVariant(exercise?.id ?? "");
  const [label, setLabel] = useState("");
  const [linkedExerciseId, setLinkedExerciseId] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setLabel("");
      setLinkedExerciseId(null);
    }
  }, [visible]);

  function choose(variantId: string | null) {
    onSelect(variantId);
    onClose();
  }

  function create() {
    const trimmed = label.trim();
    if (!trimmed || !exercise) return;
    createVariant.mutate(
      { label: trimmed, linkedExerciseId },
      { onSuccess: (variant) => choose(variant.id) }
    );
  }

  return (
    <BottomSheet visible={visible} onClose={onClose} title={labels.templateEditor.fallbackVariant}>
      <Pill
        label={labels.templateEditor.noFallbackVariant}
        selected={value === null}
        onPress={() => choose(null)}
      />
      <View style={styles.pills}>
        {variants.map((variant) => (
          <Pill
            key={variant.id}
            label={variant.label}
            selected={value === variant.id}
            onPress={() => choose(variant.id)}
          />
        ))}
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          {labels.templateEditor.createVariant}
        </Text>
        <LabeledInput
          label={labels.templateEditor.variantLabel}
          value={label}
          onChangeText={(next) => {
            setLabel(next);
            setLinkedExerciseId(null);
          }}
          placeholder={labels.exercises.detail.variantPlaceholder}
        />
        {suggestions.length > 0 ? (
          <View style={styles.pills}>
            {suggestions.slice(0, 8).map((suggestion) => (
              <Pill
                key={suggestion.id}
                label={suggestion.label}
                selected={linkedExerciseId === suggestion.id}
                onPress={() => {
                  setLabel(suggestion.label);
                  setLinkedExerciseId(linkedExerciseId === suggestion.id ? null : suggestion.id);
                }}
              />
            ))}
          </View>
        ) : null}
        <Button
          label={labels.common.add}
          variant="secondary"
          disabled={label.trim().length === 0 || !exercise}
          loading={createVariant.isPending}
          onPress={create}
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  pills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  section: {
    gap: Spacing.two,
    paddingTop: Spacing.two,
  },
  sectionTitle: {
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
});
