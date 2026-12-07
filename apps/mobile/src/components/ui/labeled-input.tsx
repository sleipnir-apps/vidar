import { StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";

import { FontSizes, MinTouchTarget, Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

interface LabeledInputProps extends TextInputProps {
  label: string;
  error?: string;
  optional?: string;
}

/** Labelled text field, with a reserved line for validation errors. */
export function LabeledInput({ label, error, optional, style, ...props }: LabeledInputProps) {
  const theme = useTheme();
  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: theme.text }]}>
        {label}
        {optional ? <Text style={{ color: theme.textSecondary }}> · {optional}</Text> : null}
      </Text>
      <TextInput
        {...props}
        accessibilityLabel={label}
        placeholderTextColor={theme.textSecondary}
        style={[
          styles.input,
          { color: theme.text, borderColor: error ? theme.danger : theme.border },
          style,
        ]}
      />
      {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.one,
  },
  label: {
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  input: {
    minHeight: MinTouchTarget,
    borderWidth: 1,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.three,
    fontSize: FontSizes.md,
  },
  error: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
  },
});
