import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { FontSizes, MinTouchTarget, Radius, Spacing } from "@/constants/theme";
import { parseNumberInput } from "@/domain/format";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

interface NumericStepperProps {
  label: string;
  value: number | null;
  step: number;
  integer?: boolean;
  unit?: string;
  /** Formats the large value; defaults to a plain number. */
  formatValue?: (value: number | null) => string;
  /** Parses direct keyboard input; defaults to a plain number. */
  parseValue?: (text: string) => number | null;
  onChange: (value: number | null) => void;
}

/**
 * Large numeric value with − / + and direct keyboard input. Keeps its own
 * editing text so typing decimals or clock values is never interrupted.
 */
export function NumericStepper({
  label,
  value,
  step,
  integer = false,
  unit = "",
  formatValue,
  parseValue,
  onChange,
}: NumericStepperProps) {
  const theme = useTheme();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");

  const display =
    formatValue?.(value) ??
    (value === null ? "—" : integer ? String(Math.round(value)) : String(value));

  function adjust(direction: 1 | -1) {
    const base = value ?? 0;
    const next = base + direction * step;
    const rounded = integer ? Math.round(next) : Math.round(next * 100) / 100;
    onChange(rounded < 0 ? 0 : rounded);
  }

  function startEditing() {
    setText(value === null ? "" : String(value));
    setEditing(true);
  }

  function commit() {
    const parsed = parseValue ? parseValue(text) : parseNumberInput(text);
    onChange(parsed === null ? null : parsed < 0 ? 0 : parsed);
    setEditing(false);
  }

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${labels.common.decrease} ${label}`}
          onPress={() => adjust(-1)}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: theme.surface },
            pressed && { opacity: 0.6 },
          ]}
        >
          <Text style={[styles.buttonLabel, { color: theme.text }]}>−</Text>
        </Pressable>

        {editing ? (
          <TextInput
            autoFocus
            value={text}
            onChangeText={setText}
            onBlur={commit}
            onSubmitEditing={commit}
            selectTextOnFocus
            keyboardType={integer ? "number-pad" : "decimal-pad"}
            inputMode={integer ? "numeric" : "decimal"}
            accessibilityLabel={label}
            style={[styles.input, { color: theme.text, borderColor: theme.text }]}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${label} : ${display}${unit ? ` ${unit}` : ""}`}
            onPress={startEditing}
            style={styles.valueArea}
          >
            <Text style={[styles.value, { color: theme.text }]} numberOfLines={1}>
              {display}
            </Text>
            {unit ? (
              <Text style={[styles.unit, { color: theme.textSecondary }]}>{unit}</Text>
            ) : null}
          </Pressable>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${labels.common.increase} ${label}`}
          onPress={() => adjust(1)}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: theme.surface },
            pressed && { opacity: 0.6 },
          ]}
        >
          <Text style={[styles.buttonLabel, { color: theme.text }]}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.one,
  },
  label: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  button: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    borderRadius: Radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonLabel: {
    fontSize: FontSizes.lg,
    fontWeight: 700,
    lineHeight: 28,
  },
  valueArea: {
    flex: 1,
    minHeight: MinTouchTarget,
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "center",
    gap: 2,
  },
  value: {
    fontSize: FontSizes.xl,
    fontWeight: 700,
    fontVariant: ["tabular-nums"],
  },
  unit: {
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  input: {
    flex: 1,
    minHeight: MinTouchTarget,
    borderBottomWidth: 2,
    textAlign: "center",
    fontSize: FontSizes.xl,
    fontWeight: 700,
    fontVariant: ["tabular-nums"],
  },
});
