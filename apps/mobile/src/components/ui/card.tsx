import type { ReactNode } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";

import { Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

interface CardProps {
  children: ReactNode;
  style?: ViewStyle;
}

/**
 * Static surface. Never wraps its children in a Pressable: cards often contain
 * their own buttons, and a pressable card would nest interactive elements
 * (invalid `<button>` markup on web). Make the relevant child pressable instead.
 */
export function Card({ children, style }: CardProps) {
  const theme = useTheme();
  return <View style={[styles.card, { backgroundColor: theme.surface }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.lg,
    padding: Spacing.three,
    gap: Spacing.two,
  },
});
