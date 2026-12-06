import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { BottomSheet } from "@/components/ui/bottom-sheet";
import { Button } from "@/components/ui/button";
import { NumericField } from "@/components/ui/numeric-field";
import { Pill } from "@/components/ui/pill";
import { FontSizes, Spacing } from "@/constants/theme";
import { REST_PRESETS_SEC } from "@/domain/template";
import { formatRest } from "@/domain/format";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

interface RestPickerSheetProps {
  visible: boolean;
  onClose: () => void;
  value: number | null;
  onSelect: (seconds: number | null) => void;
  /** Offer "use the exercise default" (stores null). */
  allowDefault?: boolean;
  defaultLabel?: string;
  title?: string;
}

/** Presets, free entry and zero rest for a set or an exercise default. */
export function RestPickerSheet({
  visible,
  onClose,
  value,
  onSelect,
  allowDefault = false,
  defaultLabel,
  title = labels.templateEditor.restSheetTitle,
}: RestPickerSheetProps) {
  const theme = useTheme();
  const [custom, setCustom] = useState<number | null>(null);

  function choose(seconds: number | null) {
    onSelect(seconds);
    onClose();
  }

  return (
    <BottomSheet visible={visible} onClose={onClose} title={title}>
      <View style={styles.pills}>
        {allowDefault ? (
          <Pill
            label={`${labels.templateEditor.restDefault} (${defaultLabel ?? "—"})`}
            selected={value === null}
            onPress={() => choose(null)}
          />
        ) : null}
        <Pill
          label={labels.templateEditor.restDisabled}
          selected={value === 0}
          onPress={() => choose(0)}
        />
        {REST_PRESETS_SEC.map((seconds) => (
          <Pill
            key={seconds}
            label={formatRest(seconds)}
            selected={value === seconds}
            onPress={() => choose(seconds)}
          />
        ))}
      </View>

      <Text style={[styles.hint, { color: theme.textSecondary }]}>
        {labels.templateEditor.restFree}
      </Text>
      <View style={styles.customRow}>
        <View style={styles.customField}>
          <NumericField
            label={labels.templateEditor.restSeconds}
            value={custom}
            onChange={setCustom}
            placeholder="75"
          />
        </View>
        <Button
          label={labels.common.validate}
          variant="secondary"
          disabled={custom === null || custom < 0}
          onPress={() => choose(custom === null ? null : Math.round(custom))}
        />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  pills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  hint: {
    fontSize: FontSizes.sm,
    fontWeight: 600,
  },
  customRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: Spacing.two,
  },
  customField: {
    flex: 1,
  },
});
