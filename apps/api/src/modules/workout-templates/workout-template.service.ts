import type { FastifyInstance } from "fastify";
import type {
  CreateWorkoutTemplateInput,
  TemplateBlock,
  WorkoutTemplateDto,
} from "@template/contracts";
import {
  CreateWorkoutTemplateInputSchema,
  TRACKING_TARGET_FIELDS,
  WorkoutTemplateDtoSchema,
} from "@template/contracts";
import { AppError } from "../../lib/errors/AppError";
import type { PaginatedResponse } from "../../lib/pagination";
import { normalizeText } from "../catalog/catalog.normalizer";
import { ExerciseRepository } from "../exercises/exercise.repository";
import { SyncRepository } from "../sync/sync.repository";
import { toWorkoutTemplateDto } from "../sync/sync.mappers";
import {
  WorkoutTemplateRepository,
  type WorkoutTemplateDocument,
} from "./workout-template.repository";

export interface FieldIssue {
  path: string;
  message: string;
}

const FLAT_TARGET_FIELDS = [
  "targetReps",
  "targetWeightKg",
  "targetDurationSec",
  "targetDistanceM",
] as const;

function formatPath(path: readonly PropertyKey[]): string {
  return path.reduce<string>((result, segment) => {
    if (typeof segment === "number") return `${result}[${segment}]`;
    const key = String(segment);
    return result.length === 0 ? key : `${result}.${key}`;
  }, "");
}

function unprocessable(details: FieldIssue[]): AppError {
  return new AppError("VALIDATION_ERROR", "La séance modèle est invalide.", 422, details);
}

/**
 * Creates complete workout templates from the REST API and the MCP server.
 * The aggregate (blocks, items, sets) gets fresh server-side ids; validation
 * mirrors the mobile editor and adds the checks that need the catalog.
 */
export class WorkoutTemplateService {
  private readonly repository: WorkoutTemplateRepository;
  private readonly exercises: ExerciseRepository;
  private readonly sync: SyncRepository;

  constructor(app: FastifyInstance) {
    this.repository = new WorkoutTemplateRepository(app.db);
    this.exercises = new ExerciseRepository(app.db);
    this.sync = new SyncRepository(app.db);
  }

  async ensureIndexes(): Promise<void> {
    await this.repository.ensureIndexes();
  }

  async create(userId: string, input: unknown): Promise<WorkoutTemplateDto> {
    const parsed = CreateWorkoutTemplateInputSchema.safeParse(input);
    if (!parsed.success) {
      throw unprocessable(
        parsed.error.issues.map((issue) => ({
          path: formatPath(issue.path),
          message: issue.message,
        }))
      );
    }
    const data = parsed.data;

    // Same key, same template: return the stored aggregate without writing.
    if (data.clientRequestId) {
      const existing = await this.repository.findByClientRequestId(userId, data.clientRequestId);
      if (existing) return toWorkoutTemplateDto(existing);
    }

    const details = await this.validateReferences(userId, data);
    if (details.length > 0) throw unprocessable(details);

    const now = new Date();
    const document: WorkoutTemplateDocument = {
      _id: crypto.randomUUID(),
      userId,
      name: data.name,
      nameNormalized: normalizeText(data.name),
      note: data.note,
      blocks: data.blocks.map((block): TemplateBlock => ({
        id: crypto.randomUUID(),
        kind: block.kind,
        rounds: block.rounds,
        restAfterBlockSec: block.restAfterBlockSec,
        items: block.items.map((item) => ({
          id: crypto.randomUUID(),
          exerciseId: item.exerciseId,
          note: item.note,
          restSec: item.restSec,
          fallbackVariantId: item.fallbackVariantId,
          sets: item.sets.map((set) => ({
            id: crypto.randomUUID(),
            kind: set.kind,
            restSec: set.restSec,
            target: {
              reps: set.targetReps,
              weightKg: set.targetWeightKg,
              durationSec: set.targetDurationSec,
              distanceM: set.targetDistanceM,
            },
          })),
        })),
      })),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      // The pull endpoint pages on serverUpdatedAt, so this write reaches
      // every device on its next sync without going through /sync/push.
      serverUpdatedAt: now,
      schemaVersion: 1,
      ...(data.clientRequestId ? { clientRequestId: data.clientRequestId } : {}),
    };

    await this.repository.insert(document);
    return WorkoutTemplateDtoSchema.parse(toWorkoutTemplateDto(document));
  }

  async get(userId: string, id: string): Promise<WorkoutTemplateDto> {
    const document = await this.repository.findById(id, userId);
    if (!document) throw AppError.notFound("Séance modèle introuvable.");
    return toWorkoutTemplateDto(document);
  }

  async list(
    userId: string,
    page: number,
    limit: number
  ): Promise<PaginatedResponse<WorkoutTemplateDto>> {
    const { items, total } = await this.repository.list(userId, page, limit);
    return {
      data: items.map(toWorkoutTemplateDto),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /** Catalog checks: exercise visibility, target coherence and fallback variants. */
  private async validateReferences(
    userId: string,
    data: CreateWorkoutTemplateInput
  ): Promise<FieldIssue[]> {
    const issues: FieldIssue[] = [];

    const exerciseIds = new Set<string>();
    const variantIds = new Set<string>();
    for (const block of data.blocks) {
      for (const item of block.items) {
        exerciseIds.add(item.exerciseId);
        if (item.fallbackVariantId) variantIds.add(item.fallbackVariantId);
      }
    }

    const trackingTypes = await this.exercises.findAccessibleTrackingTypes(
      [...exerciseIds],
      userId
    );
    const knownVariants = new Set(
      (await this.sync.findByIds("exerciseVariant", [...variantIds], userId)).map(
        (document) => document._id
      )
    );

    data.blocks.forEach((block, blockIndex) => {
      block.items.forEach((item, itemIndex) => {
        const itemPath = `blocks[${blockIndex}].items[${itemIndex}]`;
        const trackingType = trackingTypes.get(item.exerciseId);

        if (!trackingType) {
          issues.push({
            path: `${itemPath}.exerciseId`,
            message: `Exercice introuvable : ${item.exerciseId}.`,
          });
        }
        if (item.fallbackVariantId && !knownVariants.has(item.fallbackVariantId)) {
          issues.push({
            path: `${itemPath}.fallbackVariantId`,
            message: `Variante de repli introuvable : ${item.fallbackVariantId}.`,
          });
        }

        if (trackingType) {
          const allowed = new Set<string>(TRACKING_TARGET_FIELDS[trackingType]);
          item.sets.forEach((set, setIndex) => {
            for (const field of FLAT_TARGET_FIELDS) {
              if (set[field] !== null && !allowed.has(field)) {
                issues.push({
                  path: `${itemPath}.sets[${setIndex}].${field}`,
                  message: `Le champ ${field} n'est pas utilisé pour un exercice de type ${trackingType}.`,
                });
              }
            }
          });
        }
      });
    });

    return issues;
  }
}
