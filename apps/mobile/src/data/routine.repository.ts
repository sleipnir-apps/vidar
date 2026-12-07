import type { RoutineDataBase, RoutineDto, RoutineEntry, RoutineStatus } from "@template/contracts";

import { newId, nowIso } from "@/db/rows";
import type { SqlDatabase } from "@/db/sql-database";
import { advance as advanceCursor, type AdvancedCursor } from "@/domain/loop-rules";
import { enqueueOperation } from "@/sync/operation-writer";

interface RoutineRow {
  id: string;
  name: string;
  status: RoutineStatus;
  is_cyclic: number;
  cursor_index: number;
  cycle_count: number;
  data: string;
  created_at: string;
  updated_at: string;
}

interface EntryRow {
  id: string;
  routine_id: string;
  position: number;
  workout_template_id: string;
}

export interface RoutineWriteOptions {
  /** Make this loop the single active one, archiving the others atomically. */
  activate?: boolean;
}

function toPayload(
  routine: Pick<
    RoutineDto,
    "name" | "status" | "isCyclic" | "entries" | "cursorIndex" | "cycleCount"
  >,
  createdAt: string
) {
  return {
    name: routine.name,
    status: routine.status,
    isCyclic: routine.isCyclic,
    entries: routine.entries,
    cursorIndex: routine.cursorIndex,
    cycleCount: routine.cycleCount,
    createdAt,
  };
}

/** Reads and writes loops, their ordered entries and their cursor. */
export class RoutineRepository {
  constructor(private readonly db: SqlDatabase) {}

  /** Active loops first; archived and completed loops after. */
  async list(userId: string): Promise<RoutineDto[]> {
    const rows = await this.db.getAllAsync<RoutineRow>(
      `SELECT * FROM routines
        WHERE user_id = ? AND deleted_at IS NULL
        ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END, updated_at DESC,
                 name COLLATE NOCASE`,
      [userId]
    );
    return this.hydrate(rows);
  }

  async getById(userId: string, id: string): Promise<RoutineDto | null> {
    const row = await this.db.getFirstAsync<RoutineRow>(
      "SELECT * FROM routines WHERE user_id = ? AND id = ? AND deleted_at IS NULL",
      [userId, id]
    );
    if (!row) return null;
    const [routine] = await this.hydrate([row]);
    return routine ?? null;
  }

  async getActive(userId: string): Promise<RoutineDto | null> {
    const row = await this.db.getFirstAsync<RoutineRow>(
      `SELECT * FROM routines
        WHERE user_id = ? AND deleted_at IS NULL AND status = 'active'
        ORDER BY updated_at DESC LIMIT 1`,
      [userId]
    );
    if (!row) return null;
    const [routine] = await this.hydrate([row]);
    return routine ?? null;
  }

  async create(
    userId: string,
    data: RoutineDataBase,
    options: RoutineWriteOptions = {}
  ): Promise<RoutineDto> {
    const id = newId();
    const timestamp = nowIso();
    const status = this.initialStatus(data.status, options.activate ?? false);

    await this.db.withTransactionAsync(async () => {
      if (options.activate) {
        await this.archiveOtherActive(userId, null);
      }
      await this.db.runAsync(
        `INSERT INTO routines
          (id, user_id, name, status, is_cyclic, cursor_index, cycle_count, data,
           created_at, updated_at, deleted_at, sync_state)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'pending')`,
        [
          id,
          userId,
          data.name,
          status,
          data.isCyclic ? 1 : 0,
          Math.min(data.cursorIndex, data.entries.length - 1),
          data.cycleCount,
          this.serialize(data),
          timestamp,
          timestamp,
        ]
      );
      await this.writeEntries(id, data.entries);
      await enqueueOperation(this.db, {
        userId,
        entityType: "routine",
        entityId: id,
        action: "create",
        payload: toPayload(
          {
            ...data,
            status,
            cursorIndex: Math.min(data.cursorIndex, data.entries.length - 1),
            cycleCount: data.cycleCount,
            entries: data.entries,
          },
          timestamp
        ),
        updatedAt: timestamp,
      });
    });

    const created = await this.getById(userId, id);
    if (!created) throw new Error("Routine creation failed.");
    return created;
  }

