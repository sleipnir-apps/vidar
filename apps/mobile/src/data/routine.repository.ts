import type { RoutineDto } from "@template/contracts";

import type { SqlDatabase } from "@/db/sql-database";

export interface LocalRoutine {
  id: string;
  name: string;
  status: "active" | "archived";
  templateIds: string[];
  nextIndex: number;
  updatedAt: string;
}

interface RoutineRow {
  id: string;
  name: string;
  status: "active" | "archived";
  data: string;
  updated_at: string;
}

export class RoutineRepository {
  constructor(private readonly db: SqlDatabase) {}

  async list(userId: string): Promise<LocalRoutine[]> {
    const rows = await this.db.getAllAsync<RoutineRow>(
      `SELECT id, name, status, data, updated_at FROM routines
        WHERE user_id = ? AND deleted_at IS NULL ORDER BY name COLLATE NOCASE`,
      [userId]
    );
    return rows.map((row) => {
      const data = JSON.parse(row.data) as { templateIds?: string[]; nextIndex?: number };
      return {
        id: row.id,
        name: row.name,
        status: row.status,
        templateIds: data.templateIds ?? [],
        nextIndex: data.nextIndex ?? 0,
        updatedAt: row.updated_at,
      };
    });
  }

  /** Template ids referenced by the user's routines, used to pin media. */
  async templateIds(userId: string): Promise<string[]> {
    const rows = await this.db.getAllAsync<{ data: string }>(
      "SELECT data FROM routines WHERE user_id = ? AND deleted_at IS NULL",
      [userId]
    );
    const ids = new Set<string>();
    for (const row of rows) {
      try {
        const data = JSON.parse(row.data) as { templateIds?: string[] };
        for (const templateId of data.templateIds ?? []) ids.add(templateId);
      } catch {
        // A corrupted routine must not hide the others.
      }
    }
    return [...ids];
  }

  async applyPull(
    userId: string,
    routine: RoutineDto,
    serverUpdatedAt: string,
    deletedAt: string | null
  ): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO routines
        (id, user_id, name, status, data, created_at, updated_at, deleted_at,
         sync_state, sync_error, synced_at, server_updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'synced', NULL, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         status = excluded.status,
         data = excluded.data,
         updated_at = excluded.updated_at,
         deleted_at = excluded.deleted_at,
         sync_state = 'synced',
         sync_error = NULL,
         synced_at = excluded.synced_at,
         server_updated_at = excluded.server_updated_at`,
      [
        routine.id,
        userId,
        routine.name,
        routine.status,
        JSON.stringify({
          isCyclic: routine.isCyclic,
          templateIds: routine.templateIds,
          nextIndex: routine.nextIndex,
        }),
        routine.createdAt,
        routine.updatedAt,
        deletedAt,
        new Date().toISOString(),
        serverUpdatedAt,
      ]
    );
  }
}
