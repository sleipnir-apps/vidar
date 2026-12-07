import { describe, expect, test } from "bun:test";

import {
  advance,
  nextEntry,
  resolveCursorAfterEdit,
  shouldAdvanceOnCompletion,
  type LoopState,
} from "./loop-rules";

function loop(overrides: Partial<LoopState> = {}): LoopState {
  return {
    id: "loop-1",
    status: "active",
    isCyclic: false,
    entries: [
      { id: "entry-1", workoutTemplateId: "template-1" },
      { id: "entry-2", workoutTemplateId: "template-2" },
    ],
    cursorIndex: 0,
    cycleCount: 0,
    ...overrides,
  };
}

describe("nextEntry", () => {
  test("returns the entry under the cursor of an active loop", () => {
    expect(nextEntry(loop({ cursorIndex: 1 }))?.id).toBe("entry-2");
  });

  test("returns null for an archived or completed loop", () => {
    expect(nextEntry(loop({ status: "archived" }))).toBeNull();
    expect(nextEntry(loop({ status: "completed" }))).toBeNull();
    expect(nextEntry(null)).toBeNull();
  });

  test("returns null when the cursor points outside the entries", () => {
    expect(nextEntry(loop({ cursorIndex: 4 }))).toBeNull();
  });
});

describe("advance", () => {
  test("moves to the next entry inside a finite loop", () => {
    expect(advance(loop())).toEqual({ cursorIndex: 1, cycleCount: 0, status: "active" });
  });

  test("completes a finite loop after its last entry", () => {
    expect(advance(loop({ cursorIndex: 1 }))).toEqual({
      cursorIndex: 1,
      cycleCount: 1,
      status: "completed",
    });
  });

  test("wraps a cyclic loop and counts a tour", () => {
    expect(advance(loop({ cursorIndex: 1, isCyclic: true }))).toEqual({
      cursorIndex: 0,
      cycleCount: 1,
      status: "active",
    });
  });

  test("wraps a single-entry cyclic loop and counts the tour", () => {
    const single = loop({
      isCyclic: true,
      entries: [{ id: "entry-1", workoutTemplateId: "template-1" }],
    });
    expect(advance(single)).toEqual({ cursorIndex: 0, cycleCount: 1, status: "active" });
  });

  test("does not move an inactive loop", () => {
    const archived = loop({ status: "archived", cursorIndex: 1 });
    expect(advance(archived)).toEqual({ cursorIndex: 1, cycleCount: 0, status: "archived" });
  });
});

describe("shouldAdvanceOnCompletion", () => {
  const session = {
    templateId: "template-1",
    loopId: "loop-1" as string | null,
    loopEntryId: "entry-1" as string | null,
    countedInLoop: true,
    status: "completed" as const,
  };

  test("advances when the session was counted for the current entry", () => {
    expect(shouldAdvanceOnCompletion(session, loop())).toBe(true);
  });

  test("does not advance while the session is in progress", () => {
    expect(shouldAdvanceOnCompletion({ ...session, status: "in_progress" }, loop())).toBe(false);
  });

  test("does not advance an uncounted session", () => {
    expect(shouldAdvanceOnCompletion({ ...session, countedInLoop: false }, loop())).toBe(false);
  });

  test("does not advance a session from another loop or entry", () => {
    expect(shouldAdvanceOnCompletion({ ...session, loopId: "loop-2" }, loop())).toBe(false);
    expect(shouldAdvanceOnCompletion({ ...session, loopEntryId: "entry-2" }, loop())).toBe(false);
  });

  test("advances a free session that matches the next template", () => {
    const free = { ...session, loopId: null, loopEntryId: null, countedInLoop: false };
    expect(shouldAdvanceOnCompletion(free, loop())).toBe(true);
    expect(shouldAdvanceOnCompletion({ ...free, templateId: "template-2" }, loop())).toBe(false);
  });

  test("does not advance when no loop is active", () => {
    expect(shouldAdvanceOnCompletion(session, null)).toBe(false);
    expect(shouldAdvanceOnCompletion(session, loop({ status: "archived" }))).toBe(false);
  });
});

describe("resolveCursorAfterEdit", () => {
  const previous = loop().entries;

  test("keeps the cursor on the same entry after a reorder", () => {
    const next = [{ id: "entry-3", workoutTemplateId: "template-3" }, ...previous];
    expect(resolveCursorAfterEdit(previous, 1, next)).toBe(2);
  });

  test("falls back to the nearest following index when the entry was removed", () => {
    const next = [previous[0], { id: "entry-3", workoutTemplateId: "template-3" }];
    expect(resolveCursorAfterEdit(previous, 1, next)).toBe(1);
  });

  test("clamps when the list got shorter", () => {
    const next = [{ id: "entry-3", workoutTemplateId: "template-3" }];
    expect(resolveCursorAfterEdit(previous, 1, next)).toBe(0);
  });

  test("returns 0 for an empty loop", () => {
    expect(resolveCursorAfterEdit(previous, 0, [])).toBe(0);
  });
});
