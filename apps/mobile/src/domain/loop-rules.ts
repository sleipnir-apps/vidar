import type { RoutineEntry, RoutineStatus } from "@template/contracts";

/** The subset of a loop the pure cursor rules need. */
export interface LoopState {
  id: string;
  status: RoutineStatus;
  isCyclic: boolean;
  entries: RoutineEntry[];
  cursorIndex: number;
  cycleCount: number;
}

/** The subset of a performed session the completion rule needs. */
export interface CompletionCandidate {
  templateId: string | null;
  loopId: string | null;
  loopEntryId: string | null;
  countedInLoop: boolean;
  status: "in_progress" | "completed" | "ended_early";
}

/** The entry the cursor points at, or null when the loop cannot continue. */
export function nextEntry(loop: LoopState | null): RoutineEntry | null {
  if (!loop || loop.status !== "active") return null;
  return loop.entries[loop.cursorIndex] ?? null;
}

export interface AdvancedCursor {
  cursorIndex: number;
  cycleCount: number;
  status: RoutineStatus;
}

/**
 * Next cursor after one entry is consumed. A cyclic loop wraps to the first
 * entry and counts a complete tour; a finite loop becomes `completed` (kept as
 * a distinct state so it can still be read and duplicated, never auto-archived).
 */
export function advance(loop: LoopState): AdvancedCursor {
  if (loop.status !== "active" || loop.entries.length === 0) {
    return {
      cursorIndex: loop.cursorIndex,
      cycleCount: loop.cycleCount,
      status: loop.status,
    };
  }

  const nextIndex = loop.cursorIndex + 1;
  if (nextIndex < loop.entries.length) {
    return { cursorIndex: nextIndex, cycleCount: loop.cycleCount, status: "active" };
  }
  if (loop.isCyclic) {
    return { cursorIndex: 0, cycleCount: loop.cycleCount + 1, status: "active" };
  }
  return {
    cursorIndex: loop.entries.length - 1,
    cycleCount: loop.cycleCount + 1,
    status: "completed",
  };
}

/**
 * Whether finishing `session` consumes the loop's current entry.
 *
 * - a session launched for the current entry (`loopId` + matching
 *   `loopEntryId`) advances only when it is counted;
 * - a session launched outside the loop advances when it is the very same
 *   workout as the next entry (same `workoutTemplateId`).
 */
export function shouldAdvanceOnCompletion(
  session: CompletionCandidate,
  loop: LoopState | null
): boolean {
  if (!loop || loop.status !== "active") return false;
  if (session.status === "in_progress") return false;
  const entry = nextEntry(loop);
  if (!entry) return false;

  if (session.loopId !== null) {
    return session.loopId === loop.id && session.loopEntryId === entry.id && session.countedInLoop;
  }

  return session.templateId !== null && session.templateId === entry.workoutTemplateId;
}

/**
 * Keeps the cursor on the same entry after an edit. When that entry was
 * removed, the nearest following position is used (clamped to the new list).
 */
export function resolveCursorAfterEdit(
  previousEntries: RoutineEntry[],
  previousCursor: number,
  nextEntries: RoutineEntry[]
): number {
  if (nextEntries.length === 0) return 0;
  const anchored = previousEntries[previousCursor];
  if (anchored) {
    const found = nextEntries.findIndex((entry) => entry.id === anchored.id);
    if (found >= 0) return found;
  }
  return Math.min(Math.max(previousCursor, 0), nextEntries.length - 1);
}
