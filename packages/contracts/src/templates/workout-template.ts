import { z } from "zod";
import { IsoDateTimeSchema, NullableIsoDateTimeSchema } from "../common/datetime";
import { PaginationMetaSchema } from "../common/pagination";
import type { TrackingType } from "../exercises/exercise";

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

/**
 * Shape rules shared by the stored block and the creation payload. Messages are
 * French because they are returned verbatim by the API (422).
 */
export function validateBlockShape(
  block: { kind: TemplateBlockKind; rounds: number; items: unknown[] },
  ctx: Pick<z.RefinementCtx, "addIssue">
): void {
  if (block.kind === "single" && block.items.length !== 1) {
    ctx.addIssue({
      code: "custom",
      message: "Un bloc simple doit contenir exactement un exercice.",
      path: ["items"],
    });
  }
  if (block.kind === "single" && block.rounds !== 1) {
    ctx.addIssue({
      code: "custom",
      message: "Un bloc simple doit avoir exactement un tour.",
      path: ["rounds"],
    });
  }
  if (block.kind === "superset" && block.items.length < 2) {
    ctx.addIssue({
      code: "custom",
      message: "Un superset doit contenir au moins deux exercices.",
      path: ["items"],
    });
  }
  if (block.kind === "circuit" && block.items.length < 3) {
    ctx.addIssue({
      code: "custom",
      message: "Un circuit doit contenir au moins trois exercices.",
      path: ["items"],
    });
  }
}

export const TemplateBlockSchema = z
  .object({
    id: z.string().min(1),
    kind: TemplateBlockKindSchema,
    rounds: z.number().int().min(1).max(50),
    /** Rest taken after each complete round of a superset or circuit. */
    restAfterBlockSec: z.number().int().nonnegative().default(0),
    items: z.array(TemplateItemSchema).min(1).max(20),
  })
  .superRefine(validateBlockShape);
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
  meta: PaginationMetaSchema.optional(),
});
export type WorkoutTemplateListResponse = z.infer<typeof WorkoutTemplateListResponseSchema>;

// ── creation payload (REST API and MCP) ─────────────────────────────────────

/**
 * The API generates ids, so the creation payload only carries values. Target
 * fields are flat (`targetReps`…) to keep error paths readable; the service
 * maps them onto the stored `target` object.
 */
export const CreateTemplateSetInputSchema = z.object({
  kind: TemplateSetKindSchema.describe(
    "`warmup` pour une série d'échauffement, `work` pour une série de travail."
  ).default("work"),
  restSec: z
    .number({ error: "Le repos doit être un nombre de secondes." })
    .int({ error: "Le repos doit être un entier de secondes." })
    .nonnegative({ error: "Le repos ne peut pas être négatif." })
    .nullable()
    .describe("Repos après cette série, en secondes ; null pour le repos de l'exercice.")
    .default(null),
  targetReps: z
    .number({ error: "targetReps doit être un nombre entier." })
    .int({ error: "targetReps doit être un entier." })
    .positive({ error: "targetReps doit être strictement positif." })
    .nullable()
    .describe(
      "Nombre de répétitions visé. Utilisé pour les types `weight_reps`, `bodyweight_reps` et `reps`."
    )
    .default(null),
  targetWeightKg: z
    .number({ error: "targetWeightKg doit être un nombre." })
    .finite({ error: "targetWeightKg doit être un nombre fini." })
    .nullable()
    .describe(
      "Charge visée en kilogrammes (négative pour une assistance). Utilisée pour `weight_reps` et " +
        "`bodyweight_reps` ; doit rester null pour les autres types."
    )
    .default(null),
  targetDurationSec: z
    .number({ error: "targetDurationSec doit être un nombre entier." })
    .int({ error: "targetDurationSec doit être un entier." })
    .positive({ error: "targetDurationSec doit être strictement positif." })
    .nullable()
    .describe("Durée visée en secondes. Utilisée uniquement pour les exercices de type `duration`.")
    .default(null),
  targetDistanceM: z
    .number({ error: "targetDistanceM doit être un nombre." })
    .positive({ error: "targetDistanceM doit être strictement positif." })
    .nullable()
    .describe(
      "Distance visée en mètres. Utilisée uniquement pour les exercices de type `distance`."
    )
    .default(null),
});
export type CreateTemplateSetInput = z.infer<typeof CreateTemplateSetInputSchema>;

export const CreateTemplateItemInputSchema = z.object({
  exerciseId: z
    .string({ error: "exerciseId doit être une chaîne." })
    .min(1, "L'identifiant de l'exercice est obligatoire.")
    .describe(
      "Identifiant d'un exercice du catalogue (4 chiffres) ou UUID d'un exercice perso, " +
        "obtenu avec `search_exercises`."
    ),
  fallbackVariantId: z
    .string({ error: "fallbackVariantId doit être une chaîne." })
    .min(1, "L'identifiant de variante est vide.")
    .nullable()
    .describe("Variante de repli de l'utilisateur, ou null.")
    .default(null),
  note: z
    .string({ error: "La note doit être une chaîne." })
    .max(500)
    .nullable()
    .describe("Consigne libre pour cet exercice dans la séance.")
    .default(null),
  restSec: z
    .number({ error: "Le repos doit être un nombre de secondes." })
    .int({ error: "Le repos doit être un entier de secondes." })
    .nonnegative({ error: "Le repos ne peut pas être négatif." })
    .nullable()
    .describe("Repos par défaut entre les séries de cet exercice, en secondes.")
    .default(null),
  sets: z
    .array(CreateTemplateSetInputSchema)
    .min(1, "Au moins une série est requise.")
    .max(50, "Un exercice ne peut pas dépasser 50 séries.")
    .describe(
      "Séries prévues, dans l'ordre. Au moins une série de travail avec une cible positive."
    ),
});
export type CreateTemplateItemInput = z.infer<typeof CreateTemplateItemInputSchema>;

