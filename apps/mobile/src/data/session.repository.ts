import type {
  PerformedExercise,
  SessionDto,
  SessionSnapshot,
  SessionStatus,
} from "@template/contracts";

import { newId, nowIso } from "@/db/rows";
import type { SqlDatabase } from "@/db/sql-database";
import { nextEntry } from "@/domain/loop-rules";
import { cloneTemplateData } from "@/domain/template";
import { enqueueOperation } from "@/sync/operation-writer";
import { RoutineRepository } from "./routine.repository";
import { WorkoutTemplateRepository } from "./workout-template.repository";

export interface LocalSession {
  id: string;
  templateId: string | null;
  loopId: string | null;
  loopEntryId: string | null;
  status: SessionStatus;
  startedAt: string;
  endedAt: string | null;
  countedInLoop: boolean;
  snapshot: SessionSnapshot;
  notes: string | null;
  updatedAt: string;
  /** Whole minutes are enough for the day list. */
  durationSec: number | null;
}

interface SessionRow {
  id: string;
  template_id: string | null;
  loop_id: string | null;
  loop_entry_id: string | null;
  status: SessionStatus;
  started_at: string;
  finished_at: string | null;
  counted_in_loop: number;
  data: string;
  created_at: string;
  updated_at: string;
}

interface SessionDataJson {
  snapshot: SessionSnapshot;
  performed: PerformedExercise[];
  notes: string | null;
  restEndsAt: string | null;
}

export class SessionStartError extends Error {
  constructor(readonly code: "templateNotFound" | "templateEmpty") {
    super(code);
    this.name = "SessionStartError";
  }
}

function durationBetween(startedAt: string, endedAt: string | null): number | null {
  if (!endedAt) return null;
  const delta = Date.parse(endedAt) - Date.parse(startedAt);
  return Number.isFinite(delta) && delta >= 0 ? Math.round(delta / 1000) : null;
}

function rowToLocal(row: SessionRow): LocalSession {
  const data = parseSessionData(row.data);
  return {
    id: row.id,
    templateId: row.template_id,
    loopId: row.loop_id,
    loopEntryId: row.loop_entry_id,
    status: row.status,
    startedAt: row.started_at,
    endedAt: row.finished_at,
    countedInLoop: row.counted_in_loop === 1,
    snapshot: data.snapshot,
    notes: data.notes,
    updatedAt: row.updated_at,
    durationSec: durationBetween(row.started_at, row.finished_at),
  };
}

function parseSessionData(raw: string): SessionDataJson {
  try {
    const parsed = JSON.parse(raw) as Partial<SessionDataJson>;
    return {
      snapshot: parsed.snapshot ?? { templateId: null, name: "", note: null, blocks: [] },
      performed: Array.isArray(parsed.performed) ? parsed.performed : [],
      notes: parsed.notes ?? null,
      restEndsAt: parsed.restEndsAt ?? null,
    };
  } catch {
    return {
      snapshot: { templateId: null, name: "", note: null, blocks: [] },
      performed: [],
      notes: null,
      restEndsAt: null,
    };
  }
}

function serialize(data: SessionDataJson): string {
  return JSON.stringify(data);
}

/** Reads and writes performed sessions, including calendar aggregation. */
export class SessionRepository {
  constructor(private readonly db: SqlDatabase) {}

  async list(userId: string, limit = 50): Promise<LocalSession[]> {
    const rows = await this.db.getAllAsync<SessionRow>(
      `SELECT * FROM sessions
        WHERE user_id = ? AND deleted_at IS NULL
        ORDER BY started_at DESC LIMIT ?`,
      [userId, limit]
    );
    return rows.map(rowToLocal);
  }

  async getById(userId: string, id: string): Promise<LocalSession | null> {
    const row = await this.db.getFirstAsync<SessionRow>(
      "SELECT * FROM sessions WHERE user_id = ? AND id = ? AND deleted_at IS NULL",
      [userId, id]
    );
    return row ? rowToLocal(row) : null;
  }

