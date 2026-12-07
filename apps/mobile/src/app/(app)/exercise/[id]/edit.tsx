import { Ionicons } from "@expo/vector-icons";
import type { CustomExerciseInput } from "@template/contracts";
import { useLocalSearchParams } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ScreenHeader } from "@/components/ui/screen-header";
import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import { ExerciseForm } from "@/features/exercises/exercise-form";
import { useUpdateCustomExercise } from "@/features/exercises/use-exercise-mutations";
import { useExercise } from "@/features/exercises/use-exercises";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import { goBack } from "@/lib/navigation";

export default function EditExerciseScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ id: string }>();
  const id = typeof params.id === "string" ? params.id : "";
  const { exercise, isLoading } = useExercise(id);
  const update = useUpdateCustomExercise();

  const initial: CustomExerciseInput | undefined = exercise
    ? {
        name: exercise.name,
        type: exercise.type,
        bodyPart: exercise.bodyPart,
        equipment: exercise.equipment,
        target: exercise.target,
        muscleGroup: exercise.muscleGroup || undefined,
        secondaryMuscles: exercise.secondaryMuscles,
        instructions: exercise.instructions,
        instructionSteps: exercise.instructionSteps,
        trackingType: exercise.trackingType,
      }
    : undefined;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title={labels.exercises.form.editTitle}
        left={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={labels.common.cancel}
            onPress={() => goBack(`/exercise/${id}`)}
            style={styles.back}
          >
            <Ionicons name="chevron-back" size={24} color={theme.text} />
          </Pressable>
        }
      />
      {isLoading ? (
        <View style={styles.centered}>
          <Text style={[styles.muted, { color: theme.textSecondary }]}>
            {labels.common.loading}
          </Text>
        </View>
      ) : !initial ? (
        <View style={styles.centered}>
          <Text style={[styles.muted, { color: theme.textSecondary }]}>
            {labels.exercises.detail.catalogReadOnly}
          </Text>
        </View>
      ) : (
        <ExerciseForm
          initial={initial}
          submitLabel={labels.exercises.form.saveEdit}
          submitting={update.isPending}
          onSubmit={(values) =>
            update.mutate({ id, patch: values }, { onSuccess: () => goBack(`/exercise/${id}`) })
          }
        />
      )}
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
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: Spacing.four,
  },
  muted: {
    fontSize: FontSizes.sm,
  },
});
