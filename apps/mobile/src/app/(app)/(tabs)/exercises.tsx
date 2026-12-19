import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ExercisePreviewSheet } from "@/components/exercise-preview-sheet";
import { ExerciseThumbnail } from "@/components/exercise-thumbnail";
import { FavoriteButton } from "@/components/favorite-button";
import { FilterSheet } from "@/components/filter-sheet";
import { EmptyList } from "@/components/ui/empty-list";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/ui/pill";
import { SearchField } from "@/components/ui/search-field";
import { MinTouchTarget, Spacing, FontSizes } from "@/constants/theme";
import { getDatabase } from "@/db/database";
import type { LocalExercise } from "@/db/rows";
import { ensureCatalogSynced, useCatalogProgress } from "@/features/exercises/catalog-sync.service";
import {
  useExercises,
  useFilterValues,
  type ExerciseListFilters,
} from "@/features/exercises/use-exercises";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import { useToggleFavorite } from "@/features/exercises/use-exercise-mutations";
import { syncNow } from "@/sync/sync-scheduler";
import { useNetwork } from "@/store/network.store";
import { useSession } from "@/store/session.store";

interface ActiveFilter {
  key: keyof ExerciseListFilters;
  label: string;
  value?: string;
}

export default function ExercisesScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { user } = useSession();
  const userId = user?.id ?? "";
  const network = useNetwork();
  const online = network.online !== false;

  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<ExerciseListFilters>({});
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [preview, setPreview] = useState<LocalExercise | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const debouncedSearch = useDebouncedValue(search, 200);
  const catalog = useCatalogProgress();
  const toggleFavorite = useToggleFavorite();

  const exerciseFilters: ExerciseListFilters = { ...filters, search: debouncedSearch || undefined };
  const { values } = useFilterValues(exerciseFilters);
  const {
    items,
    total,
    fetchNextPage,
    isFetchingNextPage,
    isLoading,
    error: listError,
    refetch,
  } = useExercises(exerciseFilters);

  const activeFilters: ActiveFilter[] = [];
  if (filters.favoritesOnly) {
    activeFilters.push({ key: "favoritesOnly", label: labels.exercises.favoritesOnly });
  }
  for (const [key, title] of [
    ["bodyPart", labels.exercises.filterValues.bodyPart],
    ["muscle", labels.exercises.filterValues.muscle],
    ["equipment", labels.exercises.filterValues.equipment],
    ["type", labels.exercises.filterValues.type],
    ["trackingType", labels.exercises.filterValues.trackingType],
  ] as const) {
    for (const value of filters[key] ?? []) {
      activeFilters.push({ key, label: `${title} : ${value}`, value });
    }
  }

  const wasRunning = useRef(false);

  useEffect(() => {
    if (!userId) return;
    void getDatabase()
      .then((db) => ensureCatalogSynced(db, userId))
      .catch(() => undefined);
  }, [userId, online]);

  useEffect(() => {
    if (wasRunning.current && !catalog.running) refetch();
    wasRunning.current = catalog.running;
  }, [catalog.running, refetch]);

  async function handleRefresh() {
    if (!userId) return;
    setRefreshing(true);
    try {
      const db = await getDatabase();
      await syncNow(db, userId);
      await ensureCatalogSynced(db, userId);
      refetch();
    } finally {
      setRefreshing(false);
    }
  }

  function openExercise(exercise: LocalExercise) {
    router.push(`/exercise/${exercise.id}`);
  }

  function removeFilter(key: keyof ExerciseListFilters, value?: string) {
    setFilters((current) => {
      const next = { ...current };
      if (key === "favoritesOnly" || key === "search" || value === undefined) {
        delete next[key];
        return next;
      }
      const values = (current[key] ?? []).filter((item) => item !== value);
      if (values.length > 0) next[key] = values;
      else delete next[key];
      return next;
    });
  }

  const firstDownload = items.length === 0 && !debouncedSearch && activeFilters.length === 0;
  const showCatalogGate = firstDownload && !isLoading;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>{labels.exercises.title}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={labels.exercises.filters}
          onPress={() => setFilterSheetOpen(true)}
          style={styles.filterButton}
        >
          <Ionicons name="options-outline" size={24} color={theme.text} />
          {activeFilters.length > 0 ? (
            <View style={[styles.filterBadge, { backgroundColor: theme.inverted }]}>
              <Text style={[styles.filterBadgeText, { color: theme.onInverted }]}>
                {activeFilters.length}
              </Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      <View style={styles.searchRow}>
        <SearchField
          value={search}
          onChangeText={setSearch}
          placeholder={labels.exercises.searchPlaceholder}
        />
      </View>

      {activeFilters.length > 0 ? (
        <View style={styles.activeFilters}>
          {activeFilters.map((filter) => (
            <Pill
              key={`${filter.key}-${filter.value ?? ""}`}
              label={filter.label}
              selected
              onPress={() => removeFilter(filter.key, filter.value)}
              onRemove={() => removeFilter(filter.key, filter.value)}
            />
          ))}
          <Pressable onPress={() => setFilters({})} style={styles.resetLink}>
            <Text style={[styles.resetText, { color: theme.textSecondary }]}>
              {labels.common.reset}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {catalog.running && firstDownload ? (
        <View style={styles.catalogGate}>
          <ActivityIndicator color={theme.text} />
          <Text style={[styles.gateTitle, { color: theme.text }]}>
            {labels.exercises.catalogDownloading}
          </Text>
          <Text style={[styles.gateCount, { color: theme.textSecondary }]}>
            {labels.exercises.catalogProgress(catalog.done, catalog.total)}
          </Text>
          <Text style={[styles.gateHint, { color: theme.textSecondary }]}>
            {labels.exercises.catalogResume}
          </Text>
        </View>
      ) : showCatalogGate && listError ? (
        <View style={styles.catalogGate}>
          <Ionicons name="alert-circle-outline" size={40} color={theme.textSecondary} />
          <Text style={[styles.gateTitle, { color: theme.text }]}>
            {labels.exercises.storageUnavailable}
          </Text>
          <Text style={[styles.gateHint, { color: theme.textSecondary }]}>
            {labels.exercises.storageUnavailableHint}
          </Text>
          <Button label={labels.common.retry} variant="secondary" onPress={refetch} />
        </View>
      ) : showCatalogGate && !online ? (
        <View style={styles.catalogGate}>
          <Ionicons name="cloud-offline-outline" size={40} color={theme.textSecondary} />
          <Text style={[styles.gateTitle, { color: theme.text }]}>
            {labels.exercises.emptyCatalog}
          </Text>
          <Text style={[styles.gateHint, { color: theme.textSecondary }]}>
            {labels.exercises.noNetwork}
          </Text>
          <Button
            label={labels.common.retry}
            variant="secondary"
            onPress={() => {
              if (!userId) return;
              void getDatabase().then((db) => ensureCatalogSynced(db, userId, true));
            }}
          />
        </View>
      ) : showCatalogGate && catalog.error ? (
        <View style={styles.catalogGate}>
          <Ionicons name="alert-circle-outline" size={40} color={theme.textSecondary} />
          <Text style={[styles.gateTitle, { color: theme.text }]}>
            {labels.exercises.emptyCatalog}
          </Text>
          <Text style={[styles.gateHint, { color: theme.textSecondary }]}>{catalog.error}</Text>
          <Button
            label={labels.common.retry}
            variant="secondary"
            onPress={() => {
              if (!userId) return;
              void getDatabase().then((db) => ensureCatalogSynced(db, userId, true));
            }}
          />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                void handleRefresh();
              }}
              tintColor={theme.text}
            />
          }
          onEndReached={fetchNextPage}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={
            <Text style={[styles.count, { color: theme.textSecondary }]}>
              {labels.exercises.count(total)}
            </Text>
          }
          ListEmptyComponent={
            isLoading ? (
              <ActivityIndicator color={theme.text} style={styles.listLoader} />
            ) : (
              <EmptyList icon="search-outline" message={labels.exercises.empty} />
            )
          }
          ListFooterComponent={
            isFetchingNextPage ? (
              <ActivityIndicator color={theme.text} style={styles.listLoader} />
            ) : null
          }
          renderItem={({ item }) => (
            <View style={[styles.row, { borderColor: theme.border }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={labels.exercises.detail.preview}
                onPress={() => setPreview(item)}
                style={({ pressed }) => [styles.previewButton, pressed && { opacity: 0.6 }]}
              >
                <ExerciseThumbnail exercise={item} size={56} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => openExercise(item)}
                style={({ pressed }) => [styles.rowMain, pressed && { opacity: 0.6 }]}
              >
                <View style={styles.rowText}>
                  <Text style={[styles.rowName, { color: theme.text }]} numberOfLines={2}>
                    {item.name}
                  </Text>
                  <Text style={[styles.rowMeta, { color: theme.textSecondary }]} numberOfLines={1}>
                    {item.bodyPart} · {item.equipment}
                  </Text>
                </View>
              </Pressable>
              <FavoriteButton
                active={item.isFavorite}
                onPress={() =>
                  toggleFavorite.mutate({ exerciseId: item.id, next: !item.isFavorite })
                }
              />
            </View>
          )}
        />
      )}

      <FilterSheet
        visible={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        filters={filters}
        onChange={setFilters}
        values={values}
      />

      <ExercisePreviewSheet exercise={preview} onClose={() => setPreview(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.three,
  },
  title: {
    fontSize: FontSizes.xl,
    fontWeight: 700,
  },
  filterButton: {
    width: MinTouchTarget,
    height: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  filterBadge: {
    position: "absolute",
    top: 6,
    right: 4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  filterBadgeText: {
    fontSize: 11,
    fontWeight: 700,
    fontVariant: ["tabular-nums"],
  },
  searchRow: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  activeFilters: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  resetLink: {
    minHeight: MinTouchTarget,
    justifyContent: "center",
    paddingHorizontal: Spacing.two,
  },
  resetText: {
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  catalogGate: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.three,
    padding: Spacing.four,
  },
  gateTitle: {
    fontSize: FontSizes.md,
    fontWeight: 700,
    textAlign: "center",
  },
  gateCount: {
    fontSize: FontSizes.xl,
    fontWeight: 700,
    fontVariant: ["tabular-nums"],
  },
  gateHint: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
    textAlign: "center",
  },
  listContent: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.six,
    flexGrow: 1,
  },
  count: {
    fontSize: FontSizes.sm,
    paddingVertical: Spacing.two,
  },
  listLoader: {
    paddingVertical: Spacing.four,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 72,
  },
  previewButton: {
    paddingVertical: Spacing.two,
    paddingRight: Spacing.two,
  },
  rowMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
    paddingVertical: Spacing.two,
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
    fontSize: FontSizes.sm,
  },
});
