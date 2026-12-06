import { z } from "zod";
import { IsoDateTimeSchema, NullableIsoDateTimeSchema } from "../common/datetime";

/**
 * `completed` is the terminal state of a finite loop whose last entry has been
 * consumed. Cyclic loops never become `completed`.
 */
export const RoutineStatusSchema = z.enum(["active", "archived", "completed"]);
export type RoutineStatus = z.infer<typeof RoutineStatusSchema>;

/**
 * One ordered slot of a loop. The same workout template may appear several
 * times, hence a stable `id` distinct from `workoutTemplateId`.
 */
export const RoutineEntrySchema = z.object({
  id: z.string().min(1),
  workoutTemplateId: z.string().min(1),
});
export type RoutineEntry = z.infer<typeof RoutineEntrySchema>;

export const RoutineDataBaseSchema = z.object({
  name: z.string().trim().min(1).max(120),
  status: RoutineStatusSchema.default("active"),
  isCyclic: z.boolean().default(false),
  /** Ordered entries; array order is the loop order. */
  entries: z.array(RoutineEntrySchema).min(1).max(50),
  /** Index of the entry `nextEntry` points at. */
  cursorIndex: z.number().int().nonnegative().default(0),
  /** Number of complete tours already performed. */
  cycleCount: z.number().int().nonnegative().default(0),
});
export type RoutineDataBase = z.infer<typeof RoutineDataBaseSchema>;

type RoutineValidationContext = Pick<z.RefinementCtx, "addIssue">;

export function validateRoutine(routine: RoutineDataBase, ctx: RoutineValidationContext): void {
  if (routine.cursorIndex >= routine.entries.length) {
    ctx.addIssue({
      code: "custom",
      message: "cursorIndex must point inside entries.",
      path: ["cursorIndex"],
    });
  }
}

export const RoutineDataSchema = RoutineDataBaseSchema.superRefine(validateRoutine);
export type RoutineData = z.infer<typeof RoutineDataSchema>;

export const RoutineDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: RoutineStatusSchema,
  isCyclic: z.boolean(),
  entries: z.array(RoutineEntrySchema),
  cursorIndex: z.number().int().nonnegative(),
  cycleCount: z.number().int().nonnegative(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
  deletedAt: NullableIsoDateTimeSchema,
});
export type RoutineDto = z.infer<typeof RoutineDtoSchema>;

export const RoutineListResponseSchema = z.object({
  data: z.array(RoutineDtoSchema),
});
export type RoutineListResponse = z.infer<typeof RoutineListResponseSchema>;