export const CreateTemplateBlockInputSchema = z
  .object({
    kind: z
      .enum(TemplateBlockKindSchema.options, {
        error: "kind doit valoir single, superset ou circuit.",
      })
      .describe(
        "`single` = exactement 1 exercice et 1 tour ; `superset` = 2 à 3 exercices ; " +
          "`circuit` = au moins 3 exercices."
      ),
    restAfterBlockSec: z
      .number({ error: "Le repos de bloc doit être un nombre de secondes." })
      .int({ error: "Le repos de bloc doit être un entier." })
      .nonnegative({ error: "Le repos de bloc ne peut pas être négatif." })
      .describe("Repos après chaque tour d'un superset ou circuit, en secondes.")
      .default(0),
    rounds: z
      .number({ error: "Le nombre de tours doit être un nombre." })
      .int({ error: "Le nombre de tours doit être un entier." })
      .min(1, "Le nombre de tours doit être au moins 1.")
      .max(50, "Le nombre de tours ne peut pas dépasser 50.")
      .describe("Nombre de tours du bloc ; doit valoir 1 pour un bloc simple.")
      .default(1),
    items: z
      .array(CreateTemplateItemInputSchema)
      .min(1, "Un bloc doit contenir au moins un exercice.")
      .max(20, "Un bloc ne peut pas dépasser 20 exercices.")
      .describe("Exercices du bloc, dans l'ordre."),
  })
  .superRefine(validateBlockShape);
export type CreateTemplateBlockInput = z.infer<typeof CreateTemplateBlockInputSchema>;

/** Target fields accepted by a creation payload for each tracking type. */
export const TRACKING_TARGET_FIELDS: Readonly<
  Record<TrackingType, readonly (keyof CreateTemplateSetInput)[]>
> = {
  weight_reps: ["targetReps", "targetWeightKg"],
  bodyweight_reps: ["targetReps", "targetWeightKg"],
  reps: ["targetReps"],
  duration: ["targetDurationSec"],
  distance: ["targetDistanceM"],
};

/** True when at least one target value can be used for this set. */
export function hasPositiveTarget(target: {
  reps?: number | null;
  weightKg?: number | null;
  durationSec?: number | null;
  distanceM?: number | null;
}): boolean {
  return (
    (target.reps ?? 0) > 0 ||
    (target.weightKg ?? 0) > 0 ||
    (target.durationSec ?? 0) > 0 ||
    (target.distanceM ?? 0) > 0
  );
}

function validateCreateSets(
  data: {
    blocks: Array<{
      items: Array<{
        sets: Array<{
          kind: TemplateSetKind;
          targetReps: number | null;
          targetWeightKg: number | null;
          targetDurationSec: number | null;
          targetDistanceM: number | null;
        }>;
      }>;
    }>;
  },
  ctx: Pick<z.RefinementCtx, "addIssue">
): void {
  data.blocks.forEach((block, blockIndex) => {
    block.items.forEach((item, itemIndex) => {
      item.sets.forEach((set, setIndex) => {
        if (set.kind !== "work") return;
        if (
          hasPositiveTarget({
            reps: set.targetReps,
            weightKg: set.targetWeightKg,
            durationSec: set.targetDurationSec,
            distanceM: set.targetDistanceM,
          })
        ) {
          return;
        }
        ctx.addIssue({
          code: "custom",
          message:
            "Une série de travail doit avoir au moins une valeur cible strictement positive.",
          path: ["blocks", blockIndex, "items", itemIndex, "sets", setIndex],
        });
      });
    });
  });
}

/**
 * Body of `POST /workout-templates` (and the MCP `create_workout_template`
 * tool). The service adds the checks that need the exercise catalog:
 * existence and target fields allowed by the exercise `trackingType`.
 */
export const CreateWorkoutTemplateInputSchema = z
  .object({
    /** Optional idempotency key: replaying it returns the same template. */
    clientRequestId: z
      .string({ error: "clientRequestId doit être une chaîne." })
      .min(1, "clientRequestId est vide.")
      .max(120, "clientRequestId est trop long.")
      .optional()
      .describe(
        "Clé d'idempotence facultative : rejouer le même identifiant renvoie la séance déjà créée."
      ),
    name: z
      .string({ error: "Le nom doit être une chaîne." })
      .trim()
      .min(1, "Le nom est obligatoire.")
      .max(120, "Le nom ne peut pas dépasser 120 caractères.")
      .describe("Nom de la séance modèle, par exemple « Push du lundi »."),
    note: z
      .string({ error: "La note doit être une chaîne." })
      .max(4000, "La note est trop longue.")
      .nullable()
      .describe("Note libre sur la séance, ou null.")
      .default(null),
    blocks: z
      .array(CreateTemplateBlockInputSchema, { error: "blocks doit être un tableau." })
      .min(1, "Au moins un exercice est requis.")
      .max(50, "Une séance modèle ne peut pas dépasser 50 blocs.")
      .describe("Blocs ordonnés de la séance ; au moins un exercice au total."),
  })
  .superRefine(validateCreateSets);
export type CreateWorkoutTemplateInput = z.infer<typeof CreateWorkoutTemplateInputSchema>;
