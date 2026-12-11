import { StyleSheet, Switch, Text, View } from "react-native";

import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

interface SessionOptionsSheetProps {
  visible: boolean;
  onClose: () => void;
  keepAwakeEnabled: boolean;
  onToggleKeepAwake: (enabled: boolean) => void;
  notificationsAllowed: boolean;
  notificationsKnown: boolean;
  onSkipExercise: () => void;
  onEditExercise: () => void;
  onFinish: () => void;
  onAbandon: () => void;
}

/**
 * Session options: the current exercise's shortcuts, the awake setting and the
 * way out. Plan edits live in "Modifier cet exercice"; the template update is
 * asked once at the end.
 */
export function SessionOptionsSheet({
  visible,
  onClose,
  keepAwakeEnabled,
  onToggleKeepAwake,
  notificationsAllowed,
  notificationsKnown,
  onSkipExercise,
  onEditExercise,
  onFinish,
  onAbandon,
}: SessionOptionsSheetProps) {
  const theme = useTheme();

  return (
    <BottomSheet visible={visible} onClose={onClose} title={labels.session.optionsTitle}>
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          {labels.session.exerciseActionsTitle}
        </Text>
        <View style={styles.actions}>
          <View style={styles.action}>
            <Button
              label={labels.session.skipExerciseAction}
              variant="secondary"
              onPress={onSkipExercise}
            />
          </View>
          <View style={styles.action}>
            <Button
              label={labels.session.editExerciseAction}
              variant="secondary"
              onPress={onEditExercise}
            />
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.switchRow}>
          <Text style={[styles.switchLabel, { color: theme.text }]}>
            {labels.session.keepAwake}
          </Text>
          <Switch value={keepAwakeEnabled} onValueChange={onToggleKeepAwake} />
        </View>
        {notificationsKnown && !notificationsAllowed ? (
          <Text style={[styles.muted, { color: theme.textSecondary }]}>
            {labels.session.notificationsDenied}
          </Text>
        ) : null}
      </View>

      <View style={styles.section}>
        <Button label={labels.session.endSession} onPress={onFinish} />
        <Button label={labels.session.abandonAction} variant="text" onPress={onAbandon} />
      </View>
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
  actions: {
    flexDirection: "row",
    gap: Spacing.two,
  },
  action: {
    flex: 1,
  },
  switchRow: {
    minHeight: MinTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  switchLabel: {
    flex: 1,
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  muted: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
  },
});
