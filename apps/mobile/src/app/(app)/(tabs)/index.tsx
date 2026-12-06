import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { SettingsSheet } from "@/components/settings-sheet";
import { SyncIndicator } from "@/components/sync-indicator";
import { Card } from "@/components/ui/card";
import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import { showAlert } from "@/lib/alert";

export default function HomeScreen() {
  const theme = useTheme();
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <Text style={[styles.title, { color: theme.text }]}>{labels.home.title}</Text>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={labels.home.settingsAccessibility}
          onPress={() => setSettingsOpen(true)}
          style={styles.gear}
        >
          <Ionicons name="settings-outline" size={24} color={theme.text} />
        </Pressable>

        <SyncIndicator />

        <Card style={styles.calendar}>
          <Ionicons name="calendar-outline" size={28} color={theme.textSecondary} />
          <Text style={[styles.muted, { color: theme.textSecondary }]}>
            {labels.home.calendarPlaceholder}
          </Text>
        </Card>

        <Card style={styles.next}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>
            {labels.home.nextSessionTitle}
          </Text>
          <Text style={[styles.muted, { color: theme.textSecondary }]}>
            {labels.home.nextSessionEmpty}
          </Text>
        </Card>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={labels.home.createAction}
          onPress={() => showAlert(labels.home.createAction, labels.home.createUnavailable)}
          style={({ pressed }) => [
            styles.create,
            { backgroundColor: theme.inverted },
            pressed && { opacity: 0.75 },
          ]}
        >
          <Ionicons name="add" size={20} color={theme.onInverted} />
          <Text style={[styles.createText, { color: theme.onInverted }]}>
            {labels.home.createAction}
          </Text>
        </Pressable>
      </ScrollView>

      <SettingsSheet visible={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: {
    padding: Spacing.three,
    gap: Spacing.three,
  },
  title: {
    fontSize: FontSizes.xl,
    fontWeight: 700,
    paddingRight: MinTouchTarget,
  },
  gear: {
    position: "absolute",
    top: Spacing.three,
    right: Spacing.three,
    width: MinTouchTarget,
    height: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  calendar: {
    minHeight: 140,
    alignItems: "center",
    justifyContent: "center",
  },
  next: {
    minHeight: 96,
  },
  cardTitle: {
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
  muted: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
  },
  create: {
    minHeight: MinTouchTarget,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.two,
  },
  createText: {
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
});
