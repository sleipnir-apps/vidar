import type { FastifyInstance } from "fastify";
import type {
  CreateExerciseVariantInput,
  ExerciseVariantDto,
  UpdateExerciseVariantInput,
} from "@template/contracts";
import { AppError } from "../../lib/errors/AppError";
import { ExerciseRepository } from "./exercise.repository";
import { toVariantDto } from "./variant.mapper";
import { VariantRepository } from "./variant.repository";

export class VariantService {
  private readonly variants: VariantRepository;
  private readonly exercises: ExerciseRepository;

  constructor(app: FastifyInstance) {
    this.variants = new VariantRepository(app.db);
    this.exercises = new ExerciseRepository(app.db);
  }

  async ensureIndexes(): Promise<void> {
    await this.variants.ensureIndexes();
  }

  async list(userId: string, exerciseId: string): Promise<ExerciseVariantDto[]> {
    await this.assertExerciseVisible(userId, exerciseId);
    const documents = await this.variants.findAllByExercise(userId, exerciseId);
    return documents.map(toVariantDto);
  }

  async create(
    userId: string,
    exerciseId: string,
    input: CreateExerciseVariantInput
  ): Promise<ExerciseVariantDto> {
    await this.assertExerciseVisible(userId, exerciseId);
    if (input.linkedExerciseId) {
      await this.assertExerciseVisible(userId, input.linkedExerciseId);
    }

    const now = new Date();
    const document = {
      _id: crypto.randomUUID(),
      userId,
      exerciseId,
      linkedExerciseId: input.linkedExerciseId,
      label: input.label,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      serverUpdatedAt: now,
      schemaVersion: 1,
    };
    await this.variants.insert(document);
    return toVariantDto(document);
  }

  async update(
    userId: string,
    id: string,
    input: UpdateExerciseVariantInput
  ): Promise<ExerciseVariantDto> {
    const fields: { label?: string; linkedExerciseId?: string | null } = {};
    if (input.label !== undefined) fields.label = input.label;
    if (input.linkedExerciseId !== undefined) {
      if (input.linkedExerciseId !== null) {
        await this.assertExerciseVisible(userId, input.linkedExerciseId);
      }
      fields.linkedExerciseId = input.linkedExerciseId;
    }

    const updated = await this.variants.update(id, userId, fields, new Date());
    if (!updated) throw AppError.notFound("Variante introuvable.");
    return toVariantDto(updated);
  }

  async delete(userId: string, id: string): Promise<void> {
    const deleted = await this.variants.softDelete(id, userId, new Date());
    if (!deleted) throw AppError.notFound("Variante introuvable.");
  }

  private async assertExerciseVisible(userId: string, exerciseId: string): Promise<void> {
    const exercise = await this.exercises.findById(exerciseId, userId);
    if (!exercise) throw AppError.notFound("Exercice introuvable.");
  }
}
