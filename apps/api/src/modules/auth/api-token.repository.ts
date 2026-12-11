import type { Collection, Db } from "mongodb";
import type { ApiTokenScope } from "@template/contracts";

export interface ApiTokenDocument {
  _id: string;
  userId: string;
  name: string;
  /** SHA-256 hex of the secret; the secret itself is never stored. */
  hash: string;
  scopes: ApiTokenScope[];
  createdAt: Date;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
}

/** MongoDB access for long-lived API tokens (never synced to clients). */
export class ApiTokenRepository {
  private readonly col: Collection<ApiTokenDocument>;

  constructor(db: Db) {
    this.col = db.collection<ApiTokenDocument>("api_tokens");
  }

  async ensureIndexes(): Promise<void> {
    await this.col.createIndex({ hash: 1 }, { unique: true });
    await this.col.createIndex({ userId: 1, createdAt: -1 });
  }

  async insert(document: ApiTokenDocument): Promise<void> {
    await this.col.insertOne(document);
  }

  async findByHash(hash: string): Promise<ApiTokenDocument | null> {
    return this.col.findOne({ hash });
  }

  async findOwnedById(id: string, userId: string): Promise<ApiTokenDocument | null> {
    return this.col.findOne({ _id: id, userId });
  }

  async listForUser(userId: string): Promise<ApiTokenDocument[]> {
    return this.col.find({ userId }).sort({ createdAt: -1, _id: 1 }).toArray();
  }

  async markUsed(id: string, now: Date): Promise<void> {
    await this.col.updateOne({ _id: id }, { $set: { lastUsedAt: now } });
  }

  async revoke(id: string, userId: string, now: Date): Promise<boolean> {
    const result = await this.col.updateOne(
      { _id: id, userId, revokedAt: null },
      { $set: { revokedAt: now } }
    );
    return result.modifiedCount === 1;
  }
}
