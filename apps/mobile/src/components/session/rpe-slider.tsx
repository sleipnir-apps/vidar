import { useMemo, useRef, useState } from "react";
import {
  PanResponder,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type GestureResponderEvent,
} from "react-native";

import { FontSizes, MinTouchTarget, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

interface RpeSliderProps {
  value: number | null;
  onChange: (value: number | null) => void;
}

const MIN = 1;
const MAX = 10;
const KNOB = 24;

function clamp(value: number): number {
  return Math.min(MAX, Math.max(MIN, value));
}

/**
 * RPE from 1 to 10 on a custom slider (no native module, so it works in Expo
 * Go). Tapping or dragging sets the value; the current value is spelled out.
 */
export function RpeSlider({ value, onChange }: RpeSliderProps) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);

  function valueAt(event: GestureResponderEvent): number {
    const usable = Math.max(1, widthRef.current - KNOB);
    const x = event.nativeEvent.locationX - KNOB / 2;
    return clamp(Math.round(MIN + (Math.min(usable, Math.max(0, x)) / usable) * (MAX - MIN)));
  }

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => onChange(valueAt(event)),
        onPanResponderMove: (event) => onChange(valueAt(event)),
      }),
    [onChange]
  );

  const fraction = value === null ? 0 : (value - MIN) / (MAX - MIN);
  const hint = value === null ? labels.session.rpeNone : labels.session.rpeHints[value - 1];

  function onLayout(event: LayoutChangeEvent) {
    const next = event.nativeEvent.layout.width;
    widthRef.current = next;
    setWidth(next);
  }

  function step(direction: 1 | -1) {
    const base = value ?? (direction > 0 ? MIN - 1 : MAX + 1);
    onChange(clamp(base + direction));
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={[styles.label, { color: theme.textSecondary }]}>
          {labels.session.ratingRpe}
          {value === null ? "" : ` ${value}`}
        </Text>
        <Text style={[styles.hint, { color: theme.textSecondary }]} numberOfLines={2}>
          {hint}
        </Text>
      </View>

      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={labels.session.ratingRpe}
        accessibilityValue={{ min: MIN, max: MAX, now: value ?? MIN, text: hint }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "increment") step(1);
          if (event.nativeEvent.actionName === "decrement") step(-1);
        }}
        onLayout={onLayout}
        style={styles.touchArea}
        {...responder.panHandlers}
      >
        <View style={[styles.track, { backgroundColor: theme.surfacePressed }]}>
          <View
            style={[styles.fill, { backgroundColor: theme.inverted, width: `${fraction * 100}%` }]}
          />
          {Array.from({ length: MAX - MIN + 1 }, (_unused, index) => (
            <View
              key={index}
              style={[
                styles.tick,
                {
                  backgroundColor: theme.border,
                  left: `${(index / (MAX - MIN)) * 100}%`,
                },
              ]}
            />
          ))}
        </View>
        <View
          pointerEvents="none"
          style={[
            styles.knob,
            {
              backgroundColor: value === null ? theme.textSecondary : theme.inverted,
              borderColor: theme.background,
              left: fraction * Math.max(0, width - KNOB),
            },
          ]}
        />
      </View>

      <View style={styles.ticks}>
        <Text style={[styles.tickLabel, { color: theme.textSecondary }]}>{MIN}</Text>
        <Text style={[styles.tickLabel, { color: theme.textSecondary }]}>{MAX}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.one,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  label: {
    fontSize: FontSizes.xs,
    fontWeight: 600,
  },
  hint: {
    flex: 1,
    textAlign: "right",
    fontSize: FontSizes.xs,
  },
  touchArea: {
    minHeight: MinTouchTarget,
    justifyContent: "center",
  },
  track: {
    height: 4,
    borderRadius: 2,
  },
  fill: {
    height: 4,
    borderRadius: 2,
  },
  tick: {
    position: "absolute",
    top: -2,
    width: 1,
    height: 8,
  },
  knob: {
    position: "absolute",
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    borderWidth: 3,
  },
  ticks: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: -Spacing.one,
  },
  tickLabel: {
    fontSize: FontSizes.xs,
    fontVariant: ["tabular-nums"],
  },
});
