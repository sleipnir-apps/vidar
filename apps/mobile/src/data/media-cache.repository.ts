import { nowIso } from "@/db/rows";
import type { SqlDatabase } from "@/db/sql-database";

export type MediaKind = "image" | "gif";

export interface MediaCacheRow {
  id: string;
  user_id: string;
  exercise_id: string;
  remote_path: string;
  kind: MediaKind;
  local_uri: string | null;
  size_bytes: number;
  status: "pending" | "ready" | "error";
  pinned: number;
  last_used_at: string;
  downloaded_at: string | null;
}

function hash(value: string): string {
  let result = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 0x01000193);
  }
  return (result >>> 0).toString(16).padStart(8, "0");
}

export function mediaCacheId(remotePath: string): string {
  return hash(remotePath);
}

export class MediaCacheRepository {
  constructor(private readonly db: SqlDatabase) {}

  async find(userId: string, remotePath: string): Promise<MediaCacheRow | null> {
    return this.db.getFirstAsync<MediaCacheRow>(
      "SELECT * FROM media_cache WHERE user_id = ? AND remote_path = ?",
      [userId, remotePath]
    );
  }

  async list(userId: string): Promise<MediaCacheRow[]> {
    return this.db.getAllAsync<MediaCacheRow>(
      "SELECT * FROM media_cache WHERE user_id = ? ORDER BY last_used_at DESC",
      [userId]
    );
  }

  async registerPending(
    userId: string,
    exerciseId: string,
    remotePath: string,
    kind: MediaKind
  ): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO media_cache
        (id, user_id, exercise_id, remote_path, kind, local_uri, size_bytes, status,
         pinned, last_used_at, downloaded_at)
       VALUES (?, ?, ?, ?, ?, NULL, 0, 'pending', 0, ?, NULL)
       ON CONFLICT(id) DO UPDATE SET
         status = CASE WHEN media_cache.status = 'ready' THEN 'ready' ELSE 'pending' END,
         last_used_at = excluded.last_used_at`,
      [mediaCacheId(remotePath), userId, exerciseId, remotePath, kind, nowIso()]
    );
  }

  async markReady(id: string, localUri: string, sizeBytes: number): Promise<void> {
    const timestamp = nowIso();
    await this.db.runAsync(
      `UPDATE media_cache
        SET local_uri = ?, size_bytes = ?, status = 'ready',
            last_used_at = ?, downloaded_at = ?
        WHERE id = ?`,
      [localUri, sizeBytes, timestamp, timestamp, id]
    );
  }

  async markError(id: string): Promise<void> {
    await this.db.runAsync(
      "UPDATE media_cache SET status = 'error', local_uri = NULL WHERE id = ?",
      [id]
    );
  }

  async touch(id: string): Promise<void> {
    await this.db.runAsync("UPDATE media_cache SET last_used_at = ? WHERE id = ?", [nowIso(), id]);
  }

  async setPins(userId: string, exerciseIds: string[]): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync("UPDATE media_cache SET pinned = 0 WHERE user_id = ?", [userId]);
      for (const exerciseId of exerciseIds) {
        await this.db.runAsync(
          "UPDATE media_cache SET pinned = 1 WHERE user_id = ? AND exercise_id = ?",
          [userId, exerciseId]
        );
      }
    });
  }

  async totalSize(userId: string): Promise<number> {
    const row = await this.db.getFirstAsync<{ total: number | null }>(
      "SELECT SUM(size_bytes) AS total FROM media_cache WHERE user_id = ?",
      [userId]
    );
    return row?.total ?? 0;
  }

  /** Exercise ids whose cached media must survive eviction. */
  async pinnedExerciseIds(userId: string): Promise<string[]> {
    const rows = await this.db.getAllAsync<{ exercise_id: string }>(
      "SELECT DISTINCT exercise_id FROM media_cache WHERE user_id = ? AND pinned = 1",
      [userId]
    );
    return rows.map((row) => row.exercise_id);
  }

  /** Unpinned entries, least recently used first. */
  async evictionCandidates(userId: string): Promise<MediaCacheRow[]> {
    return this.db.getAllAsync<MediaCacheRow>(
      `SELECT * FROM media_cache
        WHERE user_id = ? AND pinned = 0
        ORDER BY last_used_at ASC`,
      [userId]
    );
  }

  async remove(id: string): Promise<void> {
    await this.db.runAsync("DELETE FROM media_cache WHERE id = ?", [id]);
  }
}
