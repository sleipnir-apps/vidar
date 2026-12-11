import { describe, expect, it } from "bun:test";
import {
  CreateApiTokenInputSchema,
  CreateWorkoutTemplateInputSchema,
  ExerciseFiltersSchema,
  RoutineDataSchema,
  SessionDataSchema,
  SyncPushInputSchema,
  UpdateCustomExerciseInputSchema,
  UpdateExerciseVariantInputSchema,
  WorkoutTemplateDataSchema,
} from "../index";

const templateBlock = {
  id: "block-1",
  kind: "single" as const,
  rounds: 1,
  restAfterBlockSec: 0,
  items: [
    {
      id: "exercise-1",
      exerciseId: "0001",
      note: null,
      restSec: 60,
      fallbackVariantId: null,
      sets: [
        {
          id: "set-1",
          kind: "work" as const,
          restSec: null,
          target: { reps: 10, weightKg: 20, durationSec: null, distanceM: null },
        },
      ],
    },
  ],
};

const session = {
  templateId: null,
  loopId: null,
  loopEntryId: null,
  status: "in_progress" as const,
  startedAt: "2025-01-01T10:00:00.000Z",
  endedAt: null,
  countedInLoop: false,
  snapshot: { templateId: null, name: "Free session", note: null, blocks: [] },
  performed: [],
  notes: null,
  restEndsAt: null,
};

describe("ExerciseFiltersSchema", () => {
  it("applies defaults and parses booleans from query strings", () => {
    const filters = ExerciseFiltersSchema.parse({ includeDuplicates: "true" });
    expect(filters).toMatchObject({
      source: "all",
      includeDuplicates: true,
      page: 1,
      limit: 20,
    });
  });

  it("rejects unknown sources and oversized pages", () => {
    expect(ExerciseFiltersSchema.safeParse({ source: "other" }).success).toBe(false);
    expect(ExerciseFiltersSchema.safeParse({ limit: "101" }).success).toBe(false);
  });
});

describe("partial update schemas", () => {
  it("does not re-apply defaults to omitted fields", () => {
    const parsed = UpdateCustomExerciseInputSchema.parse({ name: "New name" });
    expect(parsed).toEqual({ name: "New name" });

    const variant = UpdateExerciseVariantInputSchema.parse({ label: "Close grip" });
    expect(variant).toEqual({ label: "Close grip" });
  });
});

describe("WorkoutTemplateDataSchema", () => {
  it("accepts a valid single block", () => {
    expect(
      WorkoutTemplateDataSchema.safeParse({ name: "Push", blocks: [templateBlock] }).success
    ).toBe(true);
  });

  it("rejects a single block with several exercises or rounds", () => {
    const several = {
      ...templateBlock,
      items: [templateBlock.items[0], templateBlock.items[0]],
    };
    expect(WorkoutTemplateDataSchema.safeParse({ name: "Push", blocks: [several] }).success).toBe(
      false
    );
    expect(
      WorkoutTemplateDataSchema.safeParse({
        name: "Push",
        blocks: [{ ...templateBlock, rounds: 3 }],
      }).success
    ).toBe(false);
  });

  it("rejects a superset with a single exercise", () => {
    expect(
      WorkoutTemplateDataSchema.safeParse({
        name: "Push",
        blocks: [{ ...templateBlock, kind: "superset" }],
      }).success
    ).toBe(false);
  });

  it("rejects a circuit with fewer than three exercises", () => {
    expect(
      WorkoutTemplateDataSchema.safeParse({
        name: "Push",
        blocks: [
          {
            ...templateBlock,
            kind: "circuit",
            items: [templateBlock.items[0], templateBlock.items[0]],
          },
        ],
      }).success
    ).toBe(false);
  });
});

describe("RoutineDataSchema", () => {
  it("applies defaults and accepts a valid cursor", () => {
    const parsed = RoutineDataSchema.parse({
      name: "Loop",
      entries: [{ id: "entry-1", workoutTemplateId: "t1" }],
    });
    expect(parsed).toMatchObject({
      status: "active",
      isCyclic: false,
      cursorIndex: 0,
      cycleCount: 0,
    });
  });

  it("rejects a cursor outside the entries", () => {
    expect(
      RoutineDataSchema.safeParse({
        name: "Loop",
        entries: [{ id: "entry-1", workoutTemplateId: "t1" }],
        cursorIndex: 1,
      }).success
    ).toBe(false);
  });
});

