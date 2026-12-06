import { z } from "zod";
import { IsoDateTimeSchema, NullableIsoDateTimeSchema } from "../common/datetime";

export const RoutineStatusSchema = z.enum(["active", "archived"]);
export type RoutineStatus = z.infer<typeof RoutineStatusSchema>;

export const RoutineDataBaseSchema = z.object({
  name: z.string().trim().min(1).max(120),
  status: RoutineStatusSchema.default("active"),
  isCyclic: z.boolean().default(false),
  /** Ordered list of workout template ids. */
  templateIds: z.array(z.string().min(1)).min(1).max(50),
  /** Index of the next session in `templateIds`. */
  nextIndex: z.number().int().nonnegative().default(0),
});
export type RoutineDataBase = z.infer<typeof RoutineDataBaseSchema>;

type RoutineValidationContext = Pick<z.RefinementCtx, "addIssue">;

export function validateRoutine(routine: RoutineDataBase, ctx: RoutineValidationContext): void {
  if (routine.nextIndex >= routine.templateIds.length) {
    ctx.addIssue({
      code: "custom",
      message: "nextIndex must point inside templateIds.",
      path: ["nextIndex"],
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
  templateIds: z.array(z.string()),
  nextIndex: z.number().int().nonnegative(),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
  deletedAt: NullableIsoDateTimeSchema,
});
export type RoutineDto = z.infer<typeof RoutineDtoSchema>;

export const RoutineListResponseSchema = z.object({
  data: z.array(RoutineDtoSchema),
});
export type RoutineListResponse = z.infer<typeof RoutineListResponseSchema>;
