import {
  CustomExerciseInputSchema,
  ExerciseTypeSchema,
  TrackingTypeSchema,
  type CustomExerciseInput,
} from "@template/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { z } from "zod";

import { LabeledInput } from "@/components/ui/labeled-input";
import { Pill } from "@/components/ui/pill";
import { Button } from "@/components/ui/button";
import { FontSizes, Spacing } from "@/constants/theme";
import { useFilterValues } from "@/features/exercises/use-exercises";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

interface ExerciseFormProps {
  initial?: CustomExerciseInput;
  submitLabel: string;
  submitting: boolean;
  onSubmit: (values: CustomExerciseInput) => void;
}

interface ChoiceFieldProps {
  label: string;
  error?: string;
  options: string[];
  value: string | undefined;
  onChange: (value: string) => void;
}

/** Pills when the catalog is available, a free field before the first sync. */
function ChoiceField({ label, error, options, value, onChange }: ChoiceFieldProps) {
  const theme = useTheme();
  const unique = Array.from(new Set([...(value ? [value] : []), ...options]));

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: theme.text }]}>{label}</Text>
      {unique.length > 0 ? (
        <View style={styles.pills}>
          {unique.map((option) => (
            <Pill
              key={option}
              label={option}
              selected={value === option}
              onPress={() => onChange(option)}
            />
          ))}
        </View>
      ) : (
        <LabeledInput label={label} value={value ?? ""} onChangeText={onChange} />
      )}
      {error ? <Text style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
    </View>
  );
}

export function ExerciseForm({ initial, submitLabel, submitting, onSubmit }: ExerciseFormProps) {
  const theme = useTheme();
  const { values } = useFilterValues();
  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof CustomExerciseInputSchema>, unknown, CustomExerciseInput>({
    resolver: zodResolver(CustomExerciseInputSchema),
    defaultValues: initial ?? {
      name: "",
      type: "à vérifier",
      bodyPart: "",
      equipment: "",
      target: "",
      muscleGroup: undefined,
      secondaryMuscles: [],
      instructions: "",
      instructionSteps: [],
      trackingType: "weight_reps",
    },
  });

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <Controller
        control={control}
        name="name"
        render={({ field }) => (
          <LabeledInput
            label={labels.exercises.form.name}
            value={field.value}
            onChangeText={field.onChange}
            error={errors.name ? labels.exercises.form.name : undefined}
          />
        )}
      />

      <Controller
        control={control}
        name="bodyPart"
        render={({ field }) => (
          <ChoiceField
            label={labels.exercises.form.bodyPart}
            value={field.value}
            onChange={field.onChange}
            options={(values?.bodyPart ?? []).map((item) => item.value)}
            error={errors.bodyPart ? labels.exercises.form.bodyPart : undefined}
          />
        )}
      />

      <Controller
        control={control}
        name="equipment"
        render={({ field }) => (
          <ChoiceField
            label={labels.exercises.form.equipment}
            value={field.value}
            onChange={field.onChange}
            options={(values?.equipment ?? []).map((item) => item.value)}
            error={errors.equipment ? labels.exercises.form.equipment : undefined}
          />
        )}
      />

      <Controller
        control={control}
        name="target"
        render={({ field }) => (
          <ChoiceField
            label={labels.exercises.form.target}
            value={field.value}
            onChange={field.onChange}
            options={(values?.target ?? []).map((item) => item.value)}
            error={errors.target ? labels.exercises.form.target : undefined}
          />
        )}
      />

      <Controller
        control={control}
        name="trackingType"
        render={({ field }) => (
          <View style={styles.field}>
            <Text style={[styles.label, { color: theme.text }]}>
              {labels.exercises.form.trackingType}
            </Text>
            <View style={styles.pills}>
              {TrackingTypeSchema.options.map((option) => (
                <Pill
                  key={option}
                  label={labels.exercises.tracking[option]}
                  selected={field.value === option}
                  onPress={() => field.onChange(option)}
                />
              ))}
            </View>
          </View>
        )}
      />

      <Controller
        control={control}
        name="type"
        render={({ field }) => (
          <View style={styles.field}>
            <Text style={[styles.label, { color: theme.text }]}>{labels.exercises.form.type}</Text>
            <View style={styles.pills}>
              {ExerciseTypeSchema.options.map((option) => (
                <Pill
                  key={option}
                  label={option}
                  selected={field.value === option}
                  onPress={() => field.onChange(option)}
                />
              ))}
            </View>
          </View>
        )}
      />

      <Controller
        control={control}
        name="muscleGroup"
        render={({ field }) => (
          <LabeledInput
            label={labels.exercises.form.muscleGroup}
            optional={labels.common.optional}
            value={field.value ?? ""}
            onChangeText={(value) => field.onChange(value.trim() === "" ? undefined : value)}
          />
        )}
      />

      <Controller
        control={control}
        name="secondaryMuscles"
        render={({ field }) => (
          <LabeledInput
            label={labels.exercises.form.secondaryMuscles}
            optional={labels.common.optional}
            value={(field.value ?? []).join(", ")}
            onChangeText={(value) =>
              field.onChange(
                value
                  .split(",")
                  .map((item) => item.trim())
                  .filter((item) => item.length > 0)
              )
            }
          />
        )}
      />

      <Controller
        control={control}
        name="instructions"
        render={({ field }) => (
          <LabeledInput
            label={labels.exercises.form.instructions}
            optional={labels.common.optional}
            value={field.value ?? ""}
            onChangeText={field.onChange}
            multiline
            style={styles.multiline}
          />
        )}
      />

      <Button label={submitLabel} onPress={handleSubmit(onSubmit)} loading={submitting} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    paddingBottom: Spacing.six,
  },
  field: {
    gap: Spacing.two,
  },
  label: {
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  pills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  error: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
  },
  multiline: {
    minHeight: 96,
    textAlignVertical: "top",
    paddingTop: Spacing.two,
  },
});
