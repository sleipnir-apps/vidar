import { Pressable, StyleSheet, Text, View } from "react-native";

import { IconButton } from "@/components/ui/icon-button";
import { FontSizes, MinTouchTarget, Radius, Spacing } from "@/constants/theme";
import { currentMonth, dayKey, monthGrid, shiftMonth, type MonthRef } from "@/domain/calendar";
import { useTheme } from "@/hooks/use-theme";
import { labels } from "@/i18n/labels.fr";

interface MonthCalendarProps {
  month: MonthRef;
  counts: Record<string, number>;
  onChangeMonth: (month: MonthRef) => void;
  onSelectDay: (day: string) => void;
}

/** Monday-first month grid, with a dot on days that have finished sessions. */
export function MonthCalendar({ month, counts, onChangeMonth, onSelectDay }: MonthCalendarProps) {
  const theme = useTheme();
  const weeks = monthGrid(month);
  const today = dayKey(new Date());
  const canGoNext =
    month.year < currentMonth().year ||
    (month.year === currentMonth().year && month.month < currentMonth().month);

  return (
    <View style={[styles.container, { backgroundColor: theme.surface }]}>
      <View style={styles.header}>
        <IconButton
          icon="chevron-back"
          accessibilityLabel={labels.home.calendarPrevious}
          onPress={() => onChangeMonth(shiftMonth(month, -1))}
        />
        <Text style={[styles.title, { color: theme.text }]}>
          {labels.home.calendarMonths[month.month]} {month.year}
        </Text>
        <IconButton
          icon="chevron-forward"
          accessibilityLabel={labels.home.calendarNext}
          disabled={!canGoNext}
          onPress={() => onChangeMonth(shiftMonth(month, 1))}
        />
      </View>

      <View style={styles.week}>
        {labels.home.calendarWeekdays.map((weekday, index) => (
          <Text
            key={`${weekday}-${index}`}
            style={[styles.weekday, { color: theme.textSecondary }]}
          >
            {weekday}
          </Text>
        ))}
      </View>

      {weeks.map((week, weekIndex) => (
        <View key={weekIndex} style={styles.week}>
          {week.days.map((day) => {
            const count = counts[day.key] ?? 0;
            const isToday = day.key === today;
            return (
              <Pressable
                key={day.key}
                accessibilityRole="button"
                accessibilityLabel={labels.home.calendarDayAccessibility(day.key, count)}
                onPress={() => onSelectDay(day.key)}
                style={styles.day}
              >
                <View
                  style={[
                    styles.dayInner,
                    isToday && { borderColor: theme.border, borderWidth: 1 },
                  ]}
                >
                  <Text
                    style={[
                      styles.dayNumber,
                      { color: day.inMonth ? theme.text : theme.textSecondary },
                      !day.inMonth && { opacity: 0.4 },
                      isToday && { fontWeight: 700 },
                    ]}
                  >
                    {day.day}
                  </Text>
                  <View
                    style={[
                      styles.dot,
                      { backgroundColor: count > 0 ? theme.textSecondary : "transparent" },
                    ]}
                  />
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: Radius.lg,
    padding: Spacing.two,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: {
    fontSize: FontSizes.md,
    fontWeight: 700,
    fontVariant: ["tabular-nums"],
  },
  week: {
    flexDirection: "row",
    alignItems: "center",
  },
  weekday: {
    flex: 1,
    textAlign: "center",
    fontSize: FontSizes.xs,
    fontWeight: 700,
    paddingVertical: Spacing.one,
  },
  day: {
    flex: 1,
    minHeight: MinTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  dayInner: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
  },
  dayNumber: {
    fontSize: FontSizes.sm,
    fontVariant: ["tabular-nums"],
  },
  dot: {
    position: "absolute",
    bottom: 3,
    width: 4,
    height: 4,
    borderRadius: 2,
  },
});
