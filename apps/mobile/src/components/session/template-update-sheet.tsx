import { StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { FontSizes, Spacing } from "@/constants/theme";
import type { TemplateExerciseDiff } from "@/domain/template-diff";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

interface TemplateUpdateSheetProps {
  visible: boolean;
  templateName: string;
  diff: TemplateExerciseDiff;
  names: Map<string, string>;
  saving: boolean;
  onConfirm: () => void;
  onSkip: () => void;
}

/**
 * Asked once at the end of a session, only when the exercise list or order
 * differs from the template. Weights and targets are never compared.
 */
export function TemplateUpdateSheet({
  visible,
  templateName,
  diff,
  names,
  saving,
  onConfirm,
  onSkip,
}: TemplateUpdateSheetProps) {
  const theme = useTheme();
  const nameOf = (id: string) => names.get(id) ?? labels.session.unavailableExercise;

  return (
    <BottomSheet
      visible={visible}
      onClose={onSkip}
      title={labels.session.templateUpdatePromptTitle}
    >
      <Text style={[styles.message, { color: theme.textSecondary }]}>
        {labels.session.templateUpdatePromptMessage(templateName)}
      </Text>

      <View style={styles.changes}>
        {diff.added.map((id) => (
          <Text key={`added-${id}`} style={[styles.change, { color: theme.text }]}>
            {labels.session.templateUpdateAdded(nameOf(id))}
          </Text>
        ))}
        {diff.removed.map((id) => (
          <Text key={`removed-${id}`} style={[styles.change, { color: theme.text }]}>
            {labels.session.templateUpdateRemoved(nameOf(id))}
          </Text>
        ))}
        {diff.reordered ? (
          <Text style={[styles.change, { color: theme.text }]}>
            {labels.session.templateUpdateReordered}
          </Text>
        ) : null}
      </View>

      <Text style={[styles.note, { color: theme.textSecondary }]}>
        {labels.session.templateUpdateIgnoreWeights}
      </Text>

      <Button label={labels.session.templateUpdateConfirm} loading={saving} onPress={onConfirm} />
      <Button label={labels.session.templateUpdateSkip} variant="secondary" onPress={onSkip} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  message: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
  },
  changes: {
    gap: Spacing.one,
  },
  change: {
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  note: {
    fontSize: FontSizes.xs,
  },
});
