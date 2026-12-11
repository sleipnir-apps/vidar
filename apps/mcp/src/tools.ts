import { z } from "zod";
import {
  CreateWorkoutTemplateInputSchema,
  TrackingTypeSchema,
  WorkoutTemplateDtoSchema,
  type TrackingType,
  type WorkoutTemplateDto,
} from "@template/contracts";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { VidarApiError, type VidarClient } from "./client";

const ExerciseListResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      trackingType: TrackingTypeSchema,
      equipment: z.string(),
      muscleGroup: z.string(),
    })
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

const ExerciseDetailSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  bodyPart: z.string(),
  equipment: z.string(),
  target: z.string(),
  muscleGroup: z.string(),
  secondaryMuscles: z.array(z.string()),
  trackingType: TrackingTypeSchema,
  instructions: z.string(),
  instructionSteps: z.array(z.string()),
});
type ExerciseDetail = z.infer<typeof ExerciseDetailSchema>;

const TemplateListResponseSchema = z.object({
  data: z.array(WorkoutTemplateDtoSchema),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});

const RoutineListResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      status: z.string(),
      isCyclic: z.boolean(),
      entries: z.array(z.object({ id: z.string(), workoutTemplateId: z.string() })),
      cursorIndex: z.number(),
      cycleCount: z.number(),
    })
  ),
  meta: z.object({ total: z.number(), page: z.number(), limit: z.number() }),
});
type RoutineSummary = z.infer<typeof RoutineListResponseSchema>["data"][number];

/** Compact exercise summary returned by `search_exercises`. */
function compactExercise(exercise: z.infer<typeof ExerciseListResponseSchema>["data"][number]) {
  return {
    id: exercise.id,
    name: exercise.name,
    trackingType: exercise.trackingType,
    equipment: exercise.equipment,
    muscleGroup: exercise.muscleGroup,
  };
}

/** Compact template summary returned by `list_workout_templates`. */
function compactTemplate(template: WorkoutTemplateDto) {
  const exerciseCount = template.blocks.reduce((total, block) => total + block.items.length, 0);
  return {
    id: template.id,
    name: template.name,
    note: template.note,
    blockCount: template.blocks.length,
    exerciseCount,
    updatedAt: template.updatedAt,
  };
}

function jsonResult(value: unknown): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(value) }],
  };
}

function errorResult(error: unknown): CallToolResult {
  if (error instanceof VidarApiError) {
    return {
      isError: true,
      content: [{ type: "text", text: JSON.stringify(error.body ?? { status: error.status }) }],
    };
  }
  return {
    isError: true,
    content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }],
  };
}

export const searchExercisesInput = {
  query: z
    .string()
    .max(120)
    .optional()
    .describe(
      "Recherche libre sur le nom, insensible aux accents (« developpe » trouve « développé »)."
    ),
  trackingType: TrackingTypeSchema.optional().describe(
    "Filtre par mode de suivi, pour choisir une cible cohérente dans create_workout_template."
  ),
  equipment: z
    .string()
    .optional()
    .describe("Matériel exact, par exemple « barre » ou « haltère »."),
  muscle: z
    .string()
    .optional()
    .describe("Muscle ciblé ou muscle secondaire, par exemple « pectoraux »."),
  bodyPart: z.string().optional().describe("Partie du corps exacte, par exemple « poitrine »."),
  page: z.number().int().positive().default(1).describe("Numéro de page (1-based)."),
  limit: z.number().int().positive().max(50).default(20).describe("Nombre de résultats (max 50)."),
};

export const searchExercisesDescription =
  "Recherche des exercices du catalogue et des exercices perso de l'utilisateur. " +
  "À appeler AVANT create_workout_template pour obtenir les `exerciseId` et le `trackingType` " +
  "de chaque mouvement : les champs cible autorisés dépendent de ce trackingType. " +
  "Renvoie id, nom, trackingType, matériel et groupe musculaire.";

export interface SearchExercisesInput {
  query?: string;
  trackingType?: TrackingType;
  equipment?: string;
  muscle?: string;
  bodyPart?: string;
  page: number;
  limit: number;
}

