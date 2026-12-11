import * as Haptics from "expo-haptics";
import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { useEffect, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View } from "react-native";

import { FontSizes, MinTouchTarget, Radius, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

import { formatClock } from "./session-values";

interface RestTimerProps {
  endsAt: string;
  durationSec: number | null;
  onSkip: () => void;
}

function remainingLabel(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  if (seconds < 60) return labels.session.restAccessibilitySeconds(seconds);
  const minutes = Math.floor(seconds / 60);
  return labels.session.restAccessibilityLong(minutes, seconds % 60);
}

/**
 * Rest countdown. Only this component ticks (every 500 ms); the rest of the
 * live screen never re-renders because of the clock.
 */
export function RestTimer({ endsAt, durationSec, onSkip }: RestTimerProps) {
  const theme = useTheme();
  // Metro resolves static audio assets through require.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const player = useAudioPlayer(require("../../assets/sounds/rest-end.wav"));
  const [now, setNow] = useState(() => Date.now());
  const expired = useRef(Date.parse(endsAt) <= Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 500);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") setNow(Date.now());
    });
    void setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
    return () => {
      clearInterval(interval);
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    expired.current = Date.parse(endsAt) <= Date.now();
    setNow(Date.now());
  }, [endsAt]);

  const remaining = Math.max(0, Date.parse(endsAt) - now);
  const totalMs = Math.max(1, (durationSec ?? 0) * 1000);
  const progress = Math.min(1, Math.max(0, 1 - remaining / totalMs));

  useEffect(() => {
    if (remaining > 0 || expired.current) return;
    expired.current = true;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    void player
      .seekTo(0)
      .then(() => player.play())
      .catch(() => undefined);
  }, [remaining, player]);

  if (remaining <= 0) return null;
  const urgent = remaining <= 10_000;

  return (
    <View style={styles.container} accessibilityLiveRegion="polite">
      <View style={styles.row}>
        <Text
          accessibilityLabel={remainingLabel(remaining)}
          style={[styles.time, { color: urgent ? theme.danger : theme.text }]}
        >
          {formatClock(Math.ceil(remaining / 1000))}
        </Text>
        <View style={[styles.track, { backgroundColor: theme.surfacePressed }]}>
          <View
            style={[styles.fill, { backgroundColor: theme.inverted, width: `${progress * 100}%` }]}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={labels.session.restSkip}
          onPress={onSkip}
          style={({ pressed }) => [styles.skip, pressed && { opacity: 0.6 }]}
        >
          <Text style={[styles.skipLabel, { color: theme.text }]}>{labels.session.restSkip}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingVertical: Spacing.one,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
  },
  time: {
    minWidth: 64,
    fontSize: FontSizes.lg,
    fontWeight: 700,
    fontVariant: ["tabular-nums"],
    includeFontPadding: false,
  },
  skip: {
    minHeight: MinTouchTarget,
    minWidth: MinTouchTarget,
    borderRadius: Radius.sm,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: Spacing.two,
  },
  skipLabel: {
    fontSize: FontSizes.sm,
    fontWeight: 700,
  },
  track: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    overflow: "hidden",
  },
  fill: {
    height: 3,
  },
});
