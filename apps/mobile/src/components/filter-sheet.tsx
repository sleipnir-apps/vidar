import type { ExerciseFilterValuesResponse } from "@template/contracts";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { SearchField } from "@/components/ui/search-field";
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

type FacetKey = "bodyPart" | "muscle" | "equipment" | "type" | "trackingType";

interface Facet {
  key: FacetKey;
  title: string;
  options: Array<{ value: string; count: number }>;
}

/** Alphabetical, with values excluded by the current filters (count 0) last. */
function sortOptions(options: Facet["options"]): Facet["options"] {
  return [...options].sort((a, b) => {
    if ((a.count === 0) !== (b.count === 0)) return a.count === 0 ? 1 : -1;
    return a.value.localeCompare(b.value, "fr", { sensitivity: "base" });
  });
}

/** Facet filters, all computed from the local database (offline capable). */
export function FilterSheet({ visible, onClose, filters, onChange, values }: FilterSheetProps) {
  const theme = useTheme();
  const [search, setSearch] = useState("");
  const needle = search.trim().toLowerCase();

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

  function toggleFacet(key: FacetKey, value: string) {
    const current = filters[key] ?? [];
    const next = current.includes(value)
      ? current.filter((item) => item !== value)
      : [...current, value];
    onChange({ ...filters, [key]: next.length > 0 ? next : undefined });
  }

  function reset() {
    setSearch("");
    onChange({});
  }

  const visibleFacets = facets
    .map((facet) => ({
      ...facet,
      options: sortOptions(
        facet.options.filter(
          (option) => needle.length === 0 || option.value.toLowerCase().includes(needle)
        )
      ),
    }))
    .filter((facet) => facet.options.length > 0);

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={labels.exercises.filtersTitle}
      footer={
        <View style={styles.actions}>
          <View style={styles.action}>
            <Button label={labels.common.reset} variant="secondary" onPress={reset} />
          </View>
          <View style={styles.action}>
            <Button label={labels.common.validate} onPress={onClose} />
          </View>
        </View>
      }
    >
      <SearchField
        value={search}
        onChangeText={setSearch}
        placeholder={labels.exercises.filterSearchPlaceholder}
      />

      <Pill
        label={labels.exercises.favoritesOnly}
        selected={filters.favoritesOnly === true}
        onPress={() =>
          onChange({ ...filters, favoritesOnly: filters.favoritesOnly ? undefined : true })
        }
      />

      {visibleFacets.map((facet) => (
        <View key={facet.key} style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>{facet.title}</Text>
          <View style={styles.pills}>
            {facet.options.map((option) => (
              <Pill
                key={option.value}
                label={`${option.value} (${option.count})`}
                selected={filters[facet.key]?.includes(option.value) ?? false}
                onPress={() => toggleFacet(facet.key, option.value)}
              />
            ))}
          </View>
        </View>
      ))}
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
  actions: {
    flexDirection: "row",
    gap: Spacing.two,
  },
  action: {
    flex: 1,
  },
});
