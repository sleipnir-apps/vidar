import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

export interface ActionSheetItem {
  label: string;
  icon?: ComponentProps<typeof Ionicons>["name"];
  destructive?: boolean;
  disabled?: boolean;
  /** Renders a small "Bientôt" badge instead of hiding the action. */
  soon?: boolean;
  onPress?: () => void;
}

interface ActionSheetContentProps {
  actions: ActionSheetItem[];
  onAction: (action: ActionSheetItem) => void;
}

/** Rows used inside a BottomSheet as an action menu. */
export function ActionSheetContent({ actions, onAction }: ActionSheetContentProps) {
  const theme = useTheme();

  return (
    <View style={styles.container}>
      {actions.map((action) => (
        <Pressable
          key={action.label}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          accessibilityState={{ disabled: action.disabled || action.soon }}
          disabled={action.disabled || action.soon}
          onPress={() => onAction(action)}
          style={({ pressed }) => [
            styles.row,
            { borderColor: theme.border },
            pressed && { opacity: 0.6 },
          ]}
        >
          {action.icon ? <Ionicons name={action.icon} size={20} color={theme.text} /> : null}
          <Text
            style={[styles.label, { color: theme.text, opacity: action.destructive ? 0.75 : 1 }]}
          >
            {action.label}
          </Text>
          {action.soon ? (
            <Text style={[styles.soon, { color: theme.textSecondary }]}>{labels.common.soon}</Text>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 0,
  },
  row: {
    minHeight: MinTouchTarget + 4,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.two,
  },
  label: {
    flex: 1,
    fontSize: FontSizes.md,
    fontWeight: 600,
  },
  soon: {
    fontSize: FontSizes.xs,
    fontWeight: 700,
    textTransform: "uppercase",
  },
});
