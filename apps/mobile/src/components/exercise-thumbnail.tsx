import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";

import { Radius } from "@/constants/theme";
import { useMediaUri } from "@/features/media/use-media-uri";
import { useTheme } from "@/hooks/use-theme";
import type { LocalExercise } from "@/db/rows";

interface ExerciseThumbnailProps {
  exercise: Pick<LocalExercise, "id" | "image" | "source">;
  size?: number;
}

/**
 * Square illustration. Custom exercises have no media and use a sober icon;
 * an uncached image shows the same placeholder until the download lands.
 */
export function ExerciseThumbnail({ exercise, size = 56 }: ExerciseThumbnailProps) {
  const theme = useTheme();
  const { uri } = useMediaUri(exercise.id, exercise.image, "image");
  const frame = {
    width: size,
    height: size,
    borderRadius: Radius.md,
    backgroundColor: theme.surface,
  };

  if (!exercise.image || !uri) {
    return (
      <View style={[styles.placeholder, frame]}>
        <Ionicons
          name={exercise.source === "custom" ? "create-outline" : "barbell-outline"}
          size={Math.round(size / 2.5)}
          color={theme.textSecondary}
        />
      </View>
    );
  }

  return (
    <Image
      source={{ uri }}
      style={frame}
      contentFit="cover"
      transition={120}
      accessibilityIgnoresInvertColors
    />
  );
}

const styles = StyleSheet.create({
  placeholder: {
    alignItems: "center",
    justifyContent: "center",
  },
});
