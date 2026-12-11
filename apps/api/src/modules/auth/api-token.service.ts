import type { FastifyInstance } from "fastify";
import { createHash } from "node:crypto";
import type {
  ApiTokenDto,
  ApiTokenListResponse,
  CreateApiTokenInput,
  CreateApiTokenResponse,
} from "@template/contracts";
import { AppError } from "../../lib/errors/AppError";
import { ApiTokenRepository, type ApiTokenDocument } from "./api-token.repository";

/** Every secret starts with this prefix so the auth plugin can tell it apart from a JWT. */
export const API_TOKEN_PREFIX = "vidar_";

export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

function generateSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return `${API_TOKEN_PREFIX}${Buffer.from(bytes).toString("base64url")}`;
}

function toDto(document: ApiTokenDocument): ApiTokenDto {
  return {
    id: document._id,
    name: document.name,
    scopes: document.scopes,
    createdAt: document.createdAt.toISOString(),
    lastUsedAt: document.lastUsedAt?.toISOString() ?? null,
    expiresAt: document.expiresAt?.toISOString() ?? null,
    revokedAt: document.revokedAt?.toISOString() ?? null,
  };
}

/** Business logic for creating, listing, revoking and checking API tokens. */
export class ApiTokenService {
  private readonly repository: ApiTokenRepository;

  constructor(app: FastifyInstance) {
    this.repository = new ApiTokenRepository(app.db);
  }

  async ensureIndexes(): Promise<void> {
    await this.repository.ensureIndexes();
  }

  async create(userId: string, input: CreateApiTokenInput): Promise<CreateApiTokenResponse> {
    const now = new Date();
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
    if (expiresAt && expiresAt.getTime() <= now.getTime()) {
      throw AppError.validation("La date d'expiration doit être dans le futur.");
    }

    const secret = generateSecret();
    const document: ApiTokenDocument = {
      _id: crypto.randomUUID(),
      userId,
      name: input.name,
      hash: hashSecret(secret),
      scopes: input.scopes,
      createdAt: now,
      lastUsedAt: null,
      expiresAt,
      revokedAt: null,
    };
    await this.repository.insert(document);
    return { token: toDto(document), secret };
  }

  async list(userId: string): Promise<ApiTokenListResponse> {
    const documents = await this.repository.listForUser(userId);
    return { data: documents.map(toDto) };
  }

  async revoke(userId: string, id: string): Promise<void> {
    const existing = await this.repository.findOwnedById(id, userId);
    if (!existing) throw AppError.notFound("Jeton introuvable.");
    if (existing.revokedAt) return; // idempotent
    await this.repository.revoke(id, userId, new Date());
  }

  /**
   * Resolve a presented secret to its token document. Rejects unknown,
   * revoked and expired tokens with the same generic message.
   */
  async authenticate(secret: string): Promise<ApiTokenDocument> {
    const document = await this.repository.findByHash(hashSecret(secret));
    if (!document || document.revokedAt) {
      throw AppError.unauthorized("Jeton d'API invalide ou révoqué.");
    }
    if (document.expiresAt && document.expiresAt.getTime() <= Date.now()) {
      throw AppError.unauthorized("Jeton d'API expiré.");
    }
    await this.repository.markUsed(document._id, new Date());
    return document;
  }
}