  async update(
    userId: string,
    id: string,
    data: RoutineDataBase,
    options: RoutineWriteOptions = {}
  ): Promise<RoutineDto> {
    const existing = await this.loadForWrite(userId, id);
    if (!existing) throw new Error("Routine not found.");
    const timestamp = nowIso();
    const status = this.initialStatus(data.status, options.activate ?? false);
    const cursorIndex = Math.min(data.cursorIndex, data.entries.length - 1);

    await this.db.withTransactionAsync(async () => {
      if (options.activate) {
        await this.archiveOtherActive(userId, id);
      }
      await this.db.runAsync(
        `UPDATE routines
          SET name = ?, status = ?, is_cyclic = ?, cursor_index = ?, cycle_count = ?,
              data = ?, updated_at = ?, sync_state = 'pending', sync_error = NULL
          WHERE id = ? AND user_id = ?`,
        [
          data.name,
          status,
          data.isCyclic ? 1 : 0,
          cursorIndex,
          data.cycleCount,
          this.serialize(data),
          timestamp,
          id,
          userId,
        ]
      );
      await this.replaceEntries(id, data.entries);
      await enqueueOperation(this.db, {
        userId,
        entityType: "routine",
        entityId: id,
        action: "update",
        payload: toPayload(
          { ...data, status, cursorIndex, cycleCount: data.cycleCount },
          existing.createdAt
        ),
        updatedAt: timestamp,
      });
    });

    const updated = await this.getById(userId, id);
    if (!updated) throw new Error("Routine update failed.");
    return updated;
  }

  /** Makes this loop the only active one, archiving the previous one atomically. */
  async activate(userId: string, id: string): Promise<void> {
    const routine = await this.loadForWrite(userId, id);
    if (!routine) throw new Error("Routine not found.");
    if (routine.status === "active") return;
    const timestamp = nowIso();
    await this.db.withTransactionAsync(async () => {
      await this.archiveOtherActive(userId, id);
      await this.db.runAsync(
        `UPDATE routines SET status = 'active', updated_at = ?, sync_state = 'pending',
          sync_error = NULL WHERE id = ? AND user_id = ?`,
        [timestamp, id, userId]
      );
      await enqueueOperation(this.db, {
        userId,
        entityType: "routine",
        entityId: id,
        action: "update",
        payload: toPayload({ ...routine, status: "active" }, routine.createdAt),
        updatedAt: timestamp,
      });
    });
  }

  async archive(userId: string, id: string): Promise<void> {
    const routine = await this.loadForWrite(userId, id);
    if (!routine) throw new Error("Routine not found.");
    await this.writeStatus(userId, routine, "archived");
  }

  /** Consumes the current entry. Cyclic loops wrap; finite loops complete. */
  async advance(userId: string, id: string): Promise<AdvancedCursor> {
    const routine = await this.loadForWrite(userId, id);
    if (!routine) throw new Error("Routine not found.");
    const next = advanceCursor(routine);
    if (
      next.status !== routine.status ||
      next.cursorIndex !== routine.cursorIndex ||
      next.cycleCount !== routine.cycleCount
    ) {
      await this.writeCursor(userId, routine, next);
    }
    return next;
  }

  async setCursor(userId: string, id: string, cursorIndex: number): Promise<void> {
    const routine = await this.loadForWrite(userId, id);
    if (!routine) throw new Error("Routine not found.");
    await this.writeCursor(userId, routine, {
      cursorIndex: Math.min(Math.max(cursorIndex, 0), routine.entries.length - 1),
      cycleCount: routine.cycleCount,
      status: routine.status,
    });
  }

