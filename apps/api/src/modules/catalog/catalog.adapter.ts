import { z } from "zod";
import { join } from "node:path";
import { ExerciseTypeSchema, IsoDateTimeSchema, TrackingTypeSchema } from "@template/contracts";
import { env } from "../../config/env";
import type { CatalogCorrection, RawCatalogExercise } from "./catalog.types";

/**
 * Adapter boundary: the importer only knows this interface, so a future source
 * (CSV, another API, a different language) can be plugged in without touching
 * normalization or Mongo persistence.
 */
export interface ExerciseSourceAdapter {
  readonly name: string;
  load(): Promise<RawCatalogExercise[]>;
}

const RawDatasetExerciseSchema = z
  .object({
    id: z.string().regex(/^\d{4}$/),
    name: z.string().min(1),
    type: ExerciseTypeSchema,
    category: z.string().min(1),
    body_part: z.string().min(1),
    equipment: z.string().min(1),
    instructions: z.string().min(1),
    instruction_steps: z.array(z.string().min(1)),
    muscle_group: z.string().min(1),
    secondary_muscles: z.array(z.string().min(1)),
    target: z.string().min(1),
    media_id: z.string().min(1),
    image: z.string().regex(/^images\/.+\.(jpg|jpeg|png)$/),
    gif_url: z.string().regex(/^videos\/.+\.gif$/),
    attribution: z.string().min(1),
    created_at: IsoDateTimeSchema,
  })
  .strict()
  .refine((exercise) => exercise.category === exercise.body_part, {
    message: "category must equal body_part",
    path: ["category"],
  });

const RawDatasetSchema = z.array(RawDatasetExerciseSchema).superRefine((exercises, ctx) => {
  const seen = new Set<string>();
  for (const [index, exercise] of exercises.entries()) {
    if (seen.has(exercise.id)) {
      ctx.addIssue({
        code: "custom",
        message: `Duplicate exercise id ${exercise.id}`,
        path: [index, "id"],
      });
    }
    seen.add(exercise.id);
  }
});

export class VidarDatasetAdapter implements ExerciseSourceAdapter {
  readonly name = "vidar-dataset-json";

  constructor(private readonly datasetDir: string = env.DATASET_DIR) {}

  async load(): Promise<RawCatalogExercise[]> {
    const path = join(this.datasetDir, "data", "exercises.fr.json");
    const file = Bun.file(path);
    if (!(await file.exists())) {
      throw new Error(`Exercise dataset not found: ${path}`);
    }

    const parsed = RawDatasetSchema.safeParse(await file.json());
    if (!parsed.success) {
      throw new Error(`Invalid exercise dataset (${path}): ${parsed.error.message}`);
    }

    return parsed.data.map((exercise) => ({
      id: exercise.id,
      name: exercise.name,
      type: exercise.type,
      bodyPart: exercise.body_part,
      equipment: exercise.equipment,
      instructions: exercise.instructions,
      instructionSteps: exercise.instruction_steps,
      muscleGroup: exercise.muscle_group,
      secondaryMuscles: exercise.secondary_muscles,
      target: exercise.target,
      mediaId: exercise.media_id,
      imagePath: exercise.image,
      gifPath: exercise.gif_url,
      attribution: exercise.attribution,
      createdAt: exercise.created_at,
    }));
  }
}

const CatalogCorrectionSchema = z
  .object({
    name: z.string().min(1).optional(),
    type: ExerciseTypeSchema.optional(),
    bodyPart: z.string().min(1).optional(),
    equipment: z.string().min(1).optional(),
    target: z.string().min(1).optional(),
    muscleGroup: z.string().min(1).optional(),
    secondaryMuscles: z.array(z.string().min(1)).optional(),
    trackingType: TrackingTypeSchema.optional(),
    duplicateOf: z
      .string()
      .regex(/^\d{4}$/)
      .nullable()
      .optional(),
    locked: z.boolean().optional(),
  })
  .strict();

const CatalogCorrectionsSchema = z.record(z.string(), CatalogCorrectionSchema);

/** Loads optional manual overrides. Missing file means "no corrections". */
export async function readCatalogCorrections(
  datasetDir: string = env.DATASET_DIR
): Promise<Record<string, CatalogCorrection>> {
  const path = join(datasetDir, "catalog.corrections.json");
  const file = Bun.file(path);
  if (!(await file.exists())) return {};

  const parsed = CatalogCorrectionsSchema.safeParse(await file.json());
  if (!parsed.success) {
    throw new Error(`Invalid catalog corrections (${path}): ${parsed.error.message}`);
  }
  return parsed.data;
}
