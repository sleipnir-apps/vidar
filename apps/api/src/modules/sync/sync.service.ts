import type { FastifyInstance } from "fastify";
import type {
  SyncChange,
  SyncEntity,
  SyncOperation,
  SyncOperationResult,
  SyncPullResponse,
  SyncPushInput,
  SyncPushResponse,
} from "@template/contracts";
import { AppError } from "../../lib/errors/AppError";
import { buildCustomExerciseDocument, ExerciseRepository } from "../exercises/exercise.repository";
import { normalizeText } from "../catalog/catalog.normalizer";
import { decodeCursor, encodeCursor } from "./sync.cursor";
import { toSyncData } from "./sync.mappers";
import { SyncRepository, type SyncCursor, type SyncDocument } from "./sync.repository";

const ENTITY_ORDER: Readonly<Record<SyncEntity, number>> = {
  exercise: 0,
  exerciseVariant: 1,
  workoutTemplate: 2,
  routine: 3,
  exerciseFavorite: 4,
  session: 5,
  settings: 6,
};

const CATALOG_ID_PATTERN = /^\d{4}$/;

type ExerciseOperation = Extract<SyncOperation, { entityType: "exercise" }>;
type VariantOperation = Extract<SyncOperation, { entityType: "exerciseVariant" }>;
type TemplateOperation = Extract<SyncOperation, { entityType: "workoutTemplate" }>;
type RoutineOperation = Extract<SyncOperation, { entityType: "routine" }>;
type FavoriteOperation = Extract<SyncOperation, { entityType: "exerciseFavorite" }>;
type SessionOperation = Extract<SyncOperation, { entityType: "session" }>;
type SettingsOperation = Extract<SyncOperation, { entityType: "settings" }>;

interface PushContext {
  userId: string;
  now: Date;
  knownExerciseIds: Set<string>;
  knownVariantIds: Set<string>;
  knownTemplateIds: Set<string>;
}

export class SyncService {
  private readonly repository: SyncRepository;
  private readonly exercises: ExerciseRepository;

  constructor(private readonly app: FastifyInstance) {
    this.repository = new SyncRepository(app.db);
    this.exercises = new ExerciseRepository(app.db);
  }

  async ensureIndexes(): Promise<void> {
    await this.repository.ensureIndexes();
    await this.exercises.ensureIndexes();
  }

  async push(userId: string, input: SyncPushInput): Promise<SyncPushResponse> {
    const now = new Date();
    const knownExerciseIds = await this.loadKnownExerciseIds(userId, input.operations);
    const knownVariantIds = await this.loadKnownIds(
      "exerciseVariant",
      userId,
      collectVariantIds(input.operations)
    );
    const knownTemplateIds = await this.loadKnownIds(
      "workoutTemplate",
      userId,
      collectTemplateIds(input.operations)
    );

    // Replays of an already processed operationId return the stored result
    // instead of applying the operation a second time.
    const previous = await this.repository.findLogResults(
      userId,
      input.operations.map((operation) => operation.operationId)
    );

    const ordered = input.operations
      .map((operation, index) => ({ operation, index }))
      .sort(
        (a, b) =>
          ENTITY_ORDER[a.operation.entityType] - ENTITY_ORDER[b.operation.entityType] ||
          a.index - b.index
      );

    const results = new Array<SyncOperationResult>(input.operations.length);
    const processed = new Map<string, SyncOperationResult>();

    for (const { operation, index } of ordered) {
      const replayed = previous.get(operation.operationId) ?? processed.get(operation.operationId);
      if (replayed) {
        results[index] = replayed;
        continue;
      }

      const result = await this.applyOperation(operation, {
        userId,
        now,
        knownExerciseIds,
        knownVariantIds,
        knownTemplateIds,
      });
      results[index] = result;
      processed.set(operation.operationId, result);

      if (result.status !== "rejected") {
        if (operation.entityType === "exercise") knownExerciseIds.add(operation.entityId);
        if (operation.entityType === "exerciseVariant") knownVariantIds.add(operation.entityId);
        if (operation.entityType === "workoutTemplate") knownTemplateIds.add(operation.entityId);
      }

      await this.writeLog(userId, input.clientId, operation, result);
    }

    return {
      results,
      cursor: encodeCursor({ serverUpdatedAt: now, id: "" }),
      serverTime: now.toISOString(),
    };
  }

