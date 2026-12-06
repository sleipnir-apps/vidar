import { z } from "zod";
import { IsoDateTimeSchema, NullableIsoDateTimeSchema } from "../common/datetime";

/** Target values allowed for one set, depending on the exercise tracking type. */
export const SetTargetSchema = z.object({
  reps: z.number().int().nonnegative().nullable().default(null),
  weightKg: z.number().finite().nullable().default(null),
  durationSec: z.number().int().nonnegative().nullable().default(null),
  distanceM: z.number().nonnegative().nullable().default(null),
});
export type SetTarget = z.infer<typeof SetTargetSchema>;

export const TemplateSetKindSchema = z.enum(["warmup", "work"]);
export type TemplateSetKind = z.infer<typeof TemplateSetKindSchema>;

export const TemplateSetSchema = z.object({
  id: z.string().min(1),
  kind: TemplateSetKindSchema,
  target: SetTargetSchema,
});
export type TemplateSet = z.infer<typeof TemplateSetSchema>;

export const TemplateExerciseSchema = z.object({
  id: z.string().min(1),
  exerciseId: z.string().min(1),
  note: z.string().max(500).nullable().default(null),
  restSec: z.number().int().nonnegative().nullable().default(null),
  fallbackVariantId: z.string().min(1).nullable().default(null),
  sets: z.array(TemplateSetSchema).min(1).max(50),
});
export type TemplateExercise = z.infer<typeof TemplateExerciseSchema>;

export const TemplateBlockKindSchema = z.enum(["single", "superset", "circuit"]);
export type TemplateBlockKind = z.infer<typeof TemplateBlockKindSchema>;

export const TemplateBlockSchema = z
  .object({
    id: z.string().min(1),
    kind: TemplateBlockKindSchema,
    rounds: z.number().int().min(1).max(50),
    exercises: z.array(TemplateExerciseSchema).min(1).max(20),
  })
  .superRefine((block, ctx) => {
    if (block.kind === "single" && block.exercises.length !== 1) {
      ctx.addIssue({
        code: "custom",
        message: "A single block must contain exactly one exercise.",
        path: ["exercises"],
      });
    }
    if (block.kind === "single" && block.rounds !== 1) {
      ctx.addIssue({
        code: "custom",
        message: "A single block must have exactly one round.",
        path: ["rounds"],
      });
    }
    if (block.kind === "superset" && block.exercises.length < 2) {
      ctx.addIssue({
        code: "custom",
        message: "A superset must contain at least two exercises.",
        path: ["exercises"],
      });
    }
  });
export type TemplateBlock = z.infer<typeof TemplateBlockSchema>;

export const WorkoutTemplateDataSchema = z.object({
  name: z.string().trim().min(1).max(120),
  blocks: z.array(TemplateBlockSchema).min(1).max(50),
});
export type WorkoutTemplateData = z.infer<typeof WorkoutTemplateDataSchema>;

export const WorkoutTemplateDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  blocks: z.array(TemplateBlockSchema),
  createdAt: IsoDateTimeSchema,
  updatedAt: IsoDateTimeSchema,
  deletedAt: NullableIsoDateTimeSchema,
});
export type WorkoutTemplateDto = z.infer<typeof WorkoutTemplateDtoSchema>;

export const WorkoutTemplateListResponseSchema = z.object({
  data: z.array(WorkoutTemplateDtoSchema),
});
export type WorkoutTemplateListResponse = z.infer<typeof WorkoutTemplateListResponseSchema>;
