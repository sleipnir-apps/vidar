import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { FontSizes, MinTouchTarget, Radius, Spacing } from "@/constants/theme";
import { parseNumberInput } from "@/domain/format";
import { useTheme } from "@/hooks/use-theme";

interface NumericFieldProps {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
  placeholder?: string;
  hint?: string;
  error?: string;
  /** Display a mm:ss value, stored as seconds. */
  duration?: boolean;
  accessibilityLabel?: string;
}

function toText(value: number | null, duration: boolean): string {
  if (value === null) return "";
  if (duration) {
    const minutes = Math.floor(value / 60);
    const seconds = value % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return String(value);
}

function fromText(text: string, duration: boolean): number | null {
  if (duration) {
    if (text.includes(":")) {
      const [minutes, seconds] = text.split(":");
      const parsedMinutes = parseNumberInput(minutes);
      const parsedSeconds = parseNumberInput(seconds);
      if (parsedMinutes === null && parsedSeconds === null) return null;
      return Math.max(0, Math.round((parsedMinutes ?? 0) * 60 + (parsedSeconds ?? 0)));
    }
    const seconds = parseNumberInput(text);
    return seconds === null ? null : Math.max(0, Math.round(seconds));
  }
  return parseNumberInput(text);
}

/**
 * Numeric input that keeps the user's raw text while focused, so decimal
 * separators and trailing characters are never eaten mid-typing.
 */
export function NumericField({
  label,
  value,
  onChange,
  placeholder,
  hint,
  error,
  duration = false,
  accessibilityLabel,
}: NumericFieldProps) {
  const theme = useTheme();
  const [text, setText] = useState(() => toText(value, duration));
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(toText(value, duration));
  }, [value, duration]);

  return (
    <View style={styles.container}>
      <Text style={[styles.label, { color: error ? theme.text : theme.textSecondary }]}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={accessibilityLabel ?? label}
        value={text}
        onChangeText={(next) => {
          setText(next);
          onChange(fromText(next, duration));
        }}
        onFocus={() => {
          focused.current = true;
        }}
        onBlur={() => {
          focused.current = false;
          setText(toText(value, duration));
        }}
        placeholder={placeholder}
        placeholderTextColor={theme.textSecondary}
        keyboardType={duration ? "numbers-and-punctuation" : "decimal-pad"}
        inputMode={duration ? "numeric" : "decimal"}
        selectTextOnFocus
        style={[
          styles.input,
          { color: theme.text, borderColor: error ? theme.text : theme.border },
        ]}
      />
      {error ? (
        <Text style={[styles.helper, { color: theme.text }]}>{error}</Text>
      ) : hint ? (
        <Text style={[styles.helper, { color: theme.textSecondary }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    gap: 2,
    minWidth: 72,
  },
  label: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
  },
  input: {
    minHeight: MinTouchTarget,
    borderWidth: 1,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.two,
    fontSize: FontSizes.md,
    fontVariant: ["tabular-nums"],
  },
  helper: {
    fontSize: FontSizes.xs,
  },
});
