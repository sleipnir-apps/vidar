/**
 * Calendar arithmetic for the home screen. Months are 0-indexed like
 * `Date#getMonth`; days are keyed as `YYYY-MM-DD` in the device's local
 * timezone, which is also how sessions are grouped for display.
 */

export interface MonthRef {
  year: number;
  month: number;
}

export interface CalendarDay {
  /** `YYYY-MM-DD`, usable as a session lookup key. */
  key: string;
  day: number;
  inMonth: boolean;
}

export interface CalendarWeek {
  days: CalendarDay[];
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, "0");
}

export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function monthKey(month: MonthRef): string {
  return `${month.year}-${pad(month.month + 1)}`;
}

export function currentMonth(now: Date = new Date()): MonthRef {
  return { year: now.getFullYear(), month: now.getMonth() };
}

export function shiftMonth(month: MonthRef, delta: number): MonthRef {
  const shifted = new Date(month.year, month.month + delta, 1);
  return { year: shifted.getFullYear(), month: shifted.getMonth() };
}

/** First and last day keys of a month, for range queries. */
export function monthRange(month: MonthRef): { fromDay: string; toDay: string } {
  return {
    fromDay: `${month.year}-${pad(month.month + 1)}-01`,
    toDay: dayKey(new Date(month.year, month.month + 1, 0)),
  };
}

/**
 * Six Monday-first weeks covering the month, including the trailing days of
 * the previous month and the leading days of the next one.
 */
export function monthGrid(month: MonthRef): CalendarWeek[] {
  const first = new Date(month.year, month.month, 1);
  // getDay() is Sunday-first; shift so Monday is 0.
  const offset = (first.getDay() + 6) % 7;
  const start = new Date(month.year, month.month, 1 - offset);

  const weeks: CalendarWeek[] = [];
  for (let weekIndex = 0; weekIndex < 6; weekIndex += 1) {
    const days: CalendarDay[] = [];
    for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
      const date = new Date(
        start.getFullYear(),
        start.getMonth(),
        start.getDate() + weekIndex * 7 + dayIndex
      );
      days.push({
        key: dayKey(date),
        day: date.getDate(),
        inMonth: date.getMonth() === month.month && date.getFullYear() === month.year,
      });
    }
    weeks.push({ days });
  }
  return weeks;
}

/** True when both months designate the same calendar month. */
export function isSameMonth(a: MonthRef, b: MonthRef): boolean {
  return a.year === b.year && a.month === b.month;
}
