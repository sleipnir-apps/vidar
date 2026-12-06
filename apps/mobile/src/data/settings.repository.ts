import type { UserSettingsDto } from "@template/contracts";

import { newId, nowIso } from "@/db/rows";
import type { SqlDatabase } from "@/db/sql-database";
import { enqueueOperation } from "@/sync/operation-writer";

export type ThemeMode = "system" | "light" | "dark";

export interface LocalSettings {
  themeMode: ThemeMode;
  mediaBudgetMb: number;
  favoriteGifsOnWifi: boolean;
}

interface SettingsRow {
  id: string;
  theme_mode: ThemeMode;
  media_budget_mb: number;
  created_at: string;
}

const DEFAULT_MEDIA_BUDGET_MB = 150;

export class SettingsRepository {
  constructor(private readonly db: SqlDatabase) {}

  async get(userId: string): Promise<LocalSettings> {
    const row = await this.db.getFirstAsync<SettingsRow>(
      "SELECT id, theme_mode, media_budget_mb, created_at FROM user_settings WHERE user_id = ?",
      [userId]
    );
    const gifs = await this.db.getFirstAsync<{ value: string }>(
      "SELECT value FROM app_settings WHERE user_id = ? AND key = 'favoriteGifsOnWifi'",
      [userId]
    );
    return {
      themeMode: row?.theme_mode ?? "system",
      mediaBudgetMb: row?.media_budget_mb ?? DEFAULT_MEDIA_BUDGET_MB,
      favoriteGifsOnWifi: gifs?.value !== "false",
    };
  }

  async setThemeMode(userId: string, themeMode: ThemeMode): Promise<void> {
    await this.writeSettings(userId, { themeMode });
  }

  async setMediaBudgetMb(userId: string, mediaBudgetMb: number): Promise<void> {
    await this.writeSettings(userId, { mediaBudgetMb });
  }

  async setFavoriteGifsOnWifi(userId: string, enabled: boolean): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO app_settings (user_id, key, value) VALUES (?, 'favoriteGifsOnWifi', ?)
       ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`,
      [userId, String(enabled)]
    );
  }

  /** Stable per-installation identifier sent with every push batch. */
  async getClientId(userId: string): Promise<string> {
    const row = await this.db.getFirstAsync<{ value: string }>(
      "SELECT value FROM app_settings WHERE user_id = ? AND key = 'clientId'",
      [userId]
    );
    if (row) return row.value;
    const clientId = newId();
    await this.db.runAsync(
      "INSERT INTO app_settings (user_id, key, value) VALUES (?, 'clientId', ?)",
      [userId, clientId]
    );
    return clientId;
  }

  async getAppSetting(userId: string, key: string): Promise<string | null> {
    const row = await this.db.getFirstAsync<{ value: string }>(
      "SELECT value FROM app_settings WHERE user_id = ? AND key = ?",
      [userId, key]
    );
    return row?.value ?? null;
  }

  async setAppSetting(userId: string, key: string, value: string): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO app_settings (user_id, key, value) VALUES (?, ?, ?)
       ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value`,
      [userId, key, value]
    );
  }

  async applyPull(
    userId: string,
    settings: UserSettingsDto,
    serverUpdatedAt: string,
    deletedAt: string | null
  ): Promise<void> {
    // Settings are unique per user: the server may know an id this device has
    // never seen. Keep only the server's row so the UNIQUE(user_id) holds.
    await this.db.runAsync("DELETE FROM user_settings WHERE user_id = ? AND id != ?", [
      userId,
      settings.id,
    ]);
    await this.db.runAsync(
      `INSERT INTO user_settings
        (id, user_id, theme_mode, media_budget_mb, created_at, updated_at, deleted_at,
         sync_state, sync_error, synced_at, server_updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'synced', NULL, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         theme_mode = excluded.theme_mode,
         media_budget_mb = excluded.media_budget_mb,
         updated_at = excluded.updated_at,
         deleted_at = excluded.deleted_at,
         sync_state = 'synced',
         sync_error = NULL,
         synced_at = excluded.synced_at,
         server_updated_at = excluded.server_updated_at`,
      [
        settings.id,
        userId,
        settings.themeMode,
        settings.mediaBudgetMb,
        settings.createdAt,
        settings.updatedAt,
        deletedAt,
        nowIso(),
        serverUpdatedAt,
      ]
    );
  }

  private async writeSettings(
    userId: string,
    patch: { themeMode?: ThemeMode; mediaBudgetMb?: number }
  ): Promise<void> {
    const existing = await this.db.getFirstAsync<SettingsRow>(
      "SELECT id, theme_mode, media_budget_mb, created_at FROM user_settings WHERE user_id = ?",
      [userId]
    );
    const timestamp = nowIso();
    const id = existing?.id ?? newId();
    const createdAt = existing?.created_at ?? timestamp;
    const themeMode = patch.themeMode ?? existing?.theme_mode ?? "system";
    const mediaBudgetMb =
      patch.mediaBudgetMb ?? existing?.media_budget_mb ?? DEFAULT_MEDIA_BUDGET_MB;

    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `INSERT INTO user_settings
          (id, user_id, theme_mode, media_budget_mb, created_at, updated_at, deleted_at,
           sync_state, sync_error)
         VALUES (?, ?, ?, ?, ?, ?, NULL, 'pending', NULL)
         ON CONFLICT(id) DO UPDATE SET
           theme_mode = excluded.theme_mode,
           media_budget_mb = excluded.media_budget_mb,
           updated_at = excluded.updated_at,
           sync_state = 'pending',
           sync_error = NULL`,
        [id, userId, themeMode, mediaBudgetMb, createdAt, timestamp]
      );
      await enqueueOperation(this.db, {
        userId,
        entityType: "settings",
        entityId: id,
        action: existing ? "update" : "create",
        payload: { themeMode, mediaBudgetMb, createdAt },
        updatedAt: timestamp,
      });
    });
  }
}
