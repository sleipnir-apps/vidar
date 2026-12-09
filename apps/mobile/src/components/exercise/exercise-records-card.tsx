import type { TrackingType } from "@template/contracts";
import { StyleSheet, Text, View } from "react-native";

import { Card } from "@/components/ui/card";
import { FontSizes, Spacing } from "@/constants/theme";
import type { BestSet, ExerciseRecords } from "@/domain/session-records";
import { formatDistance, formatRest, formatWeight } from "@/domain/format";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

interface ExerciseRecordsCardProps {
  records: ExerciseRecords;
  trackingType: TrackingType;
  variantLabels: Map<string, string>;
}

/** Records block, split by variant when one was recorded. */
export function ExerciseRecordsCard({
  records,
  trackingType,
  variantLabels,
}: ExerciseRecordsCardProps) {
  const theme = useTheme();
  const variants = Object.entries(records.byVariant);
  return (
    <Card style={styles.records}>
      <Text style={[styles.recordsTitle, { color: theme.text }]}>
        {labels.history.recordsTitle}
      </Text>
      <RecordLines records={records} trackingType={trackingType} />
      <Text style={[styles.recordsHint, { color: theme.textSecondary }]}>
        {labels.history.recordsByVariant}
      </Text>
      {variants.map(([variantId, variantRecords]) => (
        <View key={variantId} style={[styles.variantRecords, { borderColor: theme.border }]}>
          <Text style={[styles.variantName, { color: theme.textSecondary }]}>
            {variantLabels.get(variantId) ?? variantId}
          </Text>
          <RecordLines records={variantRecords} trackingType={trackingType} />
        </View>
      ))}
    </Card>
  );
}

function RecordLines({
  records,
  trackingType,
}: {
  records: ExerciseRecords;
  trackingType: TrackingType;
}) {
  const theme = useTheme();
  const lines: string[] = [];
  if (records.maxWeightKg) {
    lines.push(labels.history.recordWeight(formatWeight(records.maxWeightKg.value)));
  }
  if (records.bestOneRm) {
    lines.push(labels.history.recordOneRm(formatWeight(records.bestOneRm.value)));
  }
  if (records.maxReps) {
    lines.push(labels.history.recordReps(records.maxReps.value));
  }
  if (records.maxSessionVolume) {
    lines.push(
      labels.history.recordVolume(
        labels.history.volumeKg(
          records.maxSessionVolume.value.toLocaleString("fr-FR", {
            maximumFractionDigits: 1,
          })
        )
      )
    );
  }
  if (records.maxDurationSec) {
    lines.push(labels.history.recordDuration(formatRest(records.maxDurationSec.value)));
  }
  if (records.maxDistanceM) {
    lines.push(labels.history.recordDistance(formatDistance(records.maxDistanceM.value)));
  }
  if (trackingType === "weight_reps") {
    for (const entry of records.maxRepsAtWeight.slice(0, 3)) {
      lines.push(labels.history.repsAtWeight(entry.value, formatWeight(entry.weightKg)));
    }
  }
  return (
    <View style={styles.recordLines}>
      {lines.map((line) => (
        <Text key={line} style={[styles.recordLine, { color: theme.text }]}>
          {line}
        </Text>
      ))}
    </View>
  );
}

/** Compact best-set sentence used by exercise history rows. */
export function bestSetLabel(best: BestSet | null, trackingType: TrackingType): string {
  if (!best) return labels.history.noBestSet;
  switch (trackingType) {
    case "weight_reps":
      return `${formatWeight(best.weightKg)} × ${best.reps ?? "—"}`;
    case "bodyweight_reps":
    case "reps":
      return `${best.reps ?? 0} reps`;
    case "duration":
      return formatRest(best.durationSec ?? 0);
    case "distance":
      return formatDistance(best.distanceM);
  }
}

const styles = StyleSheet.create({
  records: {
    gap: Spacing.two,
  },
  recordsTitle: {
    fontSize: FontSizes.md,
    fontWeight: 700,
  },
  recordsHint: {
    fontSize: FontSizes.xs,
    lineHeight: 16,
  },
  recordLines: {
    gap: 2,
  },
  recordLine: {
    fontSize: FontSizes.sm,
    fontVariant: ["tabular-nums"],
  },
  variantRecords: {
    gap: Spacing.one,
    paddingTop: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  variantName: {
    fontSize: FontSizes.xs,
    fontWeight: 700,
  },
});
