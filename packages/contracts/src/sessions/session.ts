import { z } from "zod";
import { IsoDateTimeSchema, NullableIsoDateTimeSchema } from "../common/datetime";
import { TemplateBlockSchema, TemplateSetKindSchema } from "../templates/workout-template";

export const SessionStatusSchema = z.enum(["in_progress", "completed", "ended_early"]);
export type SessionStatus = z.infer<typeof SessionStatusSchema>;

/** One uninterrupted effort inside a set (a drop set adds a second segment). */
export const PerformedSegmentSchema = z
  .object({
    variantId: z.string().min(1).nullable().default(null),
    reps: z.number().int().nonnegative().nullable().default(null),
    weightKg: z.number().finite().nullable().default(null),
    durationSec: z.number().int().nonnegative().nullable().default(null),
    distanceM: z.number().nonnegative().nullable().default(null),
  })
  .superRefine((segment, ctx) => {
    const values = [segment.reps, segment.weightKg, segment.durationSec, segment.distanceM];
    if (values.every((value) => value === null)) {
      ctx.addIssue({
        code: "custom",
        message: "A segment must record at least one value.",
      });
    }
  });
export type PerformedSegment = z.infer<typeof PerformedSegmentSchema>;

export const PerformedSetSchema = z.object({
  id: z.string().min(1),
  kind: TemplateSetKindSchema,
  segments: z.array(PerformedSegmentSchema).min(1).max(20),
  feeling: z.number().int().min(1).max(5).nullable().default(null),
  rpe: z.number().min(1).max(10).nullable().default(null),
  completedAt: NullableIsoDateTimeSchema,
});
export type PerformedSet = z.infer<typeof PerformedSetSchema>;

export const PerformedExerciseSchema = z.object({
  blockId: z.string().min(1),
  blockIndex: z.number().int().nonnegative(),
  exerciseId: z.string().min(1),
  exerciseName: z.string().min(1),
  position: z.number().int().nonnegative(),
  variantId: z.string().min(1).nullable().default(null),
  note: z.string().max(500).nullable().default(null),
  sets: z.array(PerformedSetSchema).max(50),
});
export type PerformedExercise = z.infer<typeof PerformedExerciseSchema>;

/** Frozen copy of the workout template at session start. */
export const SessionSnapshotSchema = z.object({
  templateId: z.string().min(1).nullable(),
  name: z.string().min(1),
  note: z.string().nullable().default(null),
  blocks: z.array(TemplateBlockSchema).max(50),
});
export type SessionSnapshot = z.infer<typeof SessionSnapshotSchema>;

export const SessionDataBaseSchema = z.object({
  templateId: z.string().min(1).nullable().default(null),
  /** Active loop the session was started from, if any. */
  loopId: z.string().min(1).nullable().default(null),
  /** Entry of that loop the session was launched for. */
  loopEntryId: z.string().min(1).nullable().default(null),
  status: SessionStatusSchema,
  startedAt: IsoDateTimeSchema,
  endedAt: NullableIsoDateTimeSchema,
  /** Whether this session consumes the loop cursor when it completes. */
  countedInLoop: z.boolean().default(false),
  snapshot: SessionSnapshotSchema,
  performed: z.array(PerformedExerciseSchema).max(100).default([]),
  notes: z.string().max(4000).nullable().default(null),
  restEndsAt: NullableIsoDateTimeSchema,
  /** Step currently shown in live mode (index into the derived plan). */
  currentStepIndex: z.number().int().nonnegative().default(0),
  /** Validated step whose rating sheet is still waiting for "OK". */
  pendingRating: z.number().int().nonnegative().nullable().default(null),
  /** Rest started by the last validated step, kept for the progress bar. */
  restDurationSec: z.number().int().nonnegative().nullable().default(null),
  restStepIndex: z.number().int().nonnegative().nullable().default(null),
  /** Time spent paused; always 0 until a pause feature exists. */
  pausedMs: z.number().int().nonnegative().default(0),
  /**
   * Exercises the user skipped during the session. They stay in the snapshot
   * and in the template, but are hidden from the live plan so the next session
   * pre-fills from the previous session that actually trained them.
   */
  skippedExerciseIds: z.array(z.string().min(1)).max(50).default([]),
});
export type SessionDataBase = z.infer<typeof SessionDataBaseSchema>;

export function validateSession(session: SessionDataBase, ctx: z.RefinementCtx): void {
  if (session.status !== "in_progress" && session.endedAt === null) {
    ctx.addIssue({
      code: "custom",
      message: "A finished session must have endedAt.",
      path: ["endedAt"],
    });
  }
  if (session.loopEntryId !== null && session.loopId === null) {
    ctx.addIssue({
      code: "custom",
      message: "A session entry requires a loop.",
      path: ["loopId"],
    });
  }
}

export const SessionDataSchema = SessionDataBaseSchema.superRefine(validateSession);
export type SessionData = z.infer<typeof SessionDataSchema>;

export const SessionDtoSchema = z.object({
  id: z.string(),
  templateId: z.string().nullable(),
  loopId: z.string().nullable(),
  loopEntryId: z.string().nullable(),
  status: SessionStatusSchema,
  startedAt: IsoDateTimeSchema,
  endedAt: NullableIsoDateTimeSchema,
  countedInLoop: z.boolean(),
  snapshot: SessionSnapshotSchema,
  performed: z.array(PerformedExerciseSchema),
  notes: z.string().nullable(),
  restEndsAt: NullableIsoDateTimeSchema,
  currentStepIndex: z.number().int().nonnegative(),
  pendingRating: z.number().int().nonnegative().nullable(),
  restDurationSec: z.number().int().nonnegative().nullable(),
  restStepIndex: z.number().int().nonnegative().nullable(),
  pausedMs: z.number().int().nonnegative(),
  skippedExerciseIds: z.array(z.string().min(1)),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
  deletedAt: NullableIsoDateTimeSchema,
});
export type SessionDto = z.infer<typeof SessionDtoSchema>;

export const SessionListResponseSchema = z.object({
  data: z.array(SessionDtoSchema),
});
export type SessionListResponse = z.infer<typeof SessionListResponseSchema>;
