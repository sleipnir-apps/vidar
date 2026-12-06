import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet } from "react-native";

import { MinTouchTarget } from "@/constants/theme";
import { labels } from "@/i18n/labels.fr";
import { useTheme } from "@/hooks/use-theme";

interface FavoriteButtonProps {
  active: boolean;
  onPress: () => void;
  size?: number;
}

export function FavoriteButton({ active, onPress, size = 24 }: FavoriteButtonProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={active ? labels.exercises.favoriteRemove : labels.exercises.favoriteAdd}
      accessibilityState={{ selected: active }}
      hitSlop={8}
      onPress={onPress}
      style={styles.button}
    >
      <Ionicons name={active ? "star" : "star-outline"} size={size} color={theme.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
});
