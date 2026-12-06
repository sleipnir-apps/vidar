import type { SqlDatabase } from "@/db/sql-database";

export interface SyncStateRow {
  user_id: string;
  cursor: string | null;
  last_sync_at: string | null;
  last_error: string | null;
  catalog_total: number | null;
  catalog_page: number;
  catalog_synced_at: string | null;
}

export class SyncStateRepository {
  constructor(private readonly db: SqlDatabase) {}

  async get(userId: string): Promise<SyncStateRow> {
    await this.db.runAsync(
      `INSERT OR IGNORE INTO sync_state (user_id, catalog_page) VALUES (?, 1)`,
      [userId]
    );
    const row = await this.db.getFirstAsync<SyncStateRow>(
      "SELECT * FROM sync_state WHERE user_id = ?",
      [userId]
    );
    if (!row) throw new Error("Sync state is not readable.");
    return row;
  }

  /** Must run inside the same transaction as the page it acknowledges. */
  async setCursor(userId: string, cursor: string): Promise<void> {
    await this.db.runAsync("UPDATE sync_state SET cursor = ? WHERE user_id = ?", [cursor, userId]);
  }

  async markSuccess(userId: string): Promise<void> {
    await this.db.runAsync(
      "UPDATE sync_state SET last_sync_at = ?, last_error = NULL WHERE user_id = ?",
      [new Date().toISOString(), userId]
    );
  }

  async markError(userId: string, error: string): Promise<void> {
    await this.db.runAsync("UPDATE sync_state SET last_error = ? WHERE user_id = ?", [
      error,
      userId,
    ]);
  }

  async recordCatalogPage(userId: string, total: number, nextPage: number): Promise<void> {
    await this.db.runAsync(
      "UPDATE sync_state SET catalog_total = ?, catalog_page = ? WHERE user_id = ?",
      [total, nextPage, userId]
    );
  }

  async markCatalogComplete(userId: string): Promise<void> {
    await this.db.runAsync(
      `UPDATE sync_state
        SET catalog_page = 1, catalog_synced_at = ?
        WHERE user_id = ?`,
      [new Date().toISOString(), userId]
    );
  }
}
