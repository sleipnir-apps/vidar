import type { FastifyInstance } from "fastify";
import type {
  CustomExerciseInput,
  ExerciseDto,
  ExerciseFilters,
  ExerciseFilterValuesResponse,
  ExerciseListResponse,
  UpdateCustomExerciseInput,
} from "@template/contracts";
import { AppError } from "../../lib/errors/AppError";
import {
  baseNameKey,
  normalizeEquipment,
  normalizeMuscleGroup,
  normalizeSecondaryMuscles,
  normalizeText,
} from "../catalog/catalog.normalizer";
import {
  buildCustomExerciseDocument,
  ExerciseRepository,
  type ExerciseDocument,
} from "./exercise.repository";
import { toExerciseDto } from "./exercise.mapper";

export class ExerciseService {
  private readonly repository: ExerciseRepository;

  constructor(app: FastifyInstance) {
    this.repository = new ExerciseRepository(app.db);
  }

  async ensureIndexes(): Promise<void> {
    await this.repository.ensureIndexes();
  }

  async list(userId: string, filters: ExerciseFilters): Promise<ExerciseListResponse> {
    const { items, total } = await this.repository.findAll(userId, filters);
    return {
      data: items.map(toExerciseDto),
      meta: {
        page: filters.page,
        limit: filters.limit,
        total,
        totalPages: Math.ceil(total / filters.limit),
      },
    };
  }

  async filterValues(userId: string): Promise<ExerciseFilterValuesResponse> {
    return this.repository.findFilterValues(userId);
  }

  async get(userId: string, id: string): Promise<ExerciseDto> {
    const document = await this.repository.findById(id, userId);
    if (!document) throw AppError.notFound("Exercice introuvable.");
    return toExerciseDto(document);
  }

  async createCustom(userId: string, input: CustomExerciseInput): Promise<ExerciseDto> {
    const now = new Date();
    const document = buildCustomExerciseDocument(crypto.randomUUID(), userId, input, now);
    await this.repository.insertCustom(document);
    return toExerciseDto(document);
  }

  async updateCustom(
    userId: string,
    id: string,
    input: UpdateCustomExerciseInput
  ): Promise<ExerciseDto> {
    const existing = await this.repository.findRawById(id);
    if (!existing) throw AppError.notFound("Exercice introuvable.");
    if (existing.ownerId === null) {
      throw AppError.forbidden("Le catalogue est en lecture seule.");
    }
    if (existing.ownerId !== userId) {
      throw AppError.notFound("Exercice introuvable.");
    }

    const fields: Partial<ExerciseDocument> = {};
    if (input.name !== undefined) {
      fields.name = input.name;
      fields.nameNormalized = normalizeText(input.name);
      fields.baseNameNormalized = baseNameKey(input.name);
    }
    if (input.type !== undefined) fields.type = input.type;
    if (input.bodyPart !== undefined) fields.bodyPart = input.bodyPart;
    if (input.equipment !== undefined) fields.equipment = normalizeEquipment(input.equipment);
    if (input.target !== undefined) fields.target = input.target;
    if (input.muscleGroup !== undefined) {
      fields.muscleGroup = normalizeMuscleGroup(input.muscleGroup);
    }
    if (input.secondaryMuscles !== undefined) {
      fields.secondaryMuscles = normalizeSecondaryMuscles(input.secondaryMuscles);
    }
    if (input.instructions !== undefined) fields.instructions = input.instructions;
    if (input.instructionSteps !== undefined) fields.instructionSteps = input.instructionSteps;
    if (input.trackingType !== undefined) fields.trackingType = input.trackingType;

    const updated = await this.repository.updateCustom(id, userId, fields, new Date());
    if (!updated) throw AppError.notFound("Exercice introuvable.");
    return toExerciseDto(updated);
  }

  async deleteCustom(userId: string, id: string): Promise<void> {
    const existing = await this.repository.findRawById(id);
    if (!existing) throw AppError.notFound("Exercice introuvable.");
    if (existing.ownerId === null) {
      throw AppError.forbidden("Le catalogue est en lecture seule.");
    }
    if (existing.ownerId !== userId) {
      throw AppError.notFound("Exercice introuvable.");
    }
    const deleted = await this.repository.softDeleteCustom(id, userId, new Date());
    if (!deleted) throw AppError.notFound("Exercice introuvable.");
  }

  /** Close exercises, used to create a variant link. */
  async similar(userId: string, id: string, limit: number): Promise<ExerciseDto[]> {
    const source = await this.repository.findById(id, userId);
    if (!source) throw AppError.notFound("Exercice introuvable.");

    const candidates = await this.repository.findSimilarCandidates(userId, source);
    const sourceMuscles = new Set(source.secondaryMuscles);

    return candidates
      .map((candidate) => ({ candidate, score: similarityScore(source, candidate, sourceMuscles) }))
      .sort(
        (a, b) =>
          b.score - a.score || a.candidate.nameNormalized.localeCompare(b.candidate.nameNormalized)
      )
      .slice(0, limit)
      .map(({ candidate }) => toExerciseDto(candidate));
  }
}

function similarityScore(
  source: ExerciseDocument,
  candidate: ExerciseDocument,
  sourceMuscles: Set<string>
): number {
  let score = 0;
  if (candidate.baseNameNormalized === source.baseNameNormalized) score += 4;
  if (candidate.target === source.target) score += 3;
  if (candidate.equipment === source.equipment) score += 1;
  if (candidate.bodyPart === source.bodyPart) score += 0.5;

  let sharedMuscles = 0;
  for (const muscle of candidate.secondaryMuscles) {
    if (sourceMuscles.has(muscle)) sharedMuscles += 1;
  }
  score += Math.min(sharedMuscles, 3);
  return score;
}
