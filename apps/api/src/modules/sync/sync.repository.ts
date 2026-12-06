import type { Collection, Db, Filter } from "mongodb";
import type { SyncEntity, SyncOperationStatus } from "@template/contracts";
import { env } from "../../config/env";

/** Shape shared by every synced document. Entity-specific fields are added on top. */
export interface SyncDocument {
  _id: string;
  userId?: string;
  ownerId?: string | null;
  createdAt?: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  serverUpdatedAt: Date;
  schemaVersion?: number;
  [key: string]: unknown;
}

export const SYNC_COLLECTIONS: Readonly<Record<SyncEntity, string>> = {
  exercise: "exercises",
  exerciseVariant: "exercise_variants",
  workoutTemplate: "workout_templates",
  routine: "routines",
  exerciseFavorite: "exercise_favorites",
  session: "sessions",
};

export interface SyncCursor {
  serverUpdatedAt: Date;
  id: string;
}

export interface SyncLogEntry {
  userId: string;
  clientId: string;
  entity: SyncEntity;
  entityId: string;
  status: SyncOperationStatus;
  message?: string;
  incomingUpdatedAt?: Date;
  serverUpdatedAt?: Date;
}

/** All Mongo access for the sync and export domains. */
export class SyncRepository {
  constructor(private readonly db: Db) {}

  private collection(entity: SyncEntity): Collection<SyncDocument> {
    return this.db.collection<SyncDocument>(SYNC_COLLECTIONS[entity]);
  }

  async ensureIndexes(): Promise<void> {
    const exercises = this.collection("exercise");
    await exercises.createIndex({ ownerId: 1, serverUpdatedAt: 1, _id: 1 });
    await exercises.createIndex({ ownerId: 1, nameNormalized: 1 });
    await exercises.createIndex({ ownerId: 1, baseNameNormalized: 1 });
    await exercises.createIndex({ ownerId: 1, bodyPart: 1 });
    await exercises.createIndex({ ownerId: 1, equipment: 1 });
    await exercises.createIndex({ ownerId: 1, target: 1 });
    await exercises.createIndex({ ownerId: 1, muscleGroup: 1 });

    const variants = this.collection("exerciseVariant");
    await variants.createIndex({ userId: 1, serverUpdatedAt: 1, _id: 1 });
    await variants.createIndex({ userId: 1, exerciseId: 1 });

    const templates = this.collection("workoutTemplate");
    await templates.createIndex({ userId: 1, serverUpdatedAt: 1, _id: 1 });
    await templates.createIndex({ userId: 1, nameNormalized: 1 });

    const routines = this.collection("routine");
    await routines.createIndex({ userId: 1, serverUpdatedAt: 1, _id: 1 });
    await routines.createIndex({ userId: 1, status: 1 });

    const favorites = this.collection("exerciseFavorite");
    await favorites.createIndex({ userId: 1, serverUpdatedAt: 1, _id: 1 });
    await favorites.createIndex(
      { userId: 1, exerciseId: 1 },
      { unique: true, partialFilterExpression: { deletedAt: null } }
    );

    const sessions = this.collection("session");
    await sessions.createIndex({ userId: 1, serverUpdatedAt: 1, _id: 1 });
    await sessions.createIndex({ userId: 1, startedAt: -1 });
    await sessions.createIndex({ userId: 1, status: 1 });

    const log = this.db.collection("sync_log");
    await log.createIndex({ userId: 1, createdAt: -1 });
    await log.createIndex(
      { createdAt: 1 },
      { expireAfterSeconds: env.SYNC_LOG_TTL_DAYS * 24 * 60 * 60 }
    );
  }

  async findById(entity: SyncEntity, id: string): Promise<SyncDocument | null> {
    return this.collection(entity).findOne({ _id: id });
  }

  async findByIds(entity: SyncEntity, ids: string[], userId?: string): Promise<SyncDocument[]> {
    if (ids.length === 0) return [];
    const filter: Filter<SyncDocument> = { _id: { $in: ids } };
    if (userId !== undefined) filter.userId = userId;
    return this.collection(entity).find(filter).toArray();
  }

  async replace(entity: SyncEntity, document: SyncDocument): Promise<void> {
    await this.collection(entity).replaceOne({ _id: document._id }, document, { upsert: true });
  }

  /** An active favorite for the same exercise must not exist twice. */
  async findActiveFavorite(
    userId: string,
    exerciseId: string,
    excludeId?: string
  ): Promise<SyncDocument | null> {
    const filter: Filter<SyncDocument> = { userId, exerciseId, deletedAt: null };
    if (excludeId) filter._id = { $ne: excludeId };
    return this.collection("exerciseFavorite").findOne(filter);
  }

  async pull(
    entity: SyncEntity,
    userId: string,
    cursor: SyncCursor | null,
    limit: number
  ): Promise<SyncDocument[]> {
    const clauses: Filter<SyncDocument>[] = [this.scope(entity, userId)];
    if (cursor) {
      clauses.push({
        $or: [
          { serverUpdatedAt: { $gt: cursor.serverUpdatedAt } },
          { serverUpdatedAt: cursor.serverUpdatedAt, _id: { $gt: cursor.id } },
        ],
      });
    }

    return this.collection(entity)
      .find({ $and: clauses })
      .sort({ serverUpdatedAt: 1, _id: 1 })
      .limit(limit)
      .toArray();
  }

  async findAllForUser(entity: SyncEntity, userId: string): Promise<SyncDocument[]> {
    const filter: Filter<SyncDocument> =
      entity === "exercise" ? { ownerId: userId, deletedAt: null } : { userId, deletedAt: null };
    return this.collection(entity).find(filter).sort({ createdAt: 1, _id: 1 }).toArray();
  }

  async log(entry: SyncLogEntry): Promise<void> {
    await this.db.collection("sync_log").insertOne({
      ...entry,
      createdAt: new Date(),
    });
  }

  private scope(entity: SyncEntity, userId: string): Filter<SyncDocument> {
    return entity === "exercise" ? { $or: [{ ownerId: null }, { ownerId: userId }] } : { userId };
  }
}
