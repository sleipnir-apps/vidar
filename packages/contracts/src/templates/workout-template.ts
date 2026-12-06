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

/**
 * One planned set. `restSec` is the rest applied after this set; when null the
 * exercise-level default is used. Arrays (`blocks`, `items`, `sets`) carry the
 * ordering, so no redundant position field is stored.
 */
export const TemplateSetSchema = z.object({
  id: z.string().min(1),
  kind: TemplateSetKindSchema,
  restSec: z.number().int().nonnegative().nullable().default(null),
  target: SetTargetSchema,
});
export type TemplateSet = z.infer<typeof TemplateSetSchema>;

/** One exercise inside a block. */
export const TemplateItemSchema = z.object({
  id: z.string().min(1),
  exerciseId: z.string().min(1),
  note: z.string().max(500).nullable().default(null),
  /** Default rest between sets for this exercise; a set may override it. */
  restSec: z.number().int().nonnegative().nullable().default(null),
  fallbackVariantId: z.string().min(1).nullable().default(null),
  sets: z.array(TemplateSetSchema).min(1).max(50),
});
export type TemplateItem = z.infer<typeof TemplateItemSchema>;

export const TemplateBlockKindSchema = z.enum(["single", "superset", "circuit"]);
export type TemplateBlockKind = z.infer<typeof TemplateBlockKindSchema>;

export const TemplateBlockSchema = z
  .object({
    id: z.string().min(1),
    kind: TemplateBlockKindSchema,
    rounds: z.number().int().min(1).max(50),
    /** Rest taken after each complete round of a superset or circuit. */
    restAfterBlockSec: z.number().int().nonnegative().default(0),
    items: z.array(TemplateItemSchema).min(1).max(20),
  })
  .superRefine((block, ctx) => {
    if (block.kind === "single" && block.items.length !== 1) {
      ctx.addIssue({
        code: "custom",
        message: "A single block must contain exactly one exercise.",
        path: ["items"],
      });
    }
    if (block.kind === "single" && block.rounds !== 1) {
      ctx.addIssue({
        code: "custom",
        message: "A single block must have exactly one round.",
        path: ["rounds"],
      });
    }
    if (block.kind === "superset" && block.items.length < 2) {
      ctx.addIssue({
        code: "custom",
        message: "A superset must contain at least two exercises.",
        path: ["items"],
      });
    }
    if (block.kind === "circuit" && block.items.length < 3) {
      ctx.addIssue({
        code: "custom",
        message: "A circuit must contain at least three exercises.",
        path: ["items"],
      });
    }
  });
export type TemplateBlock = z.infer<typeof TemplateBlockSchema>;

export const WorkoutTemplateDataSchema = z.object({
  name: z.string().trim().min(1).max(120),
  note: z.string().max(4000).nullable().default(null),
  blocks: z.array(TemplateBlockSchema).min(1).max(50),
});
export type WorkoutTemplateData = z.infer<typeof WorkoutTemplateDataSchema>;

export const WorkoutTemplateDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  note: z.string().nullable(),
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
