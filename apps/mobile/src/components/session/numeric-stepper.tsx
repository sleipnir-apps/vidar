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
  /** Allows signed values, e.g. assisted bodyweight or negative assistance. */
  allowNegative?: boolean;
  /** Formats the large value; defaults to a plain number. */
  formatValue?: (value: number | null) => string;
  /** Parses direct keyboard input; defaults to a plain number. */
  parseValue?: (text: string) => number | null;
  onChange: (value: number | null) => void;
}

/**
 * Large numeric value with − / + and direct keyboard input. The value area is
 * given an explicit flex basis so Yoga on Android cannot collapse it to zero;
 * keyboard edits stay local until commit so decimals and clock values are
 * never interrupted.
 */
export function NumericStepper({
  label,
  value,
  step,
  integer = false,
  allowNegative = false,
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

  function clamp(next: number): number {
    return allowNegative ? next : Math.max(0, next);
  }

  function adjust(direction: 1 | -1) {
    const base = value ?? 0;
    const next = base + direction * step;
    const rounded = integer ? Math.round(next) : Math.round(next * 100) / 100;
    onChange(clamp(rounded));
  }

  function startEditing() {
    setText(value === null ? "" : String(value));
    setEditing(true);
  }

  function commit() {
    const parsed = parseValue ? parseValue(text) : parseNumberInput(text);
    onChange(parsed === null ? null : clamp(parsed));
    setEditing(false);
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
        style={[styles.label, { color: theme.textSecondary }]}
      >
        {label}
      </Text>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${labels.common.decrease} ${label}`}
          onPress={() => adjust(-1)}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: theme.background },
            pressed && { opacity: 0.55 },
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
            style={[styles.input, { color: theme.text }]}
          />
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${label} : ${display}`}
            onPress={startEditing}
            style={styles.valueArea}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.55}
              style={[styles.value, { color: theme.text }]}
            >
              {display}
            </Text>
          </Pressable>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${labels.common.increase} ${label}`}
          onPress={() => adjust(1)}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: theme.background },
            pressed && { opacity: 0.55 },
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
    flex: 1,
    minWidth: 0,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.one,
    gap: 2,
  },
  label: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
    textAlign: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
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
    includeFontPadding: false,
  },
  valueArea: {
    flex: 1,
    minWidth: 0,
    minHeight: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  value: {
    fontSize: FontSizes.display,
    lineHeight: 46,
    fontWeight: 700,
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
    textAlign: "center",
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: MinTouchTarget,
    padding: 0,
    textAlign: "center",
    textAlignVertical: "center",
    fontSize: FontSizes.display,
    lineHeight: 46,
    fontWeight: 700,
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
  },
});
