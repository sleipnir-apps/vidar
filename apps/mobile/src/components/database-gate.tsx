import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { FontSizes, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

interface DatabaseGateProps {
  onRetry: () => void;
}

/**
 * Full-screen fallback when the local database cannot be opened (on web, OPFS
 * allows one access handle per origin and another tab may still hold it).
 */
export function DatabaseGate({ onRetry }: DatabaseGateProps) {
  const theme = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Text style={[styles.title, { color: theme.text }]}>{labels.database.unavailableTitle}</Text>
      <Text style={[styles.message, { color: theme.textSecondary }]}>
        {labels.database.unavailableMessage}
      </Text>
      <Button label={labels.common.retry} variant="secondary" onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: Spacing.five,
    gap: Spacing.three,
  },
  title: {
    fontSize: FontSizes.lg,
    fontWeight: "700",
    textAlign: "center",
  },
  message: {
    fontSize: FontSizes.md,
    lineHeight: FontSizes.md * 1.4,
    textAlign: "center",
  },
});