describe("SessionDataSchema", () => {
  it("rejects a finished session without endedAt", () => {
    expect(SessionDataSchema.safeParse({ ...session, status: "completed" }).success).toBe(false);
  });

  it("accepts a finished session with endedAt", () => {
    expect(
      SessionDataSchema.safeParse({
        ...session,
        status: "completed",
        endedAt: "2025-01-01T11:00:00.000Z",
      }).success
    ).toBe(true);
  });

  it("rejects a loop entry without a loop", () => {
    expect(SessionDataSchema.safeParse({ ...session, loopEntryId: "entry-1" }).success).toBe(false);
  });

  it("rejects a performed segment without any value", () => {
    expect(
      SessionDataSchema.safeParse({
        ...session,
        performed: [
          {
            blockId: "block-1",
            blockIndex: 0,
            exerciseId: "0001",
            exerciseName: "Bench",
            position: 0,
            variantId: null,
            note: null,
            sets: [
              {
                id: "set-1",
                kind: "work",
                segments: [
                  {
                    variantId: null,
                    reps: null,
                    weightKg: null,
                    durationSec: null,
                    distanceM: null,
                  },
                ],
                feeling: null,
                rpe: null,
                completedAt: null,
              },
            ],
          },
        ],
      }).success
    ).toBe(false);
  });
});

describe("SyncPushInputSchema", () => {
  it("accepts an operation and defaults deletedAt to null", () => {
    const parsed = SyncPushInputSchema.parse({
      clientId: "device-1",
      operations: [
        {
          operationId: "op-1",
          entityType: "exerciseFavorite",
          entityId: "favorite-1",
          action: "create",
          updatedAt: "2025-01-01T10:00:00.000Z",
          payload: { exerciseId: "0001", createdAt: "2025-01-01T09:00:00.000Z" },
        },
      ],
    });

    expect(parsed.operations[0]?.deletedAt).toBeNull();
  });

  it("rejects an empty batch and an unknown entity", () => {
    expect(SyncPushInputSchema.safeParse({ clientId: "device-1", operations: [] }).success).toBe(
      false
    );
    expect(
      SyncPushInputSchema.safeParse({
        clientId: "device-1",
        operations: [
          {
            operationId: "op-2",
            entityType: "unknown",
            entityId: "x",
            action: "update",
            updatedAt: "2025-01-01T10:00:00.000Z",
            payload: {},
          },
        ],
      }).success
    ).toBe(false);
  });
});

describe("CreateWorkoutTemplateInputSchema", () => {
  const validSet = {
    kind: "work" as const,
    targetReps: 10,
    targetWeightKg: 40,
    targetDurationSec: null,
    targetDistanceM: null,
  };

  it("accepts a single block with target values", () => {
    const parsed = CreateWorkoutTemplateInputSchema.safeParse({
      name: "Push",
      blocks: [
        {
          kind: "single",
          rounds: 1,
          items: [{ exerciseId: "0001", sets: [validSet] }],
        },
      ],
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects an empty name, no block, and a work set without a positive target", () => {
    expect(CreateWorkoutTemplateInputSchema.safeParse({ name: " ", blocks: [] }).success).toBe(
      false
    );

    const parsed = CreateWorkoutTemplateInputSchema.safeParse({
      name: "Push",
      blocks: [
        {
          kind: "single",
          rounds: 1,
          items: [
            {
              exerciseId: "0001",
              sets: [{ kind: "work", targetReps: null, targetWeightKg: 0 }],
            },
          ],
        },
      ],
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0]?.path).toEqual(["blocks", 0, "items", 0, "sets", 0]);
    }
  });

  it("enforces the superset and circuit sizes", () => {
    expect(
      CreateWorkoutTemplateInputSchema.safeParse({
        name: "Push",
        blocks: [
          {
            kind: "superset",
            items: [{ exerciseId: "0001", sets: [validSet] }],
          },
        ],
      }).success
    ).toBe(false);
  });
});

describe("CreateApiTokenInputSchema", () => {
  it("accepts known scopes and defaults the expiry to null", () => {
    const parsed = CreateApiTokenInputSchema.parse({
      name: "MCP",
      scopes: ["workouts:read", "workouts:create"],
    });
    expect(parsed.expiresAt).toBeNull();
  });

  it("rejects an empty scope list and an unknown scope", () => {
    expect(CreateApiTokenInputSchema.safeParse({ name: "MCP", scopes: [] }).success).toBe(false);
    expect(
      CreateApiTokenInputSchema.safeParse({ name: "MCP", scopes: ["admin:all"] }).success
    ).toBe(false);
  });
});
