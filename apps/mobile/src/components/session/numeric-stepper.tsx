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

/** Large values shrink a notch so "100" and "10,25" always fit in full. */
function valueFontSize(display: string): number {
  if (display.length <= 3) return FontSizes.display;
  if (display.length === 4) return 34;
  if (display.length === 5) return 28;
  return FontSizes.lg;
}

/**
 * Large numeric value with − / + and direct keyboard input. Buttons sit on
 * their own row so the value gets the card's full width (Android used to
 * truncate it to "1…" when everything shared one line). Keyboard edits stay
 * local until commit so decimals and clock values are never interrupted.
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
  const fontSize = valueFontSize(display);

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
          style={[
            styles.input,
            { color: theme.text, fontSize, lineHeight: Math.round(fontSize * 1.15) },
          ]}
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
            minimumFontScale={0.7}
            style={[
              styles.value,
              { color: theme.text, fontSize, lineHeight: Math.round(fontSize * 1.15) },
            ]}
          >
            {display}
          </Text>
        </Pressable>
      )}

      <View style={styles.stepperRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${labels.common.decrease} ${label}`}
          hitSlop={4}
          onPress={() => adjust(-1)}
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: theme.background },
            pressed && { opacity: 0.55 },
          ]}
        >
          <Text style={[styles.buttonLabel, { color: theme.text }]}>−</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${labels.common.increase} ${label}`}
          hitSlop={4}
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
    paddingHorizontal: Spacing.two,
    gap: 2,
  },
  label: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
    textAlign: "center",
  },
  valueArea: {
    minHeight: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  value: {
    fontWeight: 700,
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
    textAlign: "center",
  },
  input: {
    minHeight: MinTouchTarget,
    padding: 0,
    textAlign: "center",
    textAlignVertical: "center",
    fontWeight: 700,
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
  },
  stepperRow: {
    flexDirection: "row",
    gap: Spacing.one,
  },
  button: {
    flex: 1,
    height: 40,
    borderRadius: Radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonLabel: {
    fontSize: FontSizes.md,
    fontWeight: 700,
    lineHeight: 22,
    includeFontPadding: false,
  },
});
