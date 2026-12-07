import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import { ExercisePreviewSheet } from "@/components/exercise-preview-sheet";
import { ExerciseThumbnail } from "@/components/exercise-thumbnail";
import { FilterSheet } from "@/components/filter-sheet";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { SearchField } from "@/components/ui/search-field";
import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import type { LocalExercise } from "@/db/rows";
import {
  useExercises,
  useFilterValues,
  type ExerciseListFilters,
} from "@/features/exercises/use-exercises";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

interface ExercisePickerSheetProps {
  visible: boolean;
  onClose: () => void;
  onConfirm: (exercises: LocalExercise[]) => void;
  /** Ids already present, flagged in the list but still selectable. */
  existingIds?: string[];
  title?: string;
}

/** Searchable, filterable exercise list in selection mode. */
export function ExercisePickerSheet({
  visible,
  onClose,
  onConfirm,
  existingIds = [],
  title = labels.templateEditor.pickerTitle,
}: ExercisePickerSheetProps) {
  const theme = useTheme();
  const [search, setSearch] = useState("");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [filters, setFilters] = useState<ExerciseListFilters>({});
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [preview, setPreview] = useState<LocalExercise | null>(null);
  const [selected, setSelected] = useState<LocalExercise[]>([]);
  const debouncedSearch = useDebouncedValue(search, 200);
  const queryFilters: ExerciseListFilters = {
    ...filters,
    favoritesOnly: favoritesOnly || filters.favoritesOnly,
    search: debouncedSearch || undefined,
  };
  const { values } = useFilterValues(queryFilters);
  const { items, fetchNextPage, isFetchingNextPage, isLoading } = useExercises(queryFilters);

  const selectedIds = new Set(selected.map((exercise) => exercise.id));
  const existing = new Set(existingIds);

  function toggle(exercise: LocalExercise) {
    setSelected((current) =>
      current.some((item) => item.id === exercise.id)
        ? current.filter((item) => item.id !== exercise.id)
        : [...current, exercise]
    );
  }

  function removeFacet(key: keyof ExerciseListFilters, value: string) {
    setFilters((current) => {
      if (key === "favoritesOnly" || key === "search") return current;
      const values = (current[key] ?? []).filter((item) => item !== value);
      const next = { ...current };
      if (values.length > 0) next[key] = values;
      else delete next[key];
      return next;
    });
  }

  function close() {
    setSelected([]);
    setSearch("");
    onClose();
  }

  function confirm() {
    onConfirm(selected);
    setSelected([]);
  }

  return (
    <>
      <BottomSheet
        visible={visible}
        onClose={close}
        title={title}
        scrollable={false}
        footer={
          <Button
            label={`${labels.templateEditor.pickerConfirm} · ${labels.templateEditor.pickerSelected(selected.length)}`}
            disabled={selected.length === 0}
            onPress={confirm}
          />
        }
      >
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          style={styles.list}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          onEndReached={fetchNextPage}
          onEndReachedThreshold={0.5}
          ListHeaderComponent={
            <View style={styles.listHeader}>
              <View style={styles.searchRow}>
                <View style={styles.searchField}>
                  <SearchField
                    value={search}
                    onChangeText={setSearch}
                    placeholder={labels.exercises.searchPlaceholder}
                  />
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={labels.exercises.filters}
                  onPress={() => setFiltersOpen(true)}
                  style={[styles.filterButton, { backgroundColor: theme.surface }]}
                >
                  <Ionicons name="options-outline" size={20} color={theme.text} />
                </Pressable>
              </View>

              <View style={styles.pills}>
                <Pill
                  label={labels.templateEditor.pickerFavorites}
                  selected={favoritesOnly}
                  onPress={() => setFavoritesOnly((value) => !value)}
                />
                {(Object.entries(filters) as Array<[keyof ExerciseListFilters, unknown]>)
                  .flatMap(([key, values]) =>
                    Array.isArray(values) ? values.map((value: string) => ({ key, value })) : []
                  )
                  .map(({ key, value }) => (
                    <Pill
                      key={`${key}-${value}`}
                      label={value}
                      selected
                      onPress={() => removeFacet(key, value)}
                      onRemove={() => removeFacet(key, value)}
                    />
                  ))}
              </View>
            </View>
          }
          ListEmptyComponent={
            <Text style={[styles.muted, { color: theme.textSecondary }]}>
              {isLoading ? labels.common.loading : labels.templateEditor.pickerNoResult}
            </Text>
          }
          ListFooterComponent={
            isFetchingNextPage ? (
              <Text style={[styles.muted, { color: theme.textSecondary }]}>
                {labels.common.loading}
              </Text>
            ) : null
          }
          renderItem={({ item: exercise }) => {
            const isSelected = selectedIds.has(exercise.id);
            const isDuplicate = existing.has(exercise.id);
            return (
              <View style={[styles.row, { borderColor: theme.border }]}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={labels.exercises.detail.preview}
                  onPress={() => setPreview(exercise)}
                  style={({ pressed }) => [styles.previewButton, pressed && { opacity: 0.6 }]}
                >
                  <ExerciseThumbnail exercise={exercise} size={48} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  onPress={() => toggle(exercise)}
                  style={({ pressed }) => [styles.rowMain, pressed && { opacity: 0.6 }]}
                >
                  <View style={styles.rowText}>
                    <Text style={[styles.rowName, { color: theme.text }]} numberOfLines={2}>
                      {exercise.name}
                    </Text>
                    <Text
                      style={[styles.rowMeta, { color: theme.textSecondary }]}
                      numberOfLines={1}
                    >
                      {exercise.bodyPart} · {exercise.equipment}
                      {isDuplicate ? ` · ${labels.templateEditor.pickerDuplicate}` : ""}
                    </Text>
                  </View>
                  <Ionicons
                    name={isSelected ? "checkbox" : "square-outline"}
                    size={24}
                    color={isSelected ? theme.text : theme.textSecondary}
                  />
                </Pressable>
              </View>
            );
          }}
        />
      </BottomSheet>

      <FilterSheet
        visible={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        filters={filters}
        onChange={setFilters}
        values={values}
      />

      <ExercisePreviewSheet exercise={preview} onClose={() => setPreview(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  list: {
    flexShrink: 1,
  },
  listContent: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.three,
  },
  listHeader: {
    gap: Spacing.three,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.three,
  },
  searchRow: {
    flexDirection: "row",
    gap: Spacing.two,
    alignItems: "center",
  },
  searchField: {
    flex: 1,
  },
  filterButton: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  pills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
    minHeight: 64,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  previewButton: {
    paddingVertical: Spacing.one,
  },
  rowMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
    paddingVertical: Spacing.one,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowName: {
    fontSize: FontSizes.md,
    fontWeight: 600,
  },
  rowMeta: {
    fontSize: FontSizes.xs,
  },
  muted: {
    fontSize: FontSizes.sm,
    textAlign: "center",
    paddingVertical: Spacing.three,
  },
});
