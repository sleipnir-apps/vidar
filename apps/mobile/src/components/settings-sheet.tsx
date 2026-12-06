import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";

import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import { getCacheUsage } from "@/features/media/media-cache.service";
import { useLogout } from "@/features/auth/use-logout";
import { getDatabase } from "@/db/database";
import { SettingsRepository } from "@/data/settings.repository";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import { showAlert } from "@/lib/alert";
import { syncNow } from "@/sync/sync-scheduler";
import { useNetwork } from "@/store/network.store";
import { useSession } from "@/store/session.store";
import { useSyncStatus } from "@/store/sync-status.store";
import { setThemeMode, useThemeMode } from "@/store/theme.store";
import { useQuery } from "@tanstack/react-query";

interface SettingsSheetProps {
  visible: boolean;
  onClose: () => void;
}

/** Minimal account sheet opened from the home gear. */
export function SettingsSheet({ visible, onClose }: SettingsSheetProps) {
  const theme = useTheme();
  const mode = useThemeMode();
  const { user } = useSession();
  const userId = user?.id ?? "";
  const status = useSyncStatus();
  const network = useNetwork();
  const logout = useLogout();
  const [syncing, setSyncing] = useState(false);

  const settingsQuery = useQuery({
    queryKey: ["local-settings", userId],
    enabled: Boolean(userId),
    queryFn: async () => {
      const db = await getDatabase();
      return new SettingsRepository(db).get(userId);
    },
  });

  const usageQuery = useQuery({
    queryKey: ["cache-usage", userId, visible],
    enabled: Boolean(userId) && visible,
    queryFn: async () => {
      const db = await getDatabase();
      return getCacheUsage(db, userId);
    },
  });

  async function handleSyncNow() {
    if (!userId) return;
    setSyncing(true);
    try {
      const db = await getDatabase();
      await syncNow(db, userId);
      await usageQuery.refetch();
    } finally {
      setSyncing(false);
    }
  }

  function handleLogout() {
    const confirm = () => {
      logout.mutate({ eraseLocalData: true }, { onSettled: () => onClose() });
    };

    if (status.pending > 0) {
      showAlert(labels.settings.logoutUnsyncedTitle, labels.settings.logoutUnsyncedMessage, [
        { text: labels.common.cancel, style: "cancel" },
        { text: labels.settings.logoutErase, style: "destructive", onPress: confirm },
      ]);
      return;
    }
    confirm();
  }

  const usedMb = Math.round((usageQuery.data?.usedBytes ?? 0) / (1024 * 1024));
  const limitMb = Math.round((usageQuery.data?.limitBytes ?? 0) / (1024 * 1024));

  return (
    <BottomSheet visible={visible} onClose={onClose} title={labels.settings.title}>
      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>{labels.settings.account}</Text>
        <Text style={[styles.accountName, { color: theme.text }]}>{user?.displayName ?? "—"}</Text>
        <Text style={[styles.muted, { color: theme.textSecondary }]}>{user?.email ?? ""}</Text>
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>{labels.settings.theme}</Text>
        <SegmentedControl
          value={mode}
          onChange={(next) => {
            if (userId) void setThemeMode(userId, next);
          }}
          options={[
            { value: "system", label: labels.settings.themeSystem },
            { value: "light", label: labels.settings.themeLight },
            { value: "dark", label: labels.settings.themeDark },
          ]}
        />
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>{labels.sync.detailTitle}</Text>
        <View style={styles.row}>
          <Text style={[styles.muted, { color: theme.textSecondary }]}>{labels.sync.lastSync}</Text>
          <Text style={[styles.value, { color: theme.text }]} numberOfLines={1}>
            {status.lastSyncAt
              ? new Date(status.lastSyncAt).toLocaleString("fr-FR")
              : labels.sync.never}
          </Text>
        </View>
        <Text style={[styles.muted, { color: theme.textSecondary }]}>
          {labels.sync.pendingOperations} : {status.pending}
        </Text>
        {status.errors.map((error) => (
          <Text key={error.operationId} style={[styles.muted, { color: theme.textSecondary }]}>
            {error.reason}
          </Text>
        ))}
        <Button
          label={labels.sync.syncNow}
          variant="secondary"
          onPress={() => {
            void handleSyncNow();
          }}
          loading={syncing}
          disabled={network.online === false}
        />
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>{labels.settings.media}</Text>
        <View style={styles.row}>
          <Text style={[styles.muted, { color: theme.textSecondary, flex: 1 }]}>
            {labels.settings.favoriteGifsWifi}
          </Text>
          <Switch
            value={settingsQuery.data?.favoriteGifsOnWifi ?? true}
            onValueChange={(value) => {
              if (!userId) return;
              void getDatabase().then((db) =>
                new SettingsRepository(db).setFavoriteGifsOnWifi(userId, value)
              );
              void settingsQuery.refetch();
            }}
          />
        </View>
        <Text style={[styles.muted, { color: theme.textSecondary }]}>
          {labels.settings.cacheUsage(usedMb, limitMb || 150)}
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={labels.settings.logout}
        onPress={handleLogout}
        style={({ pressed }) => [
          styles.logout,
          { borderColor: theme.border },
          pressed && { opacity: 0.7 },
        ]}
      >
        <Ionicons name="log-out-outline" size={20} color={theme.text} />
        <Text style={[styles.logoutText, { color: theme.text }]}>
          {logout.isPending ? `${labels.settings.logout}…` : labels.settings.logout}
        </Text>
      </Pressable>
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
  accountName: {
    fontSize: FontSizes.md,
    fontWeight: 600,
  },
  muted: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
  },
  value: {
    fontSize: FontSizes.sm,
    fontWeight: 600,
    fontVariant: ["tabular-nums"],
    maxWidth: "60%",
    textAlign: "right",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  logout: {
    minHeight: MinTouchTarget,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.two,
    marginTop: Spacing.two,
  },
  logoutText: {
    fontSize: FontSizes.md,
    fontWeight: 600,
  },
});
