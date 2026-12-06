import type { ExerciseFilterValuesResponse } from "@template/contracts";
import { StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { FontSizes, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import type { ExerciseListFilters } from "@/features/exercises/use-exercises";

interface FilterSheetProps {
  visible: boolean;
  onClose: () => void;
  filters: ExerciseListFilters;
  onChange: (filters: ExerciseListFilters) => void;
  values: ExerciseFilterValuesResponse | null;
}

interface Facet {
  key: "bodyPart" | "muscle" | "equipment" | "type" | "trackingType";
  title: string;
  options: Array<{ value: string; count: number }>;
}

/** Facet filters, all computed from the local database (offline capable). */
export function FilterSheet({ visible, onClose, filters, onChange, values }: FilterSheetProps) {
  const theme = useTheme();

  const facets: Facet[] = [
    {
      key: "bodyPart",
      title: labels.exercises.filterValues.bodyPart,
      options: values?.bodyPart ?? [],
    },
    { key: "muscle", title: labels.exercises.filterValues.muscle, options: values?.muscle ?? [] },
    {
      key: "equipment",
      title: labels.exercises.filterValues.equipment,
      options: values?.equipment ?? [],
    },
    { key: "type", title: labels.exercises.filterValues.type, options: values?.type ?? [] },
    {
      key: "trackingType",
      title: labels.exercises.filterValues.trackingType,
      options: values?.trackingType ?? [],
    },
  ];

  function setFacet(key: Facet["key"], value: string) {
    const current = filters[key];
    onChange({
      ...filters,
      [key]: current === value ? undefined : value,
    });
  }

  return (
    <BottomSheet visible={visible} onClose={onClose} title={labels.exercises.filtersTitle}>
      <Pill
        label={labels.exercises.favoritesOnly}
        selected={filters.favoritesOnly === true}
        onPress={() =>
          onChange({ ...filters, favoritesOnly: filters.favoritesOnly ? undefined : true })
        }
      />

      {facets.map((facet) => (
        <View key={facet.key} style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>{facet.title}</Text>
          <View style={styles.pills}>
            {facet.options.map((option) => (
              <Pill
                key={option.value}
                label={`${option.value} (${option.count})`}
                selected={filters[facet.key] === option.value}
                onPress={() => setFacet(facet.key, option.value)}
              />
            ))}
          </View>
        </View>
      ))}

      <Button label={labels.common.reset} variant="secondary" onPress={() => onChange({})} />
      <Button label={labels.common.validate} onPress={onClose} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.two,
  },
  sectionTitle: {
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
  pills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
});
