import { Ionicons } from "@expo/vector-icons";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import { getDatabase } from "@/db/database";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";
import { useSession } from "@/store/session.store";
import { useSyncStatus } from "@/store/sync-status.store";
import { syncNow } from "@/sync/sync-scheduler";
import { SyncQueueRepository } from "@/sync/sync-queue.repository";

function formatDate(value: string | null): string {
  if (!value) return labels.sync.never;
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(value));
  } catch {
    return value;
  }
}

/**
 * The single discreet sync indicator. States are told apart by their icon and
 * label, never by colour. Tapping opens the detail sheet.
 */
export function SyncIndicator() {
  const status = useSyncStatus();
  const theme = useTheme();
  const [open, setOpen] = useState(false);

  const icon =
    status.phase === "syncing"
      ? "sync-outline"
      : status.phase === "offline"
        ? "cloud-offline-outline"
        : status.phase === "error"
          ? "alert-circle-outline"
          : status.pending > 0
            ? "cloud-upload-outline"
            : "checkmark-circle-outline";
  const text =
    status.phase === "syncing"
      ? labels.sync.syncing
      : status.phase === "offline"
        ? labels.sync.offline
        : status.phase === "error"
          ? labels.sync.error
          : status.pending > 0
            ? labels.sync.pending(status.pending)
            : labels.sync.synced;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={text}
        hitSlop={8}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.indicator, pressed && { opacity: 0.6 }]}
      >
        <Ionicons name={icon} size={18} color={theme.textSecondary} />
        <Text style={[styles.indicatorText, { color: theme.textSecondary }]}>{text}</Text>
      </Pressable>
      <SyncDetailSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function SyncDetailSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const status = useSyncStatus();
  const theme = useTheme();
  const queryClient = useQueryClient();
  const { user } = useSession();
  const userId = user?.id ?? "";
  const [running, setRunning] = useState(false);

  const pendingQuery = useQuery({
    queryKey: ["sync-pending", userId, status.pending],
    enabled: Boolean(userId),
    queryFn: async () => {
      const db = await getDatabase();
      return new SyncQueueRepository(db).listPending(userId);
    },
  });

  async function handleSyncNow() {
    if (!userId) return;
    setRunning(true);
    try {
      const db = await getDatabase();
      await syncNow(db, userId);
      await queryClient.invalidateQueries({ queryKey: ["exercises", userId] });
      await queryClient.invalidateQueries({ queryKey: ["exercise", userId] });
      await pendingQuery.refetch();
    } finally {
      setRunning(false);
    }
  }

  return (
    <BottomSheet visible={visible} onClose={onClose} title={labels.sync.detailTitle}>
      <View style={styles.row}>
        <Text style={[styles.rowLabel, { color: theme.textSecondary }]}>
          {labels.sync.lastSync}
        </Text>
        <Text style={[styles.rowValue, { color: theme.text }]}>
          {formatDate(status.lastSyncAt)}
        </Text>
      </View>

      {status.phase === "offline" ? (
        <Text style={[styles.hint, { color: theme.textSecondary }]}>{labels.sync.offlineHint}</Text>
      ) : null}

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          {labels.sync.pendingOperations} ({status.pending})
        </Text>
        {(pendingQuery.data ?? []).length === 0 ? (
          <Text style={[styles.hint, { color: theme.textSecondary }]}>{labels.sync.noPending}</Text>
        ) : (
          (pendingQuery.data ?? []).map((operation) => (
            <Text
              key={operation.operation_id}
              style={[styles.operation, { color: theme.textSecondary }]}
            >
              {labels.sync.action[operation.action]} · {labels.sync.entity[operation.entity_type]}
            </Text>
          ))
        )}
      </View>

      <View style={styles.section}>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>{labels.sync.errors}</Text>
        {status.errors.length === 0 ? (
          <Text style={[styles.hint, { color: theme.textSecondary }]}>{labels.sync.noErrors}</Text>
        ) : (
          status.errors.map((error) => (
            <View key={error.operationId} style={styles.errorRow}>
              <Text style={[styles.errorTitle, { color: theme.text }]}>
                {labels.sync.action[error.action]} · {labels.sync.entity[error.entityType]}
              </Text>
              <Text style={[styles.hint, { color: theme.textSecondary }]}>{error.reason}</Text>
            </View>
          ))
        )}
      </View>

      <Button
        label={labels.sync.retry}
        onPress={() => {
          void handleSyncNow();
        }}
        loading={running}
        disabled={status.phase === "offline"}
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  indicator: {
    minHeight: MinTouchTarget,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.one,
  },
  indicatorText: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: Spacing.two,
  },
  rowLabel: {
    fontSize: FontSizes.sm,
  },
  rowValue: {
    fontSize: FontSizes.sm,
    fontWeight: 600,
    fontVariant: ["tabular-nums"],
  },
  hint: {
    fontSize: FontSizes.sm,
    lineHeight: 20,
  },
  section: {
    gap: Spacing.two,
  },
  sectionTitle: {
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
  operation: {
    fontSize: FontSizes.sm,
  },
  errorRow: {
    gap: 2,
  },
  errorTitle: {
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
});
