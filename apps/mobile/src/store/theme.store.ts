import { useSyncExternalStore } from "react";

import { SettingsRepository, type ThemeMode } from "@/data/settings.repository";
import { getDatabase } from "@/db/database";

let mode: ThemeMode = "system";
const listeners = new Set<() => void>();

function emit(next: ThemeMode): void {
  mode = next;
  for (const listener of listeners) listener();
}

export async function loadThemeMode(userId: string): Promise<ThemeMode> {
  const db = await getDatabase();
  const settings = await new SettingsRepository(db).get(userId);
  emit(settings.themeMode);
  return settings.themeMode;
}

/** Persists the choice locally and queues the synced settings update. */
export async function setThemeMode(userId: string, next: ThemeMode): Promise<void> {
  emit(next);
  const db = await getDatabase();
  await new SettingsRepository(db).setThemeMode(userId, next);
}

export function useThemeMode(): ThemeMode {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => mode,
    () => mode
  );
}
