import type {
  PerformedExercise,
  PerformedSegment,
  PerformedSet,
  SessionDto,
  SessionSnapshot,
  SessionStatus,
  TemplateItem,
  TrackingType,
} from "@template/contracts";

import { newId, nowIso } from "@/db/rows";
import type { SqlDatabase } from "@/db/sql-database";
import { advance as advanceCursor, shouldAdvanceOnCompletion } from "@/domain/loop-rules";
import { createTemplateItem, cloneTemplateData } from "@/domain/template";
import {
  addExercise as addExerciseToSnapshot,
  addStep as addStepToSnapshot,
  applyRating as applyRatingToState,
  buildPlan,
  buildPlanFor,
  finishSession as finishState,
  firstOpenStep,
  goTo as goToStep,
  performedSetFor,
  reconcileAfterPlanChange,
  removeExercise as removeExerciseFromSnapshot,
  removeStep as removeStepFromSnapshot,
  reorderExercises as reorderSnapshot,
  setFallbackVariant as setFallbackVariantInSnapshot,
  skipExercise as skipExerciseInState,
  skipRest as skipRestState,
  validateStep as validateStepInState,
  type LiveState,
  type RatingValues,
  type SnapshotEdit,
  type StepValues,
} from "@/domain/session-plan";
import type { PastSet } from "@/domain/session-records";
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
  performed: PerformedExercise[];
  notes: string | null;
  restEndsAt: string | null;
  currentStepIndex: number;
  pendingRating: number | null;
  restDurationSec: number | null;
  restStepIndex: number | null;
  pausedMs: number;
  skippedExerciseIds: string[];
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
  currentStepIndex: number;
  pendingRating: number | null;
  restDurationSec: number | null;
  restStepIndex: number | null;
  pausedMs: number;
  skippedExerciseIds: string[];
}

interface SetJoinRow {
  set_id: string;
  session_id: string;
  started_at: string;
  exercise_id: string;
  exercise_set_index: number | null;
  set_index: number;
  kind: PerformedSet["kind"];
  set_data: string;
  segment_data: string;
  segment_index: number;
}

export class SessionStartError extends Error {
  constructor(readonly code: "templateNotFound" | "templateEmpty" | "alreadyInProgress") {
    super(code);
    this.name = "SessionStartError";
  }
}

export class LiveSessionError extends Error {
  constructor(readonly code: "notFound" | "notInProgress" | "lastSet" | "stepMissing" | "noSets") {
    super(code);
    this.name = "LiveSessionError";
  }
}

function durationBetween(startedAt: string, endedAt: string | null): number | null {
  if (!endedAt) return null;
  const delta = Date.parse(endedAt) - Date.parse(startedAt);
  return Number.isFinite(delta) && delta >= 0 ? Math.round(delta / 1000) : null;
}

const EMPTY_SNAPSHOT: SessionSnapshot = {
  templateId: null,
  name: "",
  note: null,
  blocks: [],
};

function parseSessionData(raw: string): SessionDataJson {
  try {
    const parsed = JSON.parse(raw) as Partial<SessionDataJson>;
    return {
      snapshot: parsed.snapshot ?? EMPTY_SNAPSHOT,
      performed: Array.isArray(parsed.performed) ? parsed.performed : [],
      notes: parsed.notes ?? null,
      restEndsAt: parsed.restEndsAt ?? null,
      currentStepIndex: parsed.currentStepIndex ?? 0,
      pendingRating: parsed.pendingRating ?? null,
      restDurationSec: parsed.restDurationSec ?? null,
      restStepIndex: parsed.restStepIndex ?? null,
      pausedMs: parsed.pausedMs ?? 0,
      skippedExerciseIds: Array.isArray(parsed.skippedExerciseIds) ? parsed.skippedExerciseIds : [],
    };
  } catch {
    return {
      snapshot: EMPTY_SNAPSHOT,
      performed: [],
      notes: null,
      restEndsAt: null,
      currentStepIndex: 0,
      pendingRating: null,
      restDurationSec: null,
      restStepIndex: null,
      pausedMs: 0,
      skippedExerciseIds: [],
    };
  }
}

function serialize(data: SessionDataJson): string {
  return JSON.stringify(data);
}

