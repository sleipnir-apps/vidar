import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FontSizes, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

interface ScreenHeaderProps {
  title: string;
  left?: ReactNode;
  right?: ReactNode;
}

export function ScreenHeader({ title, left, right }: ScreenHeaderProps) {
  const theme = useTheme();

  return (
    <View style={styles.container}>
      <View style={styles.side}>{left}</View>
      <Text style={[styles.title, { color: theme.text }]} numberOfLines={1}>
        {title}
      </Text>
      <View style={[styles.side, styles.right]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: Spacing.three,
    gap: Spacing.two,
  },
  side: {
    minWidth: 48,
  },
  right: {
    alignItems: "flex-end",
  },
  title: {
    flex: 1,
    textAlign: "center",
    fontSize: FontSizes.lg,
    fontWeight: 700,
  },
});