  async pull(
    userId: string,
    cursorValue: string | undefined,
    limit: number
  ): Promise<SyncPullResponse> {
    let cursor: SyncCursor | null = null;
    if (cursorValue) {
      cursor = decodeCursor(cursorValue);
      if (!cursor) {
        throw AppError.validation("Curseur de synchronisation invalide.");
      }
    }

    const entities = Object.keys(ENTITY_ORDER) as SyncEntity[];
    const pages = await Promise.all(
      entities.map(async (entity) => ({
        entity,
        documents: await this.repository.pull(entity, userId, cursor, limit + 1),
      }))
    );

    const merged = pages
      .flatMap(({ entity, documents }) => documents.map((document) => ({ entity, document })))
      .sort(compareChanges);

    const hasMore = merged.length > limit;
    const page = merged.slice(0, limit);
    const last = page.at(-1);

    const nextCursor = last
      ? encodeCursor({
          serverUpdatedAt: last.document.serverUpdatedAt,
          id: last.document._id,
        })
      : (cursorValue ?? null);

    const changes = emptyChanges();
    for (const { entity, document } of page) {
      changes[entity].push(toChange(entity, document));
    }

    return { changes, nextCursor, hasMore, limit };
  }

  // ── operation dispatch ────────────────────────────────────────────────────

  private async applyOperation(
    operation: SyncOperation,
    context: PushContext
  ): Promise<SyncOperationResult> {
    if (isDelete(operation)) {
      return this.applyDelete(operation, context);
    }

    switch (operation.entityType) {
      case "exercise":
        return this.applyExercise(operation, context);
      case "exerciseVariant":
        return this.applyVariant(operation, context);
      case "workoutTemplate":
        return this.applyTemplate(operation, context);
      case "routine":
        return this.applyRoutine(operation, context);
      case "exerciseFavorite":
        return this.applyFavorite(operation, context);
      case "session":
        return this.applySession(operation, context);
      case "settings":
        return this.applySettings(operation, context);
    }
  }

  private async applyDelete(
    operation: SyncOperation,
    context: PushContext
  ): Promise<SyncOperationResult> {
    if (operation.entityType === "exercise" && CATALOG_ID_PATTERN.test(operation.entityId)) {
      return rejected(operation, "Les identifiants du catalogue sont réservés.");
    }

    const existing = await this.findExisting(operation, context.userId);
    if (existing === "forbidden") return rejected(operation, "Élément introuvable.");
    if (existing === "catalog") {
      return rejected(operation, "Le catalogue est en lecture seule.");
    }
    if (existing && isStale(operation, existing)) return stale(operation, existing);
    if (!existing) {
      // Nothing to tombstone: the server never saw this entity.
      return applied(operation, context.now);
    }

    await this.repository.markDeleted(
      operation.entityType,
      operation.entityId,
      new Date(operation.deletedAt ?? operation.updatedAt),
      new Date(operation.updatedAt),
      context.now
    );
    return applied(operation, context.now);
  }

  private async applyExercise(
    operation: ExerciseOperation,
    context: PushContext
  ): Promise<SyncOperationResult> {
    if (CATALOG_ID_PATTERN.test(operation.entityId)) {
      return rejected(operation, "Les identifiants du catalogue sont réservés.");
    }
    if (operation.payload === null) {
      return rejected(operation, MISSING_PAYLOAD);
    }
    const data = operation.payload;

    const existing = await this.repository.findById("exercise", operation.entityId);
    if (existing && existing.ownerId === null) {
      return rejected(operation, "Le catalogue est en lecture seule.");
    }
    if (existing && existing.ownerId !== context.userId) {
      return rejected(operation, "Exercice introuvable.");
    }
    if (existing && isStale(operation, existing)) {
      return stale(operation, existing);
    }

    const base = buildCustomExerciseDocument(
      operation.entityId,
      context.userId,
      data,
      new Date(data.createdAt)
    );
    const document: SyncDocument = {
      ...base,
      createdAt: existing?.createdAt ?? base.createdAt,
      updatedAt: new Date(operation.updatedAt),
      deletedAt: deletedAtOf(operation),
      serverUpdatedAt: context.now,
    };
    await this.repository.replace("exercise", document);
    return applied(operation, context.now);
  }

