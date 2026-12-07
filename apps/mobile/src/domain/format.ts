/** Shared, locale-aware formatting used outside labels (values, not sentences). */

import { dayKey } from "./calendar";

/** "45 min", "1 h 05", "2 h". Used for estimates and performed durations. */
export function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "—";
  const totalMinutes = Math.max(0, Math.round(seconds / 60));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours} h` : `${hours} h ${String(minutes).padStart(2, "0")}`;
}

export function formatRest(seconds: number): string {
  if (seconds === 0) return "0 s";
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}

/** Signed load: assistance is negative by convention. */
export function formatWeight(weightKg: number | null): string {
  if (weightKg === null) return "—";
  const sign = weightKg > 0 ? "" : weightKg < 0 ? "−" : "";
  return `${sign}${Math.abs(weightKg)} kg`;
}

export function formatDistance(distanceM: number | null): string {
  if (distanceM === null) return "—";
  if (distanceM >= 1000) {
    const km = distanceM / 1000;
    return `${Number.isInteger(km) ? km : km.toFixed(1)} km`;
  }
  return `${Math.round(distanceM)} m`;
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function formatDay(iso: string): string {
  return dayKey(new Date(iso));
}

/** French day label for a local `YYYY-MM-DD` key, e.g. "lundi 8 décembre". */
export function formatDayLabel(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  const local = new Date(year, (month ?? 1) - 1, date ?? 1, 12);
  return new Intl.DateTimeFormat("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(local);
}

/** Parse a numeric input, returning null when empty or invalid. */
export function parseNumberInput(value: string): number | null {
  const normalized = value.replace(",", ".").replace(/[^\d.-]/g, "");
  if (normalized.trim().length === 0) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}
