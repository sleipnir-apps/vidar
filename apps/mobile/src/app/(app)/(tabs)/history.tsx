import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, RefreshControl, SectionList, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { Pill } from "@/components/ui/pill";
import { ScreenHeader } from "@/components/ui/screen-header";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import type { LocalSession } from "@/data/session.repository";
import { formatDay, formatDayLabel, formatDuration, formatTime } from "@/domain/format";
import { useFinishedSessions } from "@/features/sessions/use-sessions";
import { useSyncRefresh } from "@/hooks/use-sync-refresh";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

type HistoryFilter = "all" | "completed" | "ended_early";

interface HistorySection {
  key: string;
  title: string;
  data: LocalSession[];
}

function monthKey(iso: string): string {
  return formatDay(iso).slice(0, 7);
}

function monthTitle(key: string): string {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(year ?? 1970, (month ?? 1) - 1, 1, 12);
  const formatted = new Intl.DateTimeFormat("fr-FR", {
    month: "long",
    year: "numeric",
  }).format(date);
  return labels.history.monthLabel(formatted);
}

function workSetCount(session: LocalSession): number {
  return session.performed.reduce(
    (total, exercise) => total + exercise.sets.filter((set) => set.kind === "work").length,
    0
  );
}

export default function HistoryScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(100);
  const { sessions } = useFinishedSessions({ filter, search, limit });
  const { refreshing, onRefresh } = useSyncRefresh();

  const sections = useMemo<HistorySection[]>(() => {
    const byMonth = new Map<string, LocalSession[]>();
    for (const session of sessions) {
      const key = monthKey(session.startedAt);
      const list = byMonth.get(key) ?? [];
      list.push(session);
      byMonth.set(key, list);
    }
    return [...byMonth.entries()].map(([key, data]) => ({
      key,
      title: monthTitle(key),
      data,
    }));
  }, [sessions]);

  const filtered = filter !== "all" || search.trim().length > 0;

  function loadMore() {
    if (sessions.length >= limit && limit < 1000) {
      setLimit((value) => Math.min(value + 100, 1000));
    }
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScreenHeader title={labels.history.title} />
      <View style={styles.controls}>
        <SearchField
          value={search}
          onChangeText={setSearch}
          placeholder={labels.history.searchPlaceholder}
        />
        <SegmentedControl
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: labels.history.filterAll },
            { value: "completed", label: labels.history.filterCompleted },
            { value: "ended_early", label: labels.history.filterEarly },
          ]}
        />
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.text} />
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        renderSectionHeader={({ section }) => (
          <Text style={[styles.month, { color: theme.textSecondary }]}>{section.title}</Text>
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="time-outline" size={32} color={theme.textSecondary} />
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              {filtered ? labels.templateEditor.pickerNoResult : labels.history.empty}
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const exerciseCount = item.performed.length;
          const sets = workSetCount(item);
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={item.snapshot.name}
              onPress={() => router.push(`/session/${item.id}`)}
              style={({ pressed }) => [
                styles.row,
                { borderColor: theme.border },
                pressed && { opacity: 0.6 },
              ]}
            >
              <View style={styles.rowText}>
                <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
                  {item.snapshot.name}
                </Text>
                <Text style={[styles.meta, { color: theme.textSecondary }]}>
                  {formatDayLabel(formatDay(item.startedAt))} ·{" "}
                  {labels.history.entryMeta(
                    formatTime(item.startedAt),
                    formatDuration(item.durationSec)
                  )}
                </Text>
                <Text style={[styles.meta, { color: theme.textSecondary }]}>
                  {labels.session.exercises(exerciseCount)} · {labels.history.setsDone(sets)}
                </Text>
                <View style={styles.badges}>
                  <Pill
                    label={
                      item.status === "completed"
                        ? labels.session.completed
                        : labels.session.endedEarly
                    }
                  />
                  {item.status === "ended_early" && !item.countedInLoop ? (
                    <Pill label={labels.history.badgeNotCounted} />
                  ) : null}
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  controls: {
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    gap: Spacing.two,
  },
  list: {
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.six,
    gap: Spacing.two,
    flexGrow: 1,
  },
  month: {
    fontSize: FontSizes.sm,
    fontWeight: 700,
    textTransform: "uppercase",
    paddingTop: Spacing.three,
    paddingBottom: Spacing.one,
  },
  row: {
    minHeight: MinTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: FontSizes.md,
    fontWeight: 600,
  },
  meta: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
    fontVariant: ["tabular-nums"],
  },
  badges: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.one,
    paddingTop: Spacing.one,
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.two,
    paddingVertical: Spacing.six,
  },
  emptyText: {
    fontSize: FontSizes.sm,
    textAlign: "center",
  },
});
