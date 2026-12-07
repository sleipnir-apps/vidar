import { useLocalSearchParams } from "expo-router";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { LiveSessionView } from "@/components/session/live-session-view";
import { SessionSummary } from "@/components/session/session-summary";
import { IconButton } from "@/components/ui/icon-button";
import { ScreenHeader } from "@/components/ui/screen-header";
import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import { useSessionById } from "@/features/sessions/use-sessions";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import { goBack } from "@/lib/navigation";

/** A live workout, or the read-only recap of a finished one. */
export default function SessionScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ id: string; early?: string; finishEarly?: string }>();
  const id = typeof params.id === "string" ? params.id : "";
  const early = params.early === "1" || params.finishEarly === "1";
  const { session, isLoading } = useSessionById(id);

  if (isLoading) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <ScreenHeader
          title={labels.session.detailTitle}
          left={
            <IconButton
              icon="chevron-back"
              accessibilityLabel={labels.common.back}
              onPress={() => goBack("/")}
            />
          }
        />
        <View style={styles.centered}>
          <ActivityIndicator color={theme.text} />
        </View>
      </SafeAreaView>
    );
  }

  if (!session) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <ScreenHeader
          title={labels.session.detailTitle}
          left={
            <IconButton
              icon="chevron-back"
              accessibilityLabel={labels.common.back}
              onPress={() => goBack("/")}
            />
          }
        />
        <View style={styles.centered}>
          <Text style={[styles.muted, { color: theme.textSecondary }]}>
            {labels.session.missing}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (session.status === "in_progress") {
    return <LiveSessionView session={session} initialFinishEarly={early} />;
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScreenHeader
        title={labels.session.detailTitle}
        left={
          <IconButton
            icon="chevron-back"
            accessibilityLabel={labels.common.back}
            onPress={() => goBack("/history")}
          />
        }
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <SessionSummary session={session} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: Spacing.four,
    minHeight: MinTouchTarget,
  },
  content: {
    padding: Spacing.three,
    gap: Spacing.three,
    paddingBottom: Spacing.six,
  },
  muted: {
    fontSize: FontSizes.sm,
    textAlign: "center",
  },
});
