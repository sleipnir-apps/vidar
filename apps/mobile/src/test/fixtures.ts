import type { RoutineDataBase, WorkoutTemplateData } from "@template/contracts";

import { newId } from "@/db/rows";

/** A valid single-block template with two work sets and fresh child ids. */
export function templateData(overrides: Partial<WorkoutTemplateData> = {}): WorkoutTemplateData {
  return {
    name: "Full body",
    note: null,
    blocks: [
      {
        id: newId(),
        kind: "single",
        rounds: 1,
        restAfterBlockSec: 0,
        items: [
          {
            id: newId(),
            exerciseId: "exercise-1",
            note: null,
            restSec: 60,
            fallbackVariantId: null,
            sets: [
              {
                id: newId(),
                kind: "work",
                restSec: 90,
                target: { reps: 10, weightKg: 40, durationSec: null, distanceM: null },
              },
              {
                id: newId(),
                kind: "work",
                restSec: null,
                target: { reps: 8, weightKg: 45, durationSec: null, distanceM: null },
              },
            ],
          },
        ],
      },
    ],
    ...overrides,
  };
}

/** A loop over the given template ids with fresh entry ids. */
export function routineData(
  templateIds: string[],
  overrides: Partial<RoutineDataBase> = {}
): RoutineDataBase {
  return {
    name: "Boucle force",
    status: "archived",
    isCyclic: false,
    entries: templateIds.map((workoutTemplateId) => ({
      id: newId(),
      workoutTemplateId,
    })),
    cursorIndex: 0,
    cycleCount: 0,
    ...overrides,
  };
}