function dataFromSession(session: {
  snapshot: SessionSnapshot;
  performed: PerformedExercise[];
  notes: string | null;
  restEndsAt: string | null;
  currentStepIndex: number;
  pendingRating: number | null;
  restDurationSec: number | null;
  restStepIndex: number | null;
  pausedMs: number;
  skippedExerciseIds: string[];
}): SessionDataJson {
  return {
    snapshot: session.snapshot,
    performed: session.performed,
    notes: session.notes,
    restEndsAt: session.restEndsAt,
    currentStepIndex: session.currentStepIndex,
    pendingRating: session.pendingRating,
    restDurationSec: session.restDurationSec,
    restStepIndex: session.restStepIndex,
    pausedMs: session.pausedMs,
    skippedExerciseIds: session.skippedExerciseIds,
  };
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
    performed: data.performed,
    notes: data.notes,
    restEndsAt: data.restEndsAt,
    currentStepIndex: data.currentStepIndex,
    pendingRating: data.pendingRating,
    restDurationSec: data.restDurationSec,
    restStepIndex: data.restStepIndex,
    pausedMs: data.pausedMs,
    skippedExerciseIds: data.skippedExerciseIds,
    updatedAt: row.updated_at,
    durationSec: durationBetween(row.started_at, row.finished_at),
  };
}

function liveState(session: LocalSession): LiveState {
  return {
    status: session.status,
    snapshot: session.snapshot,
    performed: session.performed,
    notes: session.notes,
    restEndsAt: session.restEndsAt,
    currentStepIndex: session.currentStepIndex,
    pendingRating: session.pendingRating,
    restDurationSec: session.restDurationSec,
    restStepIndex: session.restStepIndex,
    pausedMs: session.pausedMs,
    skippedExerciseIds: session.skippedExerciseIds,
  };
}

function payloadFor(row: SessionRow, data: SessionDataJson) {
  return {
    templateId: row.template_id,
    loopId: row.loop_id,
    loopEntryId: row.loop_entry_id,
    status: row.status,
    startedAt: row.started_at,
    endedAt: row.finished_at,
    countedInLoop: row.counted_in_loop === 1,
    snapshot: data.snapshot,
    performed: data.performed,
    notes: data.notes,
    restEndsAt: data.restEndsAt,
    currentStepIndex: data.currentStepIndex,
    pendingRating: data.pendingRating,
    restDurationSec: data.restDurationSec,
    restStepIndex: data.restStepIndex,
    pausedMs: data.pausedMs,
    skippedExerciseIds: data.skippedExerciseIds,
    createdAt: row.created_at,
  };
}

function positionsFor(snapshot: SessionSnapshot): Map<string, number> {
  const positions = new Map<string, number>();
  for (const step of buildPlan(snapshot)) positions.set(step.id, step.setIndex);
  return positions;
}

