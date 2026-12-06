import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { EmptyList } from "@/components/ui/empty-list";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

export default function HistoryScreen() {
  const theme = useTheme();
  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScreenHeader title={labels.history.title} />
      <View style={styles.container}>
        <EmptyList icon="time-outline" message={labels.history.empty} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: {
    flex: 1,
    padding: Spacing.three,
  },
});
