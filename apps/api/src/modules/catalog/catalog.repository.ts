import type { Collection, Db } from "mongodb";
import type { CatalogExerciseDocument, CatalogMetaDocument } from "./catalog.types";

const BULK_CHUNK_SIZE = 500;

export class CatalogRepository {
  private readonly exercises: Collection<CatalogExerciseDocument>;
  private readonly meta: Collection<CatalogMetaDocument>;

  constructor(db: Db) {
    this.exercises = db.collection<CatalogExerciseDocument>("exercises");
    this.meta = db.collection<CatalogMetaDocument>("catalog_meta");
  }

  async ensureIndexes(): Promise<void> {
    await this.exercises.createIndex({ ownerId: 1, serverUpdatedAt: 1, _id: 1 });
    await this.exercises.createIndex({ ownerId: 1, nameNormalized: 1 });
    await this.exercises.createIndex({ ownerId: 1, baseNameNormalized: 1 });
    await this.exercises.createIndex({ ownerId: 1, bodyPart: 1 });
    await this.exercises.createIndex({ ownerId: 1, equipment: 1 });
    await this.exercises.createIndex({ ownerId: 1, target: 1 });
    await this.exercises.createIndex({ ownerId: 1, muscleGroup: 1 });
  }

  async findByIds(ids: string[]): Promise<Map<string, CatalogExerciseDocument>> {
    const result = new Map<string, CatalogExerciseDocument>();
    for (let index = 0; index < ids.length; index += BULK_CHUNK_SIZE) {
      const chunk = ids.slice(index, index + BULK_CHUNK_SIZE);
      const documents = await this.exercises.find({ _id: { $in: chunk } }).toArray();
      for (const document of documents) {
        result.set(document._id, document);
      }
    }
    return result;
  }

  async bulkUpsert(
    documents: CatalogExerciseDocument[]
  ): Promise<{ upserted: number; modified: number }> {
    let upserted = 0;
    let modified = 0;

    for (let index = 0; index < documents.length; index += BULK_CHUNK_SIZE) {
      const chunk = documents.slice(index, index + BULK_CHUNK_SIZE);
      const operations = chunk.map((document) => {
        const { _id, ...fields } = document;
        return {
          updateOne: {
            filter: { _id },
            update: { $set: fields },
            upsert: true,
          },
        };
      });
      const result = await this.exercises.bulkWrite(operations, { ordered: false });
      upserted += result.upsertedCount;
      modified += result.modifiedCount;
    }

    return { upserted, modified };
  }

  async getMeta(): Promise<CatalogMetaDocument | null> {
    return this.meta.findOne({ _id: "catalog" });
  }

  async setMeta(document: CatalogMetaDocument): Promise<void> {
    await this.meta.replaceOne({ _id: "catalog" }, document, { upsert: true });
  }
}
