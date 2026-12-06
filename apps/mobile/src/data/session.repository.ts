import type { SessionDto } from "@template/contracts";

import type { SqlDatabase } from "@/db/sql-database";

export interface LocalSession {
  id: string;
  templateId: string | null;
  routineId: string | null;
  status: SessionDto["status"];
  startedAt: string;
  finishedAt: string | null;
  countedInRoutine: boolean;
  notes: string | null;
  updatedAt: string;
}

interface SessionRow {
  id: string;
  template_id: string | null;
  routine_id: string | null;
  status: SessionDto["status"];
  started_at: string;
  finished_at: string | null;
  data: string;
  updated_at: string;
}

export class SessionRepository {
  constructor(private readonly db: SqlDatabase) {}

  async list(userId: string, limit = 50): Promise<LocalSession[]> {
    const rows = await this.db.getAllAsync<SessionRow>(
      `SELECT id, template_id, routine_id, status, started_at, finished_at, data, updated_at
        FROM sessions
        WHERE user_id = ? AND deleted_at IS NULL
        ORDER BY started_at DESC LIMIT ?`,
      [userId, limit]
    );
    return rows.map((row) => {
      const data = JSON.parse(row.data) as { countedInRoutine?: boolean; notes?: string | null };
      return {
        id: row.id,
        templateId: row.template_id,
        routineId: row.routine_id,
        status: row.status,
        startedAt: row.started_at,
        finishedAt: row.finished_at,
        countedInRoutine: data.countedInRoutine ?? false,
        notes: data.notes ?? null,
        updatedAt: row.updated_at,
      };
    });
  }

  async count(userId: string): Promise<number> {
    const row = await this.db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) AS count FROM sessions WHERE user_id = ? AND deleted_at IS NULL",
      [userId]
    );
    return row?.count ?? 0;
  }

  async applyPull(
    userId: string,
    session: SessionDto,
    serverUpdatedAt: string,
    deletedAt: string | null
  ): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `INSERT INTO sessions
          (id, user_id, template_id, routine_id, status, started_at, finished_at, data,
           created_at, updated_at, deleted_at, sync_state, sync_error, synced_at, server_updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', NULL, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           template_id = excluded.template_id,
           routine_id = excluded.routine_id,
           status = excluded.status,
           started_at = excluded.started_at,
           finished_at = excluded.finished_at,
           data = excluded.data,
           updated_at = excluded.updated_at,
           deleted_at = excluded.deleted_at,
           sync_state = 'synced',
           sync_error = NULL,
           synced_at = excluded.synced_at,
           server_updated_at = excluded.server_updated_at`,
        [
          session.id,
          userId,
          session.templateId,
          session.routineId,
          session.status,
          session.startedAt,
          session.finishedAt,
          JSON.stringify(session),
          session.createdAt,
          session.updatedAt,
          deletedAt,
          new Date().toISOString(),
          serverUpdatedAt,
        ]
      );

      const previousSets = await this.db.getAllAsync<{ id: string }>(
        "SELECT id FROM session_sets WHERE session_id = ?",
        [session.id]
      );
      for (const previous of previousSets) {
        await this.db.runAsync("DELETE FROM session_set_segments WHERE set_id = ?", [previous.id]);
      }
      await this.db.runAsync("DELETE FROM session_sets WHERE session_id = ?", [session.id]);

      let setIndex = 0;
      for (const performed of session.performed) {
        for (const set of performed.sets) {
          await this.db.runAsync(
            `INSERT INTO session_sets
              (id, session_id, exercise_id, block_id, set_index, kind, data, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              set.id,
              session.id,
              performed.exerciseId,
              performed.blockId,
              setIndex,
              set.kind,
              JSON.stringify({ feeling: set.feeling, rpe: set.rpe, completedAt: set.completedAt }),
              session.createdAt,
            ]
          );
          for (let segmentIndex = 0; segmentIndex < set.segments.length; segmentIndex += 1) {
            await this.db.runAsync(
              `INSERT INTO session_set_segments (id, set_id, segment_index, data)
               VALUES (?, ?, ?, ?)`,
              [
                `${set.id}:${segmentIndex}`,
                set.id,
                segmentIndex,
                JSON.stringify(set.segments[segmentIndex]),
              ]
            );
          }
          setIndex += 1;
        }
      }
    });
  }
}
