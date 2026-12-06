import type { TemplateBlock, WorkoutTemplateDto } from "@template/contracts";

import type { SqlDatabase } from "@/db/sql-database";

export interface LocalTemplate {
  id: string;
  name: string;
  blocks: TemplateBlock[];
  createdAt: string;
  updatedAt: string;
}

interface TemplateRow {
  id: string;
  name: string;
  data: string;
  created_at: string;
  updated_at: string;
}

export class WorkoutTemplateRepository {
  constructor(private readonly db: SqlDatabase) {}

  async list(userId: string): Promise<LocalTemplate[]> {
    const rows = await this.db.getAllAsync<TemplateRow>(
      `SELECT id, name, data, created_at, updated_at FROM workout_templates
        WHERE user_id = ? AND deleted_at IS NULL ORDER BY name COLLATE NOCASE`,
      [userId]
    );
    return rows.map((row) => {
      const data = JSON.parse(row.data) as { blocks?: TemplateBlock[] };
      return {
        id: row.id,
        name: row.name,
        blocks: data.blocks ?? [],
        createdAt: row.created_at,
        updatedAt: row.updated_at,
      };
    });
  }

  /** Exercise ids referenced by templates (optionally a subset), for media pins. */
  async exerciseIds(userId: string, onlyTemplateIds?: string[]): Promise<string[]> {
    const filters = ["user_id = ?", "deleted_at IS NULL"];
    const params: string[] = [userId];
    if (onlyTemplateIds) {
      if (onlyTemplateIds.length === 0) return [];
      filters.push(`id IN (${onlyTemplateIds.map(() => "?").join(", ")})`);
      params.push(...onlyTemplateIds);
    }
    const rows = await this.db.getAllAsync<{ data: string }>(
      `SELECT data FROM workout_templates WHERE ${filters.join(" AND ")}`,
      params
    );
    const ids = new Set<string>();
    for (const row of rows) {
      try {
        const data = JSON.parse(row.data) as { blocks?: TemplateBlock[] };
        for (const block of data.blocks ?? []) {
          for (const exercise of block.exercises ?? []) {
            ids.add(exercise.exerciseId);
          }
        }
      } catch {
        // A corrupted local payload must not hide the other templates.
      }
    }
    return [...ids];
  }

  async applyPull(
    userId: string,
    template: WorkoutTemplateDto,
    serverUpdatedAt: string,
    deletedAt: string | null
  ): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO workout_templates
        (id, user_id, name, data, created_at, updated_at, deleted_at,
         sync_state, sync_error, synced_at, server_updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'synced', NULL, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         data = excluded.data,
         updated_at = excluded.updated_at,
         deleted_at = excluded.deleted_at,
         sync_state = 'synced',
         sync_error = NULL,
         synced_at = excluded.synced_at,
         server_updated_at = excluded.server_updated_at`,
      [
        template.id,
        userId,
        template.name,
        JSON.stringify({ blocks: template.blocks }),
        template.createdAt,
        template.updatedAt,
        deletedAt,
        new Date().toISOString(),
        serverUpdatedAt,
      ]
    );
  }
}
