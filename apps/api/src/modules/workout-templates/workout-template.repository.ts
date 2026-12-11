import type { Collection, Db, Filter } from "mongodb";
import type { TemplateBlock } from "@template/contracts";
import type { SyncDocument } from "../sync/sync.repository";

export interface WorkoutTemplateDocument extends SyncDocument {
  _id: string;
  userId: string;
  name: string;
  nameNormalized: string;
  note: string | null;
  blocks: TemplateBlock[];
  /** Set by `POST /workout-templates`; makes the creation idempotent. */
  clientRequestId?: string;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
  serverUpdatedAt: Date;
  schemaVersion: number;
}

export interface WorkoutTemplatePage {
  items: WorkoutTemplateDocument[];
  total: number;
}

/** MongoDB access for workout templates created through the REST API. */
export class WorkoutTemplateRepository {
  private readonly col: Collection<WorkoutTemplateDocument>;

  constructor(db: Db) {
    this.col = db.collection<WorkoutTemplateDocument>("workout_templates");
  }

  async ensureIndexes(): Promise<void> {
    await this.col.createIndex({ userId: 1, serverUpdatedAt: 1, _id: 1 });
    await this.col.createIndex({ userId: 1, createdAt: -1, _id: 1 });
    await this.col.createIndex(
      { userId: 1, clientRequestId: 1 },
      { unique: true, partialFilterExpression: { clientRequestId: { $type: "string" } } }
    );
  }

  async findById(id: string, userId: string): Promise<WorkoutTemplateDocument | null> {
    return this.col.findOne({ _id: id, userId, deletedAt: null });
  }

  async findByClientRequestId(
    userId: string,
    clientRequestId: string
  ): Promise<WorkoutTemplateDocument | null> {
    return this.col.findOne({ userId, clientRequestId, deletedAt: null });
  }

  async list(userId: string, page: number, limit: number): Promise<WorkoutTemplatePage> {
    const filter: Filter<WorkoutTemplateDocument> = { userId, deletedAt: null };
    const [items, total] = await Promise.all([
      this.col
        .find(filter)
        .sort({ createdAt: -1, _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
      this.col.countDocuments(filter),
    ]);
    return { items, total };
  }

  async insert(document: WorkoutTemplateDocument): Promise<void> {
    await this.col.insertOne(document);
  }
}