  private async applyVariant(
    operation: VariantOperation,
    context: PushContext
  ): Promise<SyncOperationResult> {
    const data = operation.payload;
    if (data === null) return rejected(operation, MISSING_PAYLOAD);

    if (!context.knownExerciseIds.has(data.exerciseId)) {
      return rejected(operation, "Exercice introuvable.");
    }
    if (data.linkedExerciseId && !context.knownExerciseIds.has(data.linkedExerciseId)) {
      return rejected(operation, "Exercice lié introuvable.");
    }

    const existing = await this.findOwned("exerciseVariant", operation.entityId, context.userId);
    if (existing === "forbidden") return rejected(operation, "Variante introuvable.");
    if (existing && isStale(operation, existing)) return stale(operation, existing);

    const document: SyncDocument = {
      _id: operation.entityId,
      userId: context.userId,
      exerciseId: data.exerciseId,
      linkedExerciseId: data.linkedExerciseId,
      label: data.label,
      createdAt: existing?.createdAt ?? new Date(data.createdAt),
      updatedAt: new Date(operation.updatedAt),
      deletedAt: deletedAtOf(operation),
      serverUpdatedAt: context.now,
      schemaVersion: 1,
    };
    await this.repository.replace("exerciseVariant", document);
    return applied(operation, context.now);
  }

  private async applyTemplate(
    operation: TemplateOperation,
    context: PushContext
  ): Promise<SyncOperationResult> {
    if (operation.payload === null) return rejected(operation, MISSING_PAYLOAD);
    const data = operation.payload;

    for (const block of data.blocks) {
      for (const item of block.items) {
        if (!context.knownExerciseIds.has(item.exerciseId)) {
          return rejected(operation, `Exercice introuvable : ${item.exerciseId}.`);
        }
        if (item.fallbackVariantId && !context.knownVariantIds.has(item.fallbackVariantId)) {
          return rejected(operation, "Variante de repli introuvable.");
        }
      }
    }

    const existing = await this.findOwned("workoutTemplate", operation.entityId, context.userId);
    if (existing === "forbidden") return rejected(operation, "Séance modèle introuvable.");
    if (existing && isStale(operation, existing)) return stale(operation, existing);

    const document: SyncDocument = {
      _id: operation.entityId,
      userId: context.userId,
      name: data.name,
      nameNormalized: normalizeText(data.name),
      note: data.note,
      blocks: data.blocks,
      createdAt: existing?.createdAt ?? new Date(data.createdAt),
      updatedAt: new Date(operation.updatedAt),
      deletedAt: deletedAtOf(operation),
      serverUpdatedAt: context.now,
      schemaVersion: 1,
    };
    await this.repository.replace("workoutTemplate", document);
    return applied(operation, context.now);
  }

  private async applyRoutine(
    operation: RoutineOperation,
    context: PushContext
  ): Promise<SyncOperationResult> {
    if (operation.payload === null) return rejected(operation, MISSING_PAYLOAD);
    const data = operation.payload;

    for (const entry of data.entries) {
      if (!context.knownTemplateIds.has(entry.workoutTemplateId)) {
        return rejected(operation, `Séance modèle introuvable : ${entry.workoutTemplateId}.`);
      }
    }

    const existing = await this.findOwned("routine", operation.entityId, context.userId);
    if (existing === "forbidden") return rejected(operation, "Boucle introuvable.");
    if (existing && isStale(operation, existing)) return stale(operation, existing);

    const document: SyncDocument = {
      _id: operation.entityId,
      userId: context.userId,
      name: data.name,
      nameNormalized: normalizeText(data.name),
      status: data.status,
      isCyclic: data.isCyclic,
      entries: data.entries,
      cursorIndex: Math.min(data.cursorIndex, data.entries.length - 1),
      cycleCount: data.cycleCount,
      createdAt: existing?.createdAt ?? new Date(data.createdAt),
      updatedAt: new Date(operation.updatedAt),
      deletedAt: deletedAtOf(operation),
      serverUpdatedAt: context.now,
      schemaVersion: 1,
    };
    await this.repository.replace("routine", document);
    return applied(operation, context.now);
  }

  private async applyFavorite(
    operation: FavoriteOperation,
    context: PushContext
  ): Promise<SyncOperationResult> {
    const data = operation.payload;
    if (data === null) return rejected(operation, MISSING_PAYLOAD);

    if (!context.knownExerciseIds.has(data.exerciseId)) {
      return rejected(operation, "Exercice introuvable.");
    }

    const existing = await this.findOwned("exerciseFavorite", operation.entityId, context.userId);
    if (existing === "forbidden") return rejected(operation, "Favori introuvable.");
    if (existing && isStale(operation, existing)) return stale(operation, existing);

    const duplicate = await this.repository.findActiveFavorite(
      context.userId,
      data.exerciseId,
      operation.entityId
    );
    if (duplicate) {
      return {
        ...stale(operation, duplicate),
        reason: "Un favori existe déjà pour cet exercice.",
      };
    }

    const document: SyncDocument = {
      _id: operation.entityId,
      userId: context.userId,
      exerciseId: data.exerciseId,
      createdAt: existing?.createdAt ?? new Date(data.createdAt),
      updatedAt: new Date(operation.updatedAt),
      deletedAt: deletedAtOf(operation),
      serverUpdatedAt: context.now,
      schemaVersion: 1,
    };

    try {
      await this.repository.replace("exerciseFavorite", document);
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const active = await this.repository.findActiveFavorite(
        context.userId,
        data.exerciseId,
        operation.entityId
      );
      if (active) {
        return {
          ...stale(operation, active),
          reason: "Un favori existe déjà pour cet exercice.",
        };
      }
      throw error;
    }

    return applied(operation, context.now);
  }

