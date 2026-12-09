import type { LiveState, PlanStep } from "@/domain/session-plan";
import { isStepDone } from "@/domain/session-plan";

export interface SetPill {
  id: string;
  stepIndex: number;
  /** Numbering is global per exercise across the whole session. */
  number: number;
  warmup: boolean;
  done: boolean;
  selected: boolean;
}

/**
 * Compact set pills for the exercise currently shown. The same exercise can
 * span several blocks (circuits, repeated blocks), so the numbering runs
 * across the whole plan instead of restarting at each block.
 */
export function setPills(plan: PlanStep[], state: LiveState, current: PlanStep | null): SetPill[] {
  if (!current) return [];
  return plan
    .filter((candidate) => candidate.exerciseId === current.exerciseId)
    .map((candidate, index) => ({
      id: candidate.id,
      stepIndex: candidate.index,
      number: index + 1,
      warmup: candidate.set.kind === "warmup",
      done: isStepDone(state, candidate),
      selected: candidate.index === current.index,
    }));
}
