import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { EmptyList } from "@/components/ui/empty-list";
import { ScreenHeader } from "@/components/ui/screen-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

type TrainingTab = "sessions" | "loops";

export default function TrainingScreen() {
  const theme = useTheme();
  const [tab, setTab] = useState<TrainingTab>("sessions");

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScreenHeader title={labels.training.title} />
      <View style={styles.container}>
        <SegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { value: "sessions", label: labels.training.schedules },
            { value: "loops", label: labels.training.loops },
          ]}
        />
        <EmptyList
          icon={tab === "sessions" ? "barbell-outline" : "repeat-outline"}
          message={tab === "sessions" ? labels.training.sessionsEmpty : labels.training.loopsEmpty}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: {
    flex: 1,
    padding: Spacing.three,
    gap: Spacing.four,
  },
});
