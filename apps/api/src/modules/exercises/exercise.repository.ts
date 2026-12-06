import type { Collection, Db, Filter } from "mongodb";
import type {
  CustomExerciseInput,
  ExerciseFilters,
  ExerciseType,
  TrackingType,
  UpdateCustomExerciseInput,
} from "@template/contracts";
import {
  baseNameKey,
  normalizeEquipment,
  normalizeMuscleGroup,
  normalizeSecondaryMuscles,
  normalizeText,
} from "../catalog/catalog.normalizer";

export interface ExerciseDocument {
  _id: string;
  ownerId: string | null;
  isCustom: boolean;
  name: string;
  nameNormalized: string;
  baseNameNormalized: string;
  type: ExerciseType;
  bodyPart: string;
  equipment: string;
  equipmentRaw: string | null;
  target: string;
  muscleGroup: string;
  muscleGroupRaw: string | null;
  secondaryMuscles: string[];
  secondaryMusclesRaw: string[] | null;
  instructions: string;
  instructionSteps: string[];
  imagePath: string | null;
  gifPath: string | null;
  attribution: string | null;
  trackingType: TrackingType;
  duplicateOf: string | null;
  source?: unknown;
  sourceHash?: string;
  locked?: boolean;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  serverUpdatedAt: Date;
  schemaVersion: number;
}

const SORT = { nameNormalized: 1, _id: 1 } as const;
const SIMILAR_CANDIDATE_LIMIT = 200;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export class ExerciseRepository {
  private readonly col: Collection<ExerciseDocument>;

  constructor(db: Db) {
    this.col = db.collection<ExerciseDocument>("exercises");
  }

  async ensureIndexes(): Promise<void> {
    await this.col.createIndex({ ownerId: 1, serverUpdatedAt: 1, _id: 1 });
    await this.col.createIndex({ ownerId: 1, nameNormalized: 1 });
    await this.col.createIndex({ ownerId: 1, baseNameNormalized: 1 });
    await this.col.createIndex({ ownerId: 1, bodyPart: 1 });
    await this.col.createIndex({ ownerId: 1, equipment: 1 });
    await this.col.createIndex({ ownerId: 1, target: 1 });
    await this.col.createIndex({ ownerId: 1, muscleGroup: 1 });
    await this.col.createIndex({ deletedAt: 1 });
  }

  async findById(id: string, userId: string): Promise<ExerciseDocument | null> {
    return this.col.findOne({
      _id: id,
      deletedAt: null,
      $or: [{ ownerId: null }, { ownerId: userId }],
    });
  }

  /** Used by the sync engine, which applies its own ownership checks. */
  async findRawById(id: string): Promise<ExerciseDocument | null> {
    return this.col.findOne({ _id: id });
  }

  async findAccessibleByIds(ids: string[], userId: string): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const documents = await this.col
      .find(
        {
          _id: { $in: ids },
          deletedAt: null,
          $or: [{ ownerId: null }, { ownerId: userId }],
        },
        { projection: { _id: 1 } }
      )
      .toArray();
    return new Set(documents.map((document) => document._id));
  }

  async findAll(
    userId: string,
    filters: ExerciseFilters
  ): Promise<{ items: ExerciseDocument[]; total: number }> {
    const clauses: Filter<ExerciseDocument>[] = [{ deletedAt: null }];

    if (filters.source === "catalog") {
      clauses.push({ ownerId: null });
    } else if (filters.source === "custom") {
      clauses.push({ ownerId: userId });
    } else {
      clauses.push({ $or: [{ ownerId: null }, { ownerId: userId }] });
    }

    if (!filters.includeDuplicates) {
      clauses.push({ duplicateOf: null });
    }
    if (filters.bodyPart) clauses.push({ bodyPart: filters.bodyPart });
    if (filters.target) clauses.push({ target: filters.target });
    if (filters.equipment) clauses.push({ equipment: filters.equipment });
    if (filters.type) clauses.push({ type: filters.type });
    if (filters.trackingType) clauses.push({ trackingType: filters.trackingType });
    if (filters.secondaryMuscle) {
      clauses.push({ secondaryMuscles: filters.secondaryMuscle });
    }
    if (filters.muscle) {
      clauses.push({
        $or: [{ target: filters.muscle }, { secondaryMuscles: filters.muscle }],
      });
    }
    if (filters.search) {
      const search = escapeRegex(normalizeText(filters.search));
      if (search.length > 0) {
        clauses.push({ nameNormalized: { $regex: search } });
      }
    }

    const query: Filter<ExerciseDocument> = { $and: clauses };
    const skip = (filters.page - 1) * filters.limit;

    const [items, total] = await Promise.all([
      this.col.find(query).sort(SORT).skip(skip).limit(filters.limit).toArray(),
      this.col.countDocuments(query),
    ]);

    return { items, total };
  }

  async findSimilarCandidates(
    userId: string,
    exercise: ExerciseDocument,
    limit = SIMILAR_CANDIDATE_LIMIT
  ): Promise<ExerciseDocument[]> {
    return this.col
      .find({
        _id: { $ne: exercise._id },
        deletedAt: null,
        duplicateOf: null,
        $or: [{ ownerId: null }, { ownerId: userId }],
        $and: [
          {
            $or: [
              { target: exercise.target },
              { baseNameNormalized: exercise.baseNameNormalized },
              { secondaryMuscles: { $in: exercise.secondaryMuscles } },
              { equipment: exercise.equipment },
              { bodyPart: exercise.bodyPart },
            ],
          },
        ],
      })
      .limit(limit)
      .toArray();
  }

  async insertCustom(document: ExerciseDocument): Promise<void> {
    await this.col.insertOne(document);
  }

  async updateCustom(
    id: string,
    userId: string,
    fields: Partial<ExerciseDocument>,
    now: Date
  ): Promise<ExerciseDocument | null> {
    return this.col.findOneAndUpdate(
      { _id: id, ownerId: userId, deletedAt: null },
      { $set: { ...fields, updatedAt: now, serverUpdatedAt: now } },
      { returnDocument: "after" }
    );
  }

  async softDeleteCustom(id: string, userId: string, now: Date): Promise<boolean> {
    const result = await this.col.updateOne(
      { _id: id, ownerId: userId, deletedAt: null },
      { $set: { deletedAt: now, updatedAt: now, serverUpdatedAt: now } }
    );
    return result.modifiedCount === 1;
  }
}

/** Builds the Mongo document for a user-created exercise. */
export function buildCustomExerciseDocument(
  id: string,
  userId: string,
  input: CustomExerciseInput,
  now: Date
): ExerciseDocument {
  return {
    _id: id,
    ownerId: userId,
    isCustom: true,
    name: input.name,
    nameNormalized: normalizeText(input.name),
    baseNameNormalized: baseNameKey(input.name),
    type: input.type,
    bodyPart: input.bodyPart,
    equipment: normalizeEquipment(input.equipment),
    equipmentRaw: null,
    target: input.target,
    muscleGroup: normalizeMuscleGroup(input.muscleGroup),
    muscleGroupRaw: null,
    secondaryMuscles: normalizeSecondaryMuscles(input.secondaryMuscles),
    secondaryMusclesRaw: null,
    instructions: input.instructions,
    instructionSteps: input.instructionSteps,
    imagePath: null,
    gifPath: null,
    attribution: null,
    trackingType: input.trackingType,
    duplicateOf: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    serverUpdatedAt: now,
    schemaVersion: 1,
  };
}

export type { UpdateCustomExerciseInput };