  private async applySession(
    operation: SessionOperation,
    context: PushContext
  ): Promise<SyncOperationResult> {
    if (operation.payload === null) return rejected(operation, MISSING_PAYLOAD);
    const data = operation.payload;

    const existing = await this.findOwned("session", operation.entityId, context.userId);
    if (existing === "forbidden") return rejected(operation, "Séance introuvable.");
    if (existing && isStale(operation, existing)) return stale(operation, existing);

    const document: SyncDocument = {
      _id: operation.entityId,
      userId: context.userId,
      templateId: data.templateId,
      loopId: data.loopId,
      loopEntryId: data.loopEntryId,
      status: data.status,
      startedAt: new Date(data.startedAt),
      endedAt: data.endedAt ? new Date(data.endedAt) : null,
      countedInLoop: data.countedInLoop,
      snapshot: data.snapshot,
      performed: data.performed,
      notes: data.notes,
      restEndsAt: data.restEndsAt ? new Date(data.restEndsAt) : null,
      currentStepIndex: data.currentStepIndex,
      pendingRating: data.pendingRating,
      restDurationSec: data.restDurationSec,
      restStepIndex: data.restStepIndex,
      pausedMs: data.pausedMs,
      skippedExerciseIds: data.skippedExerciseIds,
      createdAt: existing?.createdAt ?? new Date(data.createdAt),
      updatedAt: new Date(operation.updatedAt),
      deletedAt: deletedAtOf(operation),
      serverUpdatedAt: context.now,
      schemaVersion: 1,
    };
    await this.repository.replace("session", document);
    return applied(operation, context.now);
  }

  private async applySettings(
    operation: SettingsOperation,
    context: PushContext
  ): Promise<SyncOperationResult> {
    if (operation.payload === null) return rejected(operation, MISSING_PAYLOAD);
    const data = operation.payload;

    // Settings are one per user: another device must pull and update that row
    // instead of creating a second one under its own UUID.
    const other = await this.repository.findSettingsForUser(context.userId, operation.entityId);
    if (other) {
      return rejected(
        operation,
        `Des réglages existent déjà (${other._id}) : mettez à jour cet identifiant.`
      );
    }

    const existing = await this.findOwned("settings", operation.entityId, context.userId);
    if (existing === "forbidden") return rejected(operation, "Réglages introuvables.");
    if (existing && isStale(operation, existing)) return stale(operation, existing);

    const document: SyncDocument = {
      _id: operation.entityId,
      userId: context.userId,
      themeMode: data.themeMode,
      mediaBudgetMb: data.mediaBudgetMb,
      createdAt: existing?.createdAt ?? new Date(data.createdAt),
      updatedAt: new Date(operation.updatedAt),
      deletedAt: deletedAtOf(operation),
      serverUpdatedAt: context.now,
      schemaVersion: 1,
    };
    await this.repository.replace("settings", document);
    return applied(operation, context.now);
  }

  // ── helpers ───────────────────────────────────────────────────────────────

  private async findExisting(
    operation: SyncOperation,
    userId: string
  ): Promise<SyncDocument | null | "forbidden" | "catalog"> {
    if (operation.entityType === "exercise") {
      const existing = await this.repository.findById("exercise", operation.entityId);
      if (!existing) return null;
      if (existing.ownerId === null) return "catalog";
      if (existing.ownerId !== userId) return "forbidden";
      return existing;
    }
    return this.findOwned(operation.entityType, operation.entityId, userId);
  }

  private async findOwned(
    entity: SyncEntity,
    id: string,
    userId: string
  ): Promise<SyncDocument | null | "forbidden"> {
    const existing = await this.repository.findById(entity, id);
    if (!existing) return null;
    if (existing.userId !== userId) return "forbidden";
    return existing;
  }

