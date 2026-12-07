import type { RoutineEntry, RoutineStatus } from "@template/contracts";

/**
 * In-memory hand-off used by the loop editor when it opens the template
 * editor to create a brand-new workout: the unsaved loop draft is kept here,
 * and the created template is handed back on return. Nothing is persisted -
 * the goal is only to survive a screen navigation within the editor flow.
 */
export interface LoopDraft {
  name: string;
  isCyclic: boolean;
  status: RoutineStatus;
  entries: RoutineEntry[];
  cursorIndex: number;
  cycleCount: number;
}

let pendingLoopDraft: LoopDraft | null = null;
let createdTemplate: { id: string; name: string } | null = null;

export const loopDraftStore = {
  save(draft: LoopDraft): void {
    pendingLoopDraft = draft;
  },
  read(): LoopDraft | null {
    return pendingLoopDraft
      ? { ...pendingLoopDraft, entries: [...pendingLoopDraft.entries] }
      : null;
  },
  clear(): void {
    pendingLoopDraft = null;
  },
  setCreatedTemplate(template: { id: string; name: string }): void {
    createdTemplate = template;
  },
  takeCreatedTemplate(): { id: string; name: string } | null {
    const template = createdTemplate;
    createdTemplate = null;
    return template;
  },
};