/** `search_exercises` handler. */
export async function searchExercises(
  client: VidarClient,
  input: SearchExercisesInput
): Promise<CallToolResult> {
  try {
    const response = ExerciseListResponseSchema.parse(
      await client.get("/exercises", {
        search: input.query,
        trackingType: input.trackingType,
        equipment: input.equipment,
        muscle: input.muscle,
        bodyPart: input.bodyPart,
        page: input.page,
        limit: input.limit,
      })
    );
    return jsonResult({
      total: response.meta.total,
      page: response.meta.page,
      limit: response.meta.limit,
      exercises: response.data.map(compactExercise),
    });
  } catch (error) {
    return errorResult(error);
  }
}

export const getExerciseInput = {
  exerciseId: z.string().min(1).describe("Identifiant de l'exercice (4 chiffres ou UUID perso)."),
};

export const getExerciseDescription =
  "Renvoie la fiche complète d'un exercice : consignes, muscles et `trackingType`. " +
  "Utiliser après search_exercises pour vérifier qu'un exercice convient.";

/** `get_exercise` handler. */
export async function getExercise(
  client: VidarClient,
  input: { exerciseId: string }
): Promise<CallToolResult> {
  try {
    const exercise = ExerciseDetailSchema.parse(
      await client.get(`/exercises/${encodeURIComponent(input.exerciseId)}`)
    );
    return jsonResult(exercise satisfies ExerciseDetail);
  } catch (error) {
    return errorResult(error);
  }
}

export const listTrainingTemplatesInput = {
  page: z.number().int().positive().default(1).describe("Numéro de page (1-based)."),
  limit: z.number().int().positive().max(50).default(20).describe("Nombre de résultats (max 50)."),
};

export const listWorkoutTemplatesDescription =
  "Liste les séances modèles de l'utilisateur, de la plus récente à la plus ancienne. " +
  "Utiliser pour retrouver un modèle existant avant de le consulter avec get_workout_template.";

/** `list_workout_templates` handler. */
export async function listWorkoutTemplates(
  client: VidarClient,
  input: { page: number; limit: number }
): Promise<CallToolResult> {
  try {
    const response = TemplateListResponseSchema.parse(
      await client.get("/workout-templates", { page: input.page, limit: input.limit })
    );
    return jsonResult({
      total: response.meta.total,
      page: response.meta.page,
      limit: response.meta.limit,
      templates: response.data.map(compactTemplate),
    });
  } catch (error) {
    return errorResult(error);
  }
}

export const getWorkoutTemplateInput = {
  templateId: z.string().min(1).describe("Identifiant UUID de la séance modèle."),
};

export const getWorkoutTemplateDescription =
  "Renvoie une séance modèle complète : blocs, exercices et séries prévues. " +
  "Utiliser list_workout_templates si l'identifiant est inconnu.";

/** `get_workout_template` handler. */
export async function getWorkoutTemplate(
  client: VidarClient,
  input: { templateId: string }
): Promise<CallToolResult> {
  try {
    const template = WorkoutTemplateDtoSchema.parse(
      await client.get(`/workout-templates/${encodeURIComponent(input.templateId)}`)
    );
    return jsonResult(template);
  } catch (error) {
    return errorResult(error);
  }
}

export const createWorkoutTemplateDescription =
  "Crée une séance modèle complète dans Vidar. Appeler d'abord search_exercises pour obtenir " +
  "les `exerciseId`, puis vérifier le `trackingType` de chaque exercice : " +
  "`weight_reps` et `bodyweight_reps` utilisent `targetReps` et `targetWeightKg` ; " +
  "`reps` utilise `targetReps` ; `duration` utilise `targetDurationSec` ; " +
  "`distance` utilise `targetDistanceM`. Les autres champs cible doivent rester null. " +
  "Chaque bloc `single` a exactement 1 exercice, `superset` 2 à 3, `circuit` au moins 3. " +
  "Chaque série de travail doit avoir au moins une cible strictement positive. " +
  "Fournir `clientRequestId` pour qu'un nouvel essai ne crée pas de doublon. " +
  "Les erreurs de validation du backend (422) sont renvoyées telles quelles avec le chemin du champ.";

/** `create_workout_template` handler. */
export async function createWorkoutTemplate(
  client: VidarClient,
  input: unknown
): Promise<CallToolResult> {
  const parsed = CreateWorkoutTemplateInputSchema.safeParse(input);
  if (!parsed.success) {
    return jsonResult({
      error: {
        code: "VALIDATION_ERROR",
        message: "La séance modèle est invalide.",
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.reduce<string>(
            (path, segment) =>
              typeof segment === "number"
                ? `${path}[${segment}]`
                : path
                  ? `${path}.${String(segment)}`
                  : String(segment),
            ""
          ),
          message: issue.message,
        })),
      },
    });
  }

  try {
    const template = WorkoutTemplateDtoSchema.parse(
      await client.post("/workout-templates", parsed.data)
    );
    return jsonResult({ created: true, template });
  } catch (error) {
    return errorResult(error);
  }
}