  private async loadKnownExerciseIds(
    userId: string,
    operations: SyncOperation[]
  ): Promise<Set<string>> {
    const ids = new Set<string>();
    for (const operation of operations) {
      if (!operation.payload) continue;
      if (operation.entityType === "exerciseVariant") {
        ids.add(operation.payload.exerciseId);
        if (operation.payload.linkedExerciseId) ids.add(operation.payload.linkedExerciseId);
      } else if (operation.entityType === "workoutTemplate") {
        for (const block of operation.payload.blocks) {
          for (const item of block.items) {
            ids.add(item.exerciseId);
          }
        }
      } else if (operation.entityType === "exerciseFavorite") {
        ids.add(operation.payload.exerciseId);
      }
    }
    return this.exercises.findAccessibleByIds([...ids], userId);
  }

  private async loadKnownIds(
    entity: "exerciseVariant" | "workoutTemplate",
    userId: string,
    ids: string[]
  ): Promise<Set<string>> {
    const documents = await this.repository.findByIds(entity, ids, userId);
    return new Set(documents.map((document) => document._id));
  }

  private async writeLog(
    userId: string,
    clientId: string,
    operation: SyncOperation,
    result: SyncOperationResult
  ): Promise<void> {
    try {
      await this.repository.log({
        userId,
        clientId,
        operationId: operation.operationId,
        entity: operation.entityType,
        entityId: operation.entityId,
        status: result.status,
        message: result.reason,
        incomingUpdatedAt: new Date(operation.updatedAt),
        serverUpdatedAt: result.serverUpdatedAt ? new Date(result.serverUpdatedAt) : undefined,
        result,
      });
    } catch (error) {
      this.app.log.warn(
        { err: error, entity: operation.entityType, id: operation.entityId },
        "Failed to write sync log"
      );
    }
  }
}

function emptyChanges(): SyncPullResponse["changes"] {
  return {
    exercise: [],
    exerciseVariant: [],
    workoutTemplate: [],
    routine: [],
    exerciseFavorite: [],
    session: [],
    settings: [],
  };
}

function toChange(entity: SyncEntity, document: SyncDocument): SyncChange {
  return {
    id: document._id,
    data: toSyncData(entity, document),
    deletedAt: document.deletedAt?.toISOString() ?? null,
    serverUpdatedAt: document.serverUpdatedAt.toISOString(),
  };
}

function collectVariantIds(operations: SyncOperation[]): string[] {
  const ids = new Set<string>();
  for (const operation of operations) {
    if (operation.entityType !== "workoutTemplate" || !operation.payload) continue;
    for (const block of operation.payload.blocks) {
      for (const item of block.items) {
        if (item.fallbackVariantId) ids.add(item.fallbackVariantId);
      }
    }
  }
  return [...ids];
}

function collectTemplateIds(operations: SyncOperation[]): string[] {
  const ids = new Set<string>();
  for (const operation of operations) {
    if (operation.entityType !== "routine" || !operation.payload) continue;
    for (const entry of operation.payload.entries) ids.add(entry.workoutTemplateId);
  }
  return [...ids];
}

function isDelete(operation: SyncOperation): boolean {
  return operation.action === "delete" || operation.deletedAt !== null;
}

function deletedAtOf(operation: SyncOperation): Date | null {
  if (operation.action === "delete") {
    return new Date(operation.deletedAt ?? operation.updatedAt);
  }
  return operation.deletedAt ? new Date(operation.deletedAt) : null;
}

const MISSING_PAYLOAD = "Payload manquant pour une opération de création ou de mise à jour.";

function isStale(operation: SyncOperation, existing: SyncDocument): boolean {
  return new Date(operation.updatedAt).getTime() <= new Date(existing.updatedAt).getTime();
}

function applied(operation: SyncOperation, now: Date): SyncOperationResult {
  return {
    operationId: operation.operationId,
    entityType: operation.entityType,
    entityId: operation.entityId,
    status: "applied",
    serverUpdatedAt: now.toISOString(),
  };
}

function stale(operation: SyncOperation, existing: SyncDocument): SyncOperationResult {
  return {
    operationId: operation.operationId,
    entityType: operation.entityType,
    entityId: operation.entityId,
    status: "stale",
    serverUpdatedAt: existing.serverUpdatedAt.toISOString(),
    current: toSyncData(operation.entityType, existing),
  };
}

function rejected(operation: SyncOperation, reason: string): SyncOperationResult {
  return {
    operationId: operation.operationId,
    entityType: operation.entityType,
    entityId: operation.entityId,
    status: "rejected",
    reason,
  };
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

function compareChanges(
  a: { entity: SyncEntity; document: SyncDocument },
  b: { entity: SyncEntity; document: SyncDocument }
): number {
  const time = a.document.serverUpdatedAt.getTime() - b.document.serverUpdatedAt.getTime();
  if (time !== 0) return time;
  return a.document._id.localeCompare(b.document._id);
}