  async delete(userId: string, id: string): Promise<void> {
    const timestamp = nowIso();
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `UPDATE routines
          SET deleted_at = ?, updated_at = ?, sync_state = 'pending', sync_error = NULL
          WHERE id = ? AND user_id = ?`,
        [timestamp, timestamp, id, userId]
      );
      await enqueueOperation(this.db, {
        userId,
        entityType: "routine",
        entityId: id,
        action: "delete",
        payload: null,
        updatedAt: timestamp,
        deletedAt: timestamp,
      });
    });
  }

  async duplicate(userId: string, id: string): Promise<RoutineDto> {
    const source = await this.getById(userId, id);
    if (!source) throw new Error("Routine not found.");
    return this.create(
      userId,
      {
        name: `${source.name} (copie)`.slice(0, 120),
        status: "archived",
        isCyclic: source.isCyclic,
        entries: source.entries.map((entry) => ({ ...entry, id: newId() })),
        cursorIndex: 0,
        cycleCount: 0,
      },
      { activate: false }
    );
  }

  /** Template ids referenced by the user's loops, used to pin media. */
  async templateIds(userId: string): Promise<string[]> {
    const rows = await this.db.getAllAsync<{ workout_template_id: string }>(
      `SELECT DISTINCT e.workout_template_id
        FROM routine_entries e
        JOIN routines r ON r.id = e.routine_id
        WHERE r.user_id = ? AND r.deleted_at IS NULL`,
      [userId]
    );
    return rows.map((row) => row.workout_template_id);
  }

  /** Applies a pulled loop or tombstone. Caller enforces LWW. */
  async applyPull(
    userId: string,
    routine: RoutineDto,
    serverUpdatedAt: string,
    deletedAt: string | null
  ): Promise<void> {
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `INSERT INTO routines
          (id, user_id, name, status, is_cyclic, cursor_index, cycle_count, data,
           created_at, updated_at, deleted_at, sync_state, sync_error, synced_at,
           server_updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', NULL, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           status = excluded.status,
           is_cyclic = excluded.is_cyclic,
           cursor_index = excluded.cursor_index,
           cycle_count = excluded.cycle_count,
           data = excluded.data,
           created_at = excluded.created_at,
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
          routine.isCyclic ? 1 : 0,
          Math.min(routine.cursorIndex, Math.max(routine.entries.length - 1, 0)),
          routine.cycleCount,
          this.serialize(routine),
          routine.createdAt,
          routine.updatedAt,
          deletedAt,
          nowIso(),
          serverUpdatedAt,
        ]
      );
      if (deletedAt === null) {
        await this.replaceEntries(routine.id, routine.entries);
      }
    });
  }

  /**
   * After a pull, several loops may be active (two devices activated one each).
   * Keep the most recently updated and archive the others, queuing the sync
   * operations so the resolution propagates back to the server.
   */
  async reconcileActiveRoutines(userId: string): Promise<number> {
    const rows = await this.db.getAllAsync<RoutineRow>(
      `SELECT * FROM routines
        WHERE user_id = ? AND deleted_at IS NULL AND status = 'active'
        ORDER BY updated_at DESC, id DESC`,
      [userId]
    );
    if (rows.length <= 1) return 0;

    const timestamp = nowIso();
    for (const row of rows.slice(1)) {
      const [routine] = await this.hydrate([row]);
      if (!routine) continue;
      await this.db.runAsync(
        `UPDATE routines
          SET status = 'archived', updated_at = ?, sync_state = 'pending', sync_error = NULL
          WHERE id = ? AND user_id = ?`,
        [timestamp, row.id, userId]
      );
      await enqueueOperation(this.db, {
        userId,
        entityType: "routine",
        entityId: row.id,
        action: "update",
        payload: toPayload({ ...routine, status: "archived" }, routine.createdAt),
        updatedAt: timestamp,
      });
    }
    return rows.length - 1;
  }

  // ── helpers ───────────────────────────────────────────────────────────────

  private initialStatus(requested: RoutineStatus, activate: boolean): RoutineStatus {
    if (activate) return "active";
    return requested === "active" ? "archived" : requested;
  }

  private serialize(
    routine: Pick<RoutineDto, "isCyclic" | "entries" | "cursorIndex" | "cycleCount">
  ) {
    return JSON.stringify({
      isCyclic: routine.isCyclic,
      entries: routine.entries,
      cursorIndex: routine.cursorIndex,
      cycleCount: routine.cycleCount,
    });
  }

  private async writeStatus(
    userId: string,
    routine: RoutineDto,
    status: RoutineStatus
  ): Promise<void> {
    const timestamp = nowIso();
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `UPDATE routines SET status = ?, updated_at = ?, sync_state = 'pending',
          sync_error = NULL WHERE id = ? AND user_id = ?`,
        [status, timestamp, routine.id, userId]
      );
      await enqueueOperation(this.db, {
        userId,
        entityType: "routine",
        entityId: routine.id,
        action: "update",
        payload: toPayload({ ...routine, status }, routine.createdAt),
        updatedAt: timestamp,
      });
    });
  }

  private async writeCursor(
    userId: string,
    routine: RoutineDto,
    next: AdvancedCursor
  ): Promise<void> {
    const timestamp = nowIso();
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `UPDATE routines
          SET cursor_index = ?, cycle_count = ?, status = ?, updated_at = ?,
              data = ?, sync_state = 'pending', sync_error = NULL
          WHERE id = ? AND user_id = ?`,
        [
          next.cursorIndex,
          next.cycleCount,
          next.status,
          timestamp,
          this.serialize({ ...routine, ...next }),
          routine.id,
          userId,
        ]
      );
      await enqueueOperation(this.db, {
        userId,
        entityType: "routine",
        entityId: routine.id,
        action: "update",
        payload: toPayload({ ...routine, ...next }, routine.createdAt),
        updatedAt: timestamp,
      });
    });
  }

  /** Archives every active loop except `exceptId`, queuing each change. */
  private async archiveOtherActive(userId: string, exceptId: string | null): Promise<void> {
    const rows = await this.db.getAllAsync<RoutineRow>(
      `SELECT * FROM routines
        WHERE user_id = ? AND deleted_at IS NULL AND status = 'active'
          ${exceptId ? "AND id != ?" : ""}`,
      exceptId ? [userId, exceptId] : [userId]
    );
    if (rows.length === 0) return;
    const timestamp = nowIso();
    const hydrated = await this.hydrate(rows);
    for (const routine of hydrated) {
      await this.db.runAsync(
        `UPDATE routines SET status = 'archived', updated_at = ?, sync_state = 'pending',
          sync_error = NULL WHERE id = ? AND user_id = ?`,
        [timestamp, routine.id, userId]
      );
      await enqueueOperation(this.db, {
        userId,
        entityType: "routine",
        entityId: routine.id,
        action: "update",
        payload: toPayload({ ...routine, status: "archived" }, routine.createdAt),
        updatedAt: timestamp,
      });
    }
  }

  private async loadForWrite(userId: string, id: string): Promise<RoutineDto | null> {
    return this.getById(userId, id);
  }

  private async writeEntries(routineId: string, entries: RoutineEntry[]): Promise<void> {
    for (let index = 0; index < entries.length; index += 1) {
      await this.db.runAsync(
        `INSERT INTO routine_entries (id, routine_id, position, workout_template_id)
         VALUES (?, ?, ?, ?)`,
        [entries[index].id, routineId, index, entries[index].workoutTemplateId]
      );
    }
  }

  private async replaceEntries(routineId: string, entries: RoutineEntry[]): Promise<void> {
    await this.db.runAsync("DELETE FROM routine_entries WHERE routine_id = ?", [routineId]);
    await this.writeEntries(routineId, entries);
  }

  private async hydrate(rows: RoutineRow[]): Promise<RoutineDto[]> {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const entryRows = await this.db.getAllAsync<EntryRow>(
      `SELECT * FROM routine_entries
        WHERE routine_id IN (${ids.map(() => "?").join(", ")})
        ORDER BY routine_id, position`,
      ids
    );
    const entriesByRoutine = new Map<string, RoutineEntry[]>();
    for (const row of entryRows) {
      const list = entriesByRoutine.get(row.routine_id) ?? [];
      list.push({ id: row.id, workoutTemplateId: row.workout_template_id });
      entriesByRoutine.set(row.routine_id, list);
    }

    return rows.map((row) => {
      const entries = entriesByRoutine.get(row.id) ?? parseLegacyEntries(row);
      return {
        id: row.id,
        name: row.name,
        status: row.status,
        isCyclic: row.is_cyclic === 1,
        entries,
        cursorIndex: Math.min(row.cursor_index, Math.max(entries.length - 1, 0)),
        cycleCount: row.cycle_count,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        deletedAt: null,
      };
    });
  }
}

/** Rows written before migration 2 stored `templateIds`; give entries stable ids. */
function parseLegacyEntries(row: RoutineRow): RoutineEntry[] {
  try {
    const data = JSON.parse(row.data) as { templateIds?: string[] };
    return (data.templateIds ?? []).map((templateId, index) => ({
      id: `${row.id}:${index}`,
      workoutTemplateId: templateId,
    }));
  } catch {
    return [];
  }
}
