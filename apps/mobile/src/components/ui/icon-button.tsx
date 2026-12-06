import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from "react-native";

import { MinTouchTarget } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

interface IconButtonProps {
  icon: ComponentProps<typeof Ionicons>["name"];
  accessibilityLabel: string;
  onPress: () => void;
  disabled?: boolean;
  size?: number;
  style?: StyleProp<ViewStyle>;
}

/** 48 dp touch target around a plain icon; the only icon-button primitive. */
export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  disabled = false,
  size = 22,
  style,
}: IconButtonProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.base, { opacity: disabled ? 0.3 : pressed ? 0.5 : 1 }, style]}
    >
      <Ionicons name={icon} size={size} color={theme.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
});
