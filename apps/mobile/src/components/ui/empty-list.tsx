import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { FontSizes, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

interface EmptyListProps {
  icon?: ComponentProps<typeof Ionicons>["name"];
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyList({
  icon = "file-tray-outline",
  message,
  actionLabel,
  onAction,
}: EmptyListProps) {
  const theme = useTheme();

  return (
    <View style={styles.container}>
      <Ionicons name={icon} size={32} color={theme.textSecondary} />
      <Text style={[styles.message, { color: theme.textSecondary }]}>{message}</Text>
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} variant="secondary" />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: Spacing.six,
    paddingHorizontal: Spacing.four,
    alignItems: "center",
    gap: Spacing.three,
  },
  message: {
    fontSize: FontSizes.md,
    textAlign: "center",
    lineHeight: 22,
  },
});