export const listLoopsInput = {
  page: z.number().int().positive().default(1).describe("Numéro de page (1-based)."),
  limit: z.number().int().positive().max(50).default(20).describe("Nombre de résultats (max 50)."),
};

export const listLoopsDescription =
  "Liste les boucles d'entraînement (routines) de l'utilisateur avec leur statut " +
  "(`active`, `archived`, `completed`) et l'ordre de leurs séances modèles. Lecture seule.";

/** `list_loops` handler. */
export async function listLoops(
  client: VidarClient,
  input: { page: number; limit: number }
): Promise<CallToolResult> {
  try {
    const response = RoutineListResponseSchema.parse(
      await client.get("/loops", { page: input.page, limit: input.limit })
    );
    return jsonResult({
      total: response.meta.total,
      page: response.meta.page,
      limit: response.meta.limit,
      loops: response.data,
    });
  } catch (error) {
    return errorResult(error);
  }
}

function compactLoop(loop: RoutineSummary) {
  return {
    id: loop.id,
    name: loop.name,
    isCyclic: loop.isCyclic,
    currentEntryIndex: loop.cursorIndex,
    cycleCount: loop.cycleCount,
    entries: loop.entries,
  };
}

export const getActiveLoopDescription =
  "Renvoie la boucle d'entraînement active de l'utilisateur (statut `active`), avec la séance " +
  "courante et l'ordre des séances. Renvoie `{ activeLoop: null }` si aucune boucle n'est active. " +
  "Lecture seule.";

/** `get_active_loop` handler: picks the active routine from the loop list. */
export async function getActiveLoop(client: VidarClient): Promise<CallToolResult> {
  try {
    const response = RoutineListResponseSchema.parse(
      await client.get("/loops", { page: 1, limit: 100 })
    );
    const active = response.data.find((loop) => loop.status === "active");
    return jsonResult({ activeLoop: active ? compactLoop(active) : null });
  } catch (error) {
    return errorResult(error);
  }
}

/** Registers every read/create tool on the MCP server. */
export function registerTools(server: McpServer, client: VidarClient): void {
  server.registerTool(
    "search_exercises",
    {
      title: "Rechercher des exercices",
      description: searchExercisesDescription,
      inputSchema: searchExercisesInput,
      annotations: { readOnlyHint: true },
    },
    (input) => searchExercises(client, input)
  );

  server.registerTool(
    "get_exercise",
    {
      title: "Consulter un exercice",
      description: getExerciseDescription,
      inputSchema: getExerciseInput,
      annotations: { readOnlyHint: true },
    },
    (input) => getExercise(client, input)
  );

  server.registerTool(
    "list_workout_templates",
    {
      title: "Lister les séances modèles",
      description: listWorkoutTemplatesDescription,
      inputSchema: listTrainingTemplatesInput,
      annotations: { readOnlyHint: true },
    },
    (input) => listWorkoutTemplates(client, input)
  );

  server.registerTool(
    "get_workout_template",
    {
      title: "Consulter une séance modèle",
      description: getWorkoutTemplateDescription,
      inputSchema: getWorkoutTemplateInput,
      annotations: { readOnlyHint: true },
    },
    (input) => getWorkoutTemplate(client, input)
  );

  server.registerTool(
    "create_workout_template",
    {
      title: "Créer une séance modèle",
      description: createWorkoutTemplateDescription,
      inputSchema: CreateWorkoutTemplateInputSchema,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    (input) => createWorkoutTemplate(client, input)
  );

  server.registerTool(
    "list_loops",
    {
      title: "Lister les boucles",
      description: listLoopsDescription,
      inputSchema: listLoopsInput,
      annotations: { readOnlyHint: true },
    },
    (input) => listLoops(client, input)
  );

  server.registerTool(
    "get_active_loop",
    {
      title: "Consulter la boucle active",
      description: getActiveLoopDescription,
      annotations: { readOnlyHint: true },
    },
    () => getActiveLoop(client)
  );
}
