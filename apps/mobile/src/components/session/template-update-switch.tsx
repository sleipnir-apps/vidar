import { StyleSheet, Switch, Text, View } from "react-native";

import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

interface TemplateUpdateSwitchProps {
  templateExists: boolean;
  value: boolean;
  explanation: string;
  onValueChange: (value: boolean) => void;
}

/**
 * Single wording for every edit that can also update the source template.
 * Off by default: the session snapshot is always updated, the template only
 * when the user explicitly asks for it.
 */
export function TemplateUpdateSwitch({
  templateExists,
  value,
  explanation,
  onValueChange,
}: TemplateUpdateSwitchProps) {
  const theme = useTheme();

  if (!templateExists) {
    return (
      <Text style={[styles.missing, { color: theme.textSecondary }]}>
        {labels.session.templateMissing}
      </Text>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.switchRow}>
        <Text style={[styles.switchLabel, { color: theme.text }]}>
          {labels.session.templateUpdate}
        </Text>
        <Switch
          accessibilityLabel={labels.session.templateUpdate}
          value={value}
          onValueChange={onValueChange}
        />
      </View>
      <Text style={[styles.explanation, { color: theme.textSecondary }]}>{explanation}</Text>
      <Text style={[styles.explanation, { color: theme.textSecondary }]}>
        {labels.session.templateUpdateScope}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.one,
  },
  switchRow: {
    minHeight: MinTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  switchLabel: {
    flex: 1,
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  explanation: {
    fontSize: FontSizes.xs,
    lineHeight: 18,
  },
  missing: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
  },
});
