import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ScreenHeader } from "@/components/ui/screen-header";
import { MinTouchTarget } from "@/constants/theme";
import { ExerciseForm } from "@/features/exercises/exercise-form";
import { useCreateCustomExercise } from "@/features/exercises/use-exercise-mutations";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import { goBack } from "@/lib/navigation";

export default function NewExerciseScreen() {
  const theme = useTheme();
  const router = useRouter();
  const create = useCreateCustomExercise();

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title={labels.exercises.form.createTitle}
        left={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={labels.common.cancel}
            onPress={() => goBack("/exercises")}
            style={styles.back}
          >
            <Ionicons name="chevron-back" size={24} color={theme.text} />
          </Pressable>
        }
      />
      <ExerciseForm
        submitLabel={labels.exercises.form.save}
        submitting={create.isPending}
        onSubmit={(values) =>
          create.mutate(values, {
            onSuccess: (exercise) => router.replace(`/exercise/${exercise.id}`),
          })
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  back: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
});