/** Reads, writes and finishes performed sessions, including live edits. */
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

  /** Latest live session; a second device may have left one behind. */
  async getInProgress(userId: string): Promise<LocalSession | null> {
    const row = await this.db.getFirstAsync<SessionRow>(
      `SELECT * FROM sessions
        WHERE user_id = ? AND status = 'in_progress' AND deleted_at IS NULL
        ORDER BY updated_at DESC LIMIT 1`,
      [userId]
    );
    return row ? rowToLocal(row) : null;
  }

  async listInProgress(userId: string): Promise<LocalSession[]> {
    const rows = await this.db.getAllAsync<SessionRow>(
      `SELECT * FROM sessions
        WHERE user_id = ? AND status = 'in_progress' AND deleted_at IS NULL
        ORDER BY updated_at DESC`,
      [userId]
    );
    return rows.map(rowToLocal);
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
    const existing = await this.getInProgress(userId);
    if (existing) throw new SessionStartError("alreadyInProgress");

    const templates = new WorkoutTemplateRepository(this.db);
    const template = await templates.getById(userId, templateId);
    if (!template) throw new SessionStartError("templateNotFound");
    if (template.blocks.length === 0) throw new SessionStartError("templateEmpty");

    let targetLoopId: string | null = null;
    let targetEntryId: string | null = null;
    if (loopId) {
      const routines = new RoutineRepository(this.db);
      const loop = await routines.getById(userId, loopId);
      const entry = loop ? (loop.entries[loop.cursorIndex] ?? null) : null;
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
      currentStepIndex: 0,
      pendingRating: null,
      restDurationSec: null,
      restStepIndex: null,
      pausedMs: 0,
      skippedExerciseIds: [],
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
          currentStepIndex: 0,
          pendingRating: null,
          restDurationSec: null,
          restStepIndex: null,
          pausedMs: 0,
          skippedExerciseIds: [],
          createdAt: timestamp,
        },
        updatedAt: timestamp,
      });
    });

    const created = await this.getById(userId, id);
    if (!created) throw new Error("Session creation failed.");
    return created;
  }

  /** Soft delete, used to abandon an in-progress session. */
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

  async setNotes(userId: string, id: string, notes: string | null): Promise<LocalSession> {
    return this.updateState(userId, id, (session) => ({
      ...liveState(session),
      notes,
    }));
  }

  // -------------------------------------------------------------------------
  // Live actions
  // -------------------------------------------------------------------------

  async validateStep(
    userId: string,
    id: string,
    stepIndex: number,
    values: StepValues,
    exerciseName: string
  ): Promise<LocalSession> {
    return this.updateState(userId, id, (session) => {
      const state = liveState(session);
      const plan = buildPlanFor(state.snapshot, state.skippedExerciseIds);
      return validateStepInState(state, plan, stepIndex, values, exerciseName, Date.now());
    });
  }

  async applyRating(
    userId: string,
    id: string,
    stepIndex: number,
    rating: RatingValues,
    exerciseName: string
  ): Promise<LocalSession> {
    return this.updateState(userId, id, (session) => {
      const state = liveState(session);
      const plan = buildPlanFor(state.snapshot, state.skippedExerciseIds);
      return applyRatingToState(state, plan, stepIndex, rating, exerciseName, Date.now());
    });
  }

  /** Navigation is a plain cursor write: no rest, no values touched. */
  async goToStep(userId: string, id: string, stepIndex: number): Promise<LocalSession> {
    return this.updateState(userId, id, (session) => {
      const state = liveState(session);
      const plan = buildPlanFor(state.snapshot, state.skippedExerciseIds);
      return goToStep(state, plan, stepIndex);
    });
  }

  async skipRest(userId: string, id: string): Promise<LocalSession> {
    return this.updateState(userId, id, (session) => skipRestState(liveState(session)));
  }

  /** Hides one exercise for the rest of the session without touching history. */
  async skipExercise(userId: string, id: string, blockIndex: number): Promise<LocalSession> {
    return this.updateState(userId, id, (session) => {
      const state = liveState(session);
      const plan = buildPlanFor(state.snapshot, state.skippedExerciseIds);
      return skipExerciseInState(state, plan, blockIndex);
    });
  }

  /**
   * Finishes the session and, when allowed, consumes the loop entry in the
   * same transaction so both sync operations are consistent.
   */
  async finish(
    userId: string,
    id: string,
    options: { early: boolean; countInLoop: boolean }
  ): Promise<LocalSession> {
    const row = await this.loadRow(userId, id);
    if (!row) throw new LiveSessionError("notFound");
    const session = rowToLocal(row);
    if (session.status !== "in_progress") throw new LiveSessionError("notInProgress");
    if (session.performed.every((exercise) => exercise.sets.length === 0)) {
      throw new LiveSessionError("noSets");
    }

    const finished = finishState(liveState(session), options);
    const timestamp = nowIso();
    const data = dataFromSession(finished);
    const endedAt = timestamp;

    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `UPDATE sessions
          SET status = ?, finished_at = ?, counted_in_loop = ?, data = ?, updated_at = ?,
              sync_state = 'pending', sync_error = NULL
          WHERE id = ? AND user_id = ?`,
        [
          finished.status,
          endedAt,
          options.countInLoop ? 1 : 0,
          serialize(data),
          timestamp,
          id,
          userId,
        ]
      );
      await enqueueOperation(this.db, {
        userId,
        entityType: "session",
        entityId: id,
        action: "update",
        payload: payloadFor(
          {
            ...row,
            status: finished.status,
            finished_at: endedAt,
            counted_in_loop: options.countInLoop ? 1 : 0,
          },
          data
        ),
        updatedAt: timestamp,
      });
      await this.replacePerformedSets(id, data, row.created_at);

      const candidate = {
        templateId: session.templateId,
        loopId: session.loopId,
        loopEntryId: session.loopEntryId,
        countedInLoop: options.countInLoop,
        status: finished.status,
      };
      if (!options.countInLoop) return;
      if (session.loopId) {
        const routine = await new RoutineRepository(this.db).getById(userId, session.loopId);
        if (routine && shouldAdvanceOnCompletion(candidate, routine)) {
          await this.advanceRoutineInsideTransaction(userId, routine.id);
        }
      } else {
        const routines = await new RoutineRepository(this.db).list(userId);
        const active = routines.find((routine) => routine.status === "active") ?? null;
        if (active && shouldAdvanceOnCompletion(candidate, active)) {
          await this.advanceRoutineInsideTransaction(userId, active.id);
        }
      }
    });

    const updated = await this.getById(userId, id);
    if (!updated) throw new LiveSessionError("notFound");
    return updated;
  }

  private async advanceRoutineInsideTransaction(userId: string, routineId: string): Promise<void> {
    const routines = new RoutineRepository(this.db);
    const routine = await routines.getById(userId, routineId);
    if (!routine || routine.status !== "active") return;
    const next = advanceCursor(routine);
    if (
      next.cursorIndex === routine.cursorIndex &&
      next.cycleCount === routine.cycleCount &&
      next.status === routine.status
    ) {
      return;
    }
    await routines.setCursor(userId, routineId, next.cursorIndex);
    if (next.status !== routine.status) {
      await this.db.runAsync(
        `UPDATE routines SET status = ?, updated_at = ?, sync_state = 'pending',
          sync_error = NULL WHERE id = ? AND user_id = ?`,
        [next.status, nowIso(), routineId, userId]
      );
      const updated = await routines.getById(userId, routineId);
      if (updated) {
        await enqueueOperation(this.db, {
          userId,
          entityType: "routine",
          entityId: routineId,
          action: "update",
          payload: {
            name: updated.name,
            status: updated.status,
            isCyclic: updated.isCyclic,
            entries: updated.entries,
            cursorIndex: updated.cursorIndex,
            cycleCount: updated.cycleCount,
            createdAt: updated.createdAt,
          },
          updatedAt: updated.updatedAt,
        });
      }
    }
  }

  // -------------------------------------------------------------------------
  // Plan edits
  // -------------------------------------------------------------------------

  async addStep(
    userId: string,
    id: string,
    stepIndex: number,
    options: { permanent: boolean }
  ): Promise<LocalSession> {
    return this.editSnapshot(
      userId,
      id,
      (snapshot, state) => {
        const step = buildPlanFor(snapshot, state.skippedExerciseIds)[stepIndex];
        return step ? addStepToSnapshot(snapshot, step) : null;
      },
      options.permanent
    );
  }

  async removeStep(
    userId: string,
    id: string,
    stepIndex: number,
    options: { permanent: boolean }
  ): Promise<LocalSession> {
    return this.editSnapshot(
      userId,
      id,
      (snapshot, state) => {
        const plan = buildPlanFor(snapshot, state.skippedExerciseIds);
        const step = plan[stepIndex];
        if (!step) return null;
        // A validated set is history: it can be corrected, never deleted.
        const last = [...plan]
          .reverse()
          .find(
            (candidate) => candidate.blockId === step.blockId && candidate.itemId === step.itemId
          );
        if (last && performedSetFor(state, last.id)) throw new LiveSessionError("lastSet");
        return removeStepFromSnapshot(snapshot, step);
      },
      options.permanent
    );
  }

  async addExercise(
    userId: string,
    id: string,
    exercise: { id: string; name: string; trackingType: TrackingType },
    options: { permanent: boolean; afterBlockIndex: number | null }
  ): Promise<LocalSession> {
    return this.editSnapshot(
      userId,
      id,
      (snapshot) => {
        const item: TemplateItem = createTemplateItem({
          id: exercise.id,
          trackingType: exercise.trackingType,
        });
        return addExerciseToSnapshot(snapshot, item, options.afterBlockIndex);
      },
      options.permanent
    );
  }

  async removeExercise(
    userId: string,
    id: string,
    blockId: string,
    itemId: string,
    options: { permanent: boolean }
  ): Promise<LocalSession> {
    return this.editSnapshot(
      userId,
      id,
      (snapshot) => removeExerciseFromSnapshot(snapshot, blockId, itemId),
      options.permanent
    );
  }

  async reorderExercises(
    userId: string,
    id: string,
    fromBlockIndex: number,
    toBlockIndex: number,
    options: { permanent: boolean }
  ): Promise<LocalSession> {
    return this.editSnapshot(
      userId,
      id,
      (snapshot) => reorderSnapshot(snapshot, fromBlockIndex, toBlockIndex),
      options.permanent
    );
  }

  async setFallbackVariant(
    userId: string,
    id: string,
    blockId: string,
    itemId: string,
    variantId: string | null,
    options: { permanent: boolean }
  ): Promise<LocalSession> {
    return this.editSnapshot(
      userId,
      id,
      (snapshot) => setFallbackVariantInSnapshot(snapshot, blockId, itemId, variantId),
      options.permanent
    );
  }

  private async editSnapshot(
    userId: string,
    id: string,
    editor: (snapshot: SessionSnapshot, state: LiveState) => SnapshotEdit | null,
    permanent: boolean
  ): Promise<LocalSession> {
    const row = await this.loadRow(userId, id);
    if (!row) throw new LiveSessionError("notFound");
    const session = rowToLocal(row);
    if (session.status !== "in_progress") throw new LiveSessionError("notInProgress");

    const state = liveState(session);
    const edit = editor(session.snapshot, state);
    if (!edit) throw new LiveSessionError("lastSet");

    const oldPlan = buildPlanFor(session.snapshot, state.skippedExerciseIds);
    const pendingStepId =
      session.pendingRating !== null ? (oldPlan[session.pendingRating]?.id ?? null) : null;
    const nextPlan = buildPlanFor(edit.snapshot, state.skippedExerciseIds);
    const focusIndex = edit.focusStepId
      ? nextPlan.findIndex((step) => step.id === edit.focusStepId)
      : -1;

    let next = reconcileAfterPlanChange(
      { ...state, snapshot: edit.snapshot },
      nextPlan,
      pendingStepId
    );
    if (focusIndex >= 0 && next.pendingRating === null) {
      next = { ...next, currentStepIndex: firstOpenStep(next, nextPlan, focusIndex) ?? focusIndex };
    }

    const timestamp = nowIso();
    const data = dataFromSession(next);
    await this.db.withTransactionAsync(async () => {
      await this.writeState(userId, row, next.status, timestamp, data);
      if (permanent && session.templateId) {
        const templates = new WorkoutTemplateRepository(this.db);
        const template = await templates.getById(userId, session.templateId);
        if (template) {
          await templates.update(userId, session.templateId, {
            name: edit.snapshot.name,
            note: edit.snapshot.note,
            blocks: edit.snapshot.blocks,
          });
        }
      }
    });

    const updated = await this.getById(userId, id);
    if (!updated) throw new LiveSessionError("notFound");
    return updated;
  }

  // -------------------------------------------------------------------------
  // Queries: history, pre-fill, records
  // -------------------------------------------------------------------------

  async listHistory(
    userId: string,
    options: {
      filter?: "all" | "completed" | "ended_early";
      search?: string;
      limit?: number;
    } = {}
  ): Promise<LocalSession[]> {
    const filter = options.filter ?? "all";
    const rows = await this.db.getAllAsync<SessionRow>(
      `SELECT * FROM sessions
        WHERE user_id = ? AND deleted_at IS NULL AND status != 'in_progress'
          ${filter === "all" ? "" : "AND status = ?"}
        ORDER BY started_at DESC
        LIMIT ?`,
      filter === "all" ? [userId, options.limit ?? 300] : [userId, filter, options.limit ?? 300]
    );
    const sessions = rows.map(rowToLocal);
    const needle = options.search?.trim().toLowerCase() ?? "";
    if (!needle) return sessions;
    return sessions.filter(
      (session) =>
        session.snapshot.name.toLowerCase().includes(needle) ||
        session.performed.some((exercise) => exercise.exerciseName.toLowerCase().includes(needle))
    );
  }

  /** Finished and ended-early sets of one exercise, newest session first. */
  async pastSetsForExercise(userId: string, exerciseId: string): Promise<PastSet[]> {
    const rows = await this.db.getAllAsync<SetJoinRow>(
      `SELECT ss.id AS set_id, ss.session_id, s.started_at, ss.exercise_id,
              ss.exercise_set_index, ss.set_index, ss.kind, ss.data AS set_data,
              seg.data AS segment_data, seg.segment_index
         FROM session_sets ss
         JOIN sessions s ON s.id = ss.session_id
         JOIN session_set_segments seg ON seg.set_id = ss.id
        WHERE s.user_id = ? AND ss.exercise_id = ?
          AND s.deleted_at IS NULL AND s.status IN ('completed', 'ended_early')
        ORDER BY s.started_at DESC, ss.set_index ASC, seg.segment_index ASC
        LIMIT 2000`,
      [userId, exerciseId]
    );
    const bySet = new Map<string, PastSet>();
    for (const row of rows) {
      let set = bySet.get(row.set_id);
      if (!set) {
        const data = JSON.parse(row.set_data) as { feeling?: number | null; rpe?: number | null };
        set = {
          sessionId: row.session_id,
          startedAt: row.started_at,
          exerciseId: row.exercise_id,
          setIndex: row.exercise_set_index ?? 0,
          kind: row.kind,
          segments: [],
          feeling: data.feeling ?? null,
          rpe: data.rpe ?? null,
        };
        bySet.set(row.set_id, set);
      }
      set.segments.push(JSON.parse(row.segment_data) as PerformedSegment);
    }
    return [...bySet.values()];
  }

  async pastSetsForSession(userId: string, sessionId: string): Promise<PastSet[]> {
    const rows = await this.db.getAllAsync<SetJoinRow>(
      `SELECT ss.id AS set_id, ss.session_id, s.started_at, ss.exercise_id,
              ss.exercise_set_index, ss.set_index, ss.kind, ss.data AS set_data,
              seg.data AS segment_data, seg.segment_index
         FROM session_sets ss
         JOIN sessions s ON s.id = ss.session_id
         JOIN session_set_segments seg ON seg.set_id = ss.id
        WHERE s.user_id = ? AND ss.session_id = ?
        ORDER BY ss.set_index ASC, seg.segment_index ASC`,
      [userId, sessionId]
    );
    const bySet = new Map<string, PastSet>();
    for (const row of rows) {
      let set = bySet.get(row.set_id);
      if (!set) {
        const data = JSON.parse(row.set_data) as { feeling?: number | null; rpe?: number | null };
        set = {
          sessionId: row.session_id,
          startedAt: row.started_at,
          exerciseId: row.exercise_id,
          setIndex: row.exercise_set_index ?? 0,
          kind: row.kind,
          segments: [],
          feeling: data.feeling ?? null,
          rpe: data.rpe ?? null,
        };
        bySet.set(row.set_id, set);
      }
      set.segments.push(JSON.parse(row.segment_data) as PerformedSegment);
    }
    return [...bySet.values()];
  }

  /** Same-template session before this one, else the closest exercise overlap. */
  async previousSession(userId: string, session: LocalSession): Promise<LocalSession | null> {
    if (session.status === "in_progress") return null;
    if (session.templateId) {
      const row = await this.db.getFirstAsync<SessionRow>(
        `SELECT * FROM sessions
          WHERE user_id = ? AND id != ? AND deleted_at IS NULL
            AND status != 'in_progress' AND template_id = ? AND started_at < ?
          ORDER BY started_at DESC LIMIT 1`,
        [userId, session.id, session.templateId, session.startedAt]
      );
      if (row) return rowToLocal(row);
    }

    const currentIds = new Set(session.performed.map((exercise) => exercise.exerciseId));
    if (currentIds.size === 0) return null;
    const rows = await this.db.getAllAsync<SessionRow>(
      `SELECT * FROM sessions
        WHERE user_id = ? AND id != ? AND deleted_at IS NULL
          AND status != 'in_progress' AND started_at < ?
        ORDER BY started_at DESC LIMIT 50`,
      [userId, session.id, session.startedAt]
    );
    for (const row of rows) {
      const candidate = rowToLocal(row);
      if (candidate.performed.some((exercise) => currentIds.has(exercise.exerciseId))) {
        return candidate;
      }
    }
    return null;
  }

  /** Correction of a finished session's set values, with an explicit update. */
  async correctSet(
    userId: string,
    id: string,
    setId: string,
    values: {
      segments: PerformedSegment[];
      feeling: number | null;
      rpe: number | null;
    }
  ): Promise<LocalSession> {
    const row = await this.loadRow(userId, id);
    if (!row) throw new LiveSessionError("notFound");
    const data = parseSessionData(row.data);
    const performed = data.performed.map((exercise) => ({
      ...exercise,
      sets: exercise.sets.map((set) =>
        set.id === setId
          ? { ...set, segments: values.segments, feeling: values.feeling, rpe: values.rpe }
          : set
      ),
    }));
    const nextData = { ...data, performed };
    const timestamp = nowIso();
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(
        `UPDATE sessions SET data = ?, updated_at = ?, sync_state = 'pending', sync_error = NULL
          WHERE id = ? AND user_id = ?`,
        [serialize(nextData), timestamp, id, userId]
      );
      await enqueueOperation(this.db, {
        userId,
        entityType: "session",
        entityId: id,
        action: "update",
        payload: payloadFor(row, nextData),
        updatedAt: timestamp,
      });
      await this.replacePerformedSets(id, nextData, row.created_at);
    });
    const updated = await this.getById(userId, id);
    if (!updated) throw new LiveSessionError("notFound");
    return updated;
  }

  // -------------------------------------------------------------------------
  // Internal writes
  // -------------------------------------------------------------------------

  private async loadRow(userId: string, id: string): Promise<SessionRow | null> {
    return this.db.getFirstAsync<SessionRow>(
      "SELECT * FROM sessions WHERE user_id = ? AND id = ? AND deleted_at IS NULL",
      [userId, id]
    );
  }

  private async updateState(
    userId: string,
    id: string,
    transform: (session: LocalSession) => LiveState
  ): Promise<LocalSession> {
    const row = await this.loadRow(userId, id);
    if (!row) throw new LiveSessionError("notFound");
    const session = rowToLocal(row);
    if (session.status !== "in_progress") throw new LiveSessionError("notInProgress");
    const next = transform(session);
    const timestamp = nowIso();
    const data = dataFromSession(next);
    await this.db.withTransactionAsync(async () => {
      await this.writeState(userId, row, next.status, timestamp, data);
      await this.replacePerformedSets(id, data, row.created_at);
    });
    const updated = await this.getById(userId, id);
    if (!updated) throw new LiveSessionError("notFound");
    return updated;
  }

  private async writeState(
    userId: string,
    row: SessionRow,
    status: SessionStatus,
    timestamp: string,
    data: SessionDataJson
  ): Promise<void> {
    await this.db.runAsync(
      `UPDATE sessions
        SET status = ?, data = ?, updated_at = ?, sync_state = 'pending', sync_error = NULL
        WHERE id = ? AND user_id = ?`,
      [status, serialize(data), timestamp, row.id, userId]
    );
    await enqueueOperation(this.db, {
      userId,
      entityType: "session",
      entityId: row.id,
      action: "update",
      payload: payloadFor({ ...row, status }, data),
      updatedAt: timestamp,
    });
  }

  private async replacePerformedSets(
    sessionId: string,
    data: SessionDataJson,
    createdAt: string
  ): Promise<void> {
    await this.db.runAsync(
      "DELETE FROM session_set_segments WHERE set_id IN (SELECT id FROM session_sets WHERE session_id = ?)",
      [sessionId]
    );
    await this.db.runAsync("DELETE FROM session_sets WHERE session_id = ?", [sessionId]);

    const positions = positionsFor(data.snapshot);
    let setIndex = 0;
    for (const performed of data.performed) {
      for (const set of performed.sets) {
        await this.db.runAsync(
          `INSERT INTO session_sets
            (id, session_id, exercise_id, block_id, set_index, exercise_set_index, kind, data, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            set.id,
            sessionId,
            performed.exerciseId,
            performed.blockId,
            setIndex,
            positions.get(set.id) ?? 0,
            set.kind,
            JSON.stringify({ feeling: set.feeling, rpe: set.rpe, completedAt: set.completedAt }),
            createdAt,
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

  // -------------------------------------------------------------------------
  // Pull
  // -------------------------------------------------------------------------

  /** Applies a pulled session or tombstone. Caller enforces LWW. */
  async applyPull(
    userId: string,
    session: SessionDto,
    serverUpdatedAt: string,
    deletedAt: string | null
  ): Promise<void> {
    const data: SessionDataJson = {
      snapshot: session.snapshot,
      performed: session.performed,
      notes: session.notes,
      restEndsAt: session.restEndsAt,
      currentStepIndex: session.currentStepIndex,
      pendingRating: session.pendingRating,
      restDurationSec: session.restDurationSec,
      restStepIndex: session.restStepIndex,
      pausedMs: session.pausedMs,
      skippedExerciseIds: session.skippedExerciseIds,
    };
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
          serialize(data),
          session.createdAt,
          session.updatedAt,
          deletedAt,
          nowIso(),
          serverUpdatedAt,
        ]
      );
      await this.replacePerformedSets(session.id, data, session.createdAt);
    });
  }
}
