import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ScreenHeader } from "@/components/ui/screen-header";
import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import { formatDay, formatDayLabel, formatDuration, formatTime } from "@/domain/format";
import { useFinishedSessions } from "@/features/sessions/use-sessions";
import { useSyncRefresh } from "@/hooks/use-sync-refresh";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

export default function HistoryScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { sessions } = useFinishedSessions();
  const { refreshing, onRefresh } = useSyncRefresh();

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScreenHeader title={labels.history.title} />
      <FlatList
        data={sessions}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.text} />
        }
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="time-outline" size={32} color={theme.textSecondary} />
            <Text style={[styles.muted, { color: theme.textSecondary }]}>
              {labels.history.empty}
            </Text>
          </View>
        }
        renderItem={({ item }) => (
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
              <Text style={[styles.muted, { color: theme.textSecondary }]}>
                {formatDayLabel(formatDay(item.startedAt))} ·{" "}
                {labels.history.entryMeta(
                  formatTime(item.startedAt),
                  formatDuration(item.durationSec)
                )}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  list: {
    padding: Spacing.three,
    gap: Spacing.two,
    flexGrow: 1,
  },
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.two,
    paddingVertical: Spacing.six,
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
  muted: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
  },
});
