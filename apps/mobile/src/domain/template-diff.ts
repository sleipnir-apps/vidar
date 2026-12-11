import type { TemplateBlock } from "@template/contracts";

export interface TemplateExerciseDiff {
  /** Exercise ids present in the session but not in the template. */
  added: string[];
  /** Exercise ids present in the template but not in the session. */
  removed: string[];
  /** The same exercises no longer appear in the same order. */
  reordered: boolean;
  changed: boolean;
}

function exerciseIds(blocks: TemplateBlock[]): string[] {
  return blocks.flatMap((block) => block.items.map((item) => item.exerciseId));
}

/**
 * Compares only the exercise list, its count and its order. Weights, targets
 * and set counts are deliberately ignored: they change from session to
 * session without the user asking to update the template.
 */
export function diffTemplateExercises(
  templateBlocks: TemplateBlock[],
  sessionBlocks: TemplateBlock[]
): TemplateExerciseDiff {
  const before = exerciseIds(templateBlocks);
  const after = exerciseIds(sessionBlocks);

  const remaining = [...before];
  const added: string[] = [];
  for (const id of after) {
    const position = remaining.indexOf(id);
    if (position >= 0) remaining.splice(position, 1);
    else added.push(id);
  }
  const removed = remaining;

  const commonBefore = before.filter((id) => after.includes(id));
  const commonAfter = after.filter((id) => before.includes(id));
  const reordered =
    commonBefore.length === commonAfter.length &&
    commonBefore.some((id, index) => id !== commonAfter[index]);

  return {
    added,
    removed,
    reordered,
    changed: added.length > 0 || removed.length > 0 || reordered,
  };
}