  async count(userId: string): Promise<number> {
    const row = await this.db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) AS count FROM sessions WHERE user_id = ? AND deleted_at IS NULL",
      [userId]
    );
    return row?.count ?? 0;
  }

  /** Sessions started on one local calendar day, newest first. */
  async listForDay(userId: string, day: string): Promise<LocalSession[]> {
    const rows = await this.db.getAllAsync<SessionRow>(
      `SELECT * FROM sessions
        WHERE user_id = ? AND deleted_at IS NULL
          AND date(started_at, 'localtime') = ?
        ORDER BY started_at DESC`,
      [userId, day]
    );
    return rows.map(rowToLocal);
  }

  /**
   * Per-day count of finished sessions between two local days (inclusive),
   * used by the month calendar. In-progress sessions are excluded.
   */
  async calendar(userId: string, fromDay: string, toDay: string): Promise<Record<string, number>> {
    const rows = await this.db.getAllAsync<{ day: string; count: number }>(
      `SELECT date(started_at, 'localtime') AS day, COUNT(*) AS count
        FROM sessions
        WHERE user_id = ? AND deleted_at IS NULL
          AND status IN ('completed', 'ended_early')
          AND date(started_at, 'localtime') BETWEEN ? AND ?
        GROUP BY day`,
      [userId, fromDay, toDay]
    );
    const result: Record<string, number> = {};
    for (const row of rows) result[row.day] = row.count;
    return result;
  }

  /**
   * Starts a session from a template. The snapshot is a deep copy with fresh
   * child ids, so editing or deleting the template afterwards cannot alter
   * this session.
   *
   * When `loopId` points at the active loop, the session records the cursor's
   * current entry; otherwise it is a free session.
   */
  async startWorkoutFromTemplate(
    userId: string,
    templateId: string,
    loopId?: string | null
  ): Promise<LocalSession> {
    const templates = new WorkoutTemplateRepository(this.db);
    const template = await templates.getById(userId, templateId);
    if (!template) throw new SessionStartError("templateNotFound");
    if (template.blocks.length === 0) throw new SessionStartError("templateEmpty");

    let targetLoopId: string | null = null;
    let targetEntryId: string | null = null;
    if (loopId) {
      const routines = new RoutineRepository(this.db);
      const loop = await routines.getById(userId, loopId);
      const entry = loop ? nextEntry(loop) : null;
      if (loop && entry) {
        targetLoopId = loop.id;
        targetEntryId = entry.id;
      }
    }

    const cloned = cloneTemplateData(
      { name: template.name, note: template.note, blocks: template.blocks },
      ""
    );
    const snapshot: SessionSnapshot = {
      templateId: template.id,
      name: cloned.name,
      note: cloned.note,
      blocks: cloned.blocks,
    };
    return this.startSession(userId, {
      templateId: template.id,
      loopId: targetLoopId,
      loopEntryId: targetEntryId,
      countedInLoop: false,
      snapshot,
    });
  }

  /** Starts a session from a frozen snapshot without reading a template. */
  async startSession(
    userId: string,
    input: {
      templateId: string | null;
      loopId: string | null;
      loopEntryId: string | null;
      countedInLoop: boolean;
      snapshot: SessionSnapshot;
    }
  ): Promise<LocalSession> {
    const id = newId();
    const timestamp = nowIso();
    const data: SessionDataJson = {
      snapshot: input.snapshot,
      performed: [],
      notes: null,
      restEndsAt: null,
    };

    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `INSERT INTO sessions
          (id, user_id, template_id, routine_id, loop_id, loop_entry_id, status,
           started_at, finished_at, counted_in_loop, data, created_at, updated_at,
           deleted_at, sync_state)
         VALUES (?, ?, ?, NULL, ?, ?, 'in_progress', ?, NULL, ?, ?, ?, ?, NULL, 'pending')`,
        [
          id,
          userId,
          input.templateId,
          input.loopId,
          input.loopEntryId,
          timestamp,
          input.countedInLoop ? 1 : 0,
          serialize(data),
          timestamp,
          timestamp,
        ]
      );
      await enqueueOperation(this.db, {
        userId,
        entityType: "session",
        entityId: id,
        action: "create",
        payload: {
          templateId: input.templateId,
          loopId: input.loopId,
          loopEntryId: input.loopEntryId,
          status: "in_progress",
          startedAt: timestamp,
          endedAt: null,
          countedInLoop: input.countedInLoop,
          snapshot: input.snapshot,
          performed: [],
          notes: null,
          restEndsAt: null,
          createdAt: timestamp,
        },
        updatedAt: timestamp,
      });
    });

    const created = await this.getById(userId, id);
    if (!created) throw new Error("Session creation failed.");
    return created;
  }

  /** Soft delete, used by the provisional in-progress screen's cancel action. */
  async delete(userId: string, id: string): Promise<void> {
    const timestamp = nowIso();
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `UPDATE sessions
          SET deleted_at = ?, updated_at = ?, sync_state = 'pending', sync_error = NULL
          WHERE id = ? AND user_id = ?`,
        [timestamp, timestamp, id, userId]
      );
      await enqueueOperation(this.db, {
        userId,
        entityType: "session",
        entityId: id,
        action: "delete",
        payload: null,
        updatedAt: timestamp,
        deletedAt: timestamp,
      });
    });
  }

  /** Applies a pulled session or tombstone. Caller enforces LWW. */
  async applyPull(
    userId: string,
    session: SessionDto,
    serverUpdatedAt: string,
    deletedAt: string | null
  ): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `INSERT INTO sessions
          (id, user_id, template_id, routine_id, loop_id, loop_entry_id, status,
           started_at, finished_at, counted_in_loop, data, created_at, updated_at,
           deleted_at, sync_state, sync_error, synced_at, server_updated_at)
         VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', NULL, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           template_id = excluded.template_id,
           loop_id = excluded.loop_id,
           loop_entry_id = excluded.loop_entry_id,
           status = excluded.status,
           started_at = excluded.started_at,
           finished_at = excluded.finished_at,
           counted_in_loop = excluded.counted_in_loop,
           data = excluded.data,
           created_at = excluded.created_at,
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
          session.loopId,
          session.loopEntryId,
          session.status,
          session.startedAt,
          session.endedAt,
          session.countedInLoop ? 1 : 0,
          serialize({
            snapshot: session.snapshot,
            performed: session.performed,
            notes: session.notes,
            restEndsAt: session.restEndsAt,
          }),
          session.createdAt,
          session.updatedAt,
          deletedAt,
          nowIso(),
          serverUpdatedAt,
        ]
      );

      await this.replacePerformedSets(session);
    });
  }

  private async replacePerformedSets(session: SessionDto): Promise<void> {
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
  }
}
