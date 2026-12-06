import { Pressable, StyleSheet, Text, View } from "react-native";

import { FontSizes, Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

interface PillProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  onRemove?: () => void;
  accessibilityLabel?: string;
}

/** Filter/segment chip. The visual height is 36 dp but the touch target is 52. */
export function Pill({
  label,
  selected = false,
  onPress,
  onRemove,
  accessibilityLabel,
}: PillProps) {
  const theme = useTheme();
  const background = selected ? theme.inverted : theme.surface;
  const color = selected ? theme.onInverted : theme.text;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected }}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor: background, borderColor: selected ? background : theme.border },
        pressed && { opacity: 0.7 },
      ]}
    >
      <Text style={[styles.label, { color }]}>{label}</Text>
      {onRemove ? (
        <View style={styles.removeHit}>
          <Text style={[styles.remove, { color }]}>×</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    height: 36,
    borderRadius: Radius.xl,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
  },
  label: {
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  removeHit: {
    paddingLeft: Spacing.one,
  },
  remove: {
    fontSize: FontSizes.md,
    fontWeight: 700,
    lineHeight: 18,
  },
});
