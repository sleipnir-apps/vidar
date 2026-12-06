import type { Collection, Db } from "mongodb";
import type { UpdateExerciseVariantInput } from "@template/contracts";

export interface ExerciseVariantDocument {
  _id: string;
  userId: string;
  exerciseId: string;
  linkedExerciseId: string | null;
  label: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  serverUpdatedAt: Date;
  schemaVersion: number;
}

export class VariantRepository {
  private readonly col: Collection<ExerciseVariantDocument>;

  constructor(db: Db) {
    this.col = db.collection<ExerciseVariantDocument>("exercise_variants");
  }

  async ensureIndexes(): Promise<void> {
    await this.col.createIndex({ userId: 1, serverUpdatedAt: 1, _id: 1 });
    await this.col.createIndex({ userId: 1, exerciseId: 1, deletedAt: 1 });
  }

  async findById(id: string, userId: string): Promise<ExerciseVariantDocument | null> {
    return this.col.findOne({ _id: id, userId, deletedAt: null });
  }

  async findAllByExercise(userId: string, exerciseId: string): Promise<ExerciseVariantDocument[]> {
    return this.col
      .find({ userId, exerciseId, deletedAt: null })
      .sort({ label: 1, _id: 1 })
      .toArray();
  }

  async findExistingIds(ids: string[], userId: string): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const documents = await this.col
      .find({ _id: { $in: ids }, userId, deletedAt: null }, { projection: { _id: 1 } })
      .toArray();
    return new Set(documents.map((document) => document._id));
  }

  async insert(document: ExerciseVariantDocument): Promise<void> {
    await this.col.insertOne(document);
  }

  async update(
    id: string,
    userId: string,
    fields: Partial<Pick<ExerciseVariantDocument, "label" | "linkedExerciseId">>,
    now: Date
  ): Promise<ExerciseVariantDocument | null> {
    return this.col.findOneAndUpdate(
      { _id: id, userId, deletedAt: null },
      { $set: { ...fields, updatedAt: now, serverUpdatedAt: now } },
      { returnDocument: "after" }
    );
  }

  async softDelete(id: string, userId: string, now: Date): Promise<boolean> {
    const result = await this.col.updateOne(
      { _id: id, userId, deletedAt: null },
      { $set: { deletedAt: now, updatedAt: now, serverUpdatedAt: now } }
    );
    return result.modifiedCount === 1;
  }
}

export type VariantUpdateFields = UpdateExerciseVariantInput;
