import type { FastifyInstance } from "fastify";
import type {
  ExerciseSyncData,
  ExerciseVariantSyncData,
  RoutineSyncData,
  SessionSyncData,
  SyncChange,
  SyncEntity,
  SyncOperation,
  SyncOperationResult,
  SyncPullResponse,
  SyncPushInput,
  SyncPushResponse,
  WorkoutTemplateSyncData,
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
};

const CATALOG_ID_PATTERN = /^\d{4}$/;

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

    const ordered = input.operations
      .map((operation, index) => ({ operation, index }))
      .sort(
        (a, b) =>
          ENTITY_ORDER[a.operation.entity] - ENTITY_ORDER[b.operation.entity] || a.index - b.index
      );

    const results = new Array<SyncOperationResult>(input.operations.length);

    for (const { operation, index } of ordered) {
      const result = await this.applyOperation(operation, {
        userId,
        now,
        knownExerciseIds,
        knownVariantIds,
        knownTemplateIds,
      });
      results[index] = result;

      if (result.status !== "rejected") {
        if (operation.entity === "exercise") knownExerciseIds.add(operation.id);
        if (operation.entity === "exerciseVariant") knownVariantIds.add(operation.id);
        if (operation.entity === "workoutTemplate") knownTemplateIds.add(operation.id);
      }

      await this.writeLog(userId, input.clientId, operation, result);
    }

    return { results, serverTime: now.toISOString() };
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

    const changes: SyncChange[] = page.map(({ entity, document }) => ({
      entity,
      id: document._id,
      data: toSyncData(entity, document),
      serverUpdatedAt: document.serverUpdatedAt.toISOString(),
    }));

    return { changes, nextCursor, hasMore };
  }

  // ── operation dispatch ────────────────────────────────────────────────────

  private async applyOperation(
    operation: SyncOperation,
    context: {
      userId: string;
      now: Date;
      knownExerciseIds: Set<string>;
      knownVariantIds: Set<string>;
      knownTemplateIds: Set<string>;
    }
  ): Promise<SyncOperationResult> {
    switch (operation.entity) {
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
    }
  }

  private async applyExercise(
    operation: SyncOperation & { entity: "exercise"; data: ExerciseSyncData },
    context: { userId: string; now: Date; knownExerciseIds: Set<string> }
  ): Promise<SyncOperationResult> {
    if (CATALOG_ID_PATTERN.test(operation.id)) {
      return rejected(operation, "Les identifiants du catalogue sont réservés.");
    }

    const existing = await this.repository.findById("exercise", operation.id);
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
      operation.id,
      context.userId,
      operation.data,
      new Date(operation.data.createdAt)
    );
    const document: SyncDocument = {
      ...base,
      createdAt: existing?.createdAt ?? base.createdAt,
      updatedAt: new Date(operation.updatedAt),
      deletedAt: operation.deletedAt ? new Date(operation.deletedAt) : null,
      serverUpdatedAt: context.now,
    };
    await this.repository.replace("exercise", document);
    return applied(operation, context.now);
  }

  private async applyVariant(
    operation: SyncOperation & { entity: "exerciseVariant"; data: ExerciseVariantSyncData },
    context: {
      userId: string;
      now: Date;
      knownExerciseIds: Set<string>;
    }
  ): Promise<SyncOperationResult> {
    const { data } = operation;
    if (!context.knownExerciseIds.has(data.exerciseId)) {
      return rejected(operation, "Exercice introuvable.");
    }
    if (data.linkedExerciseId && !context.knownExerciseIds.has(data.linkedExerciseId)) {
      return rejected(operation, "Exercice lié introuvable.");
    }

    const existing = await this.findOwned("exerciseVariant", operation.id, context.userId);
    if (existing === "forbidden") return rejected(operation, "Variante introuvable.");
    if (existing && isStale(operation, existing)) return stale(operation, existing);

    const document: SyncDocument = {
      _id: operation.id,
      userId: context.userId,
      exerciseId: data.exerciseId,
      linkedExerciseId: data.linkedExerciseId,
      label: data.label,
      createdAt: existing?.createdAt ?? new Date(data.createdAt),
      updatedAt: new Date(operation.updatedAt),
      deletedAt: operation.deletedAt ? new Date(operation.deletedAt) : null,
      serverUpdatedAt: context.now,
      schemaVersion: 1,
    };
    await this.repository.replace("exerciseVariant", document);
    return applied(operation, context.now);
  }

  private async applyTemplate(
    operation: SyncOperation & { entity: "workoutTemplate"; data: WorkoutTemplateSyncData },
    context: {
      userId: string;
      now: Date;
      knownExerciseIds: Set<string>;
      knownVariantIds: Set<string>;
    }
  ): Promise<SyncOperationResult> {
    const { data } = operation;
    for (const block of data.blocks) {
      for (const exercise of block.exercises) {
        if (!context.knownExerciseIds.has(exercise.exerciseId)) {
          return rejected(operation, `Exercice introuvable : ${exercise.exerciseId}.`);
        }
        if (
          exercise.fallbackVariantId &&
          !context.knownVariantIds.has(exercise.fallbackVariantId)
        ) {
          return rejected(operation, "Variante de repli introuvable.");
        }
      }
    }

    const existing = await this.findOwned("workoutTemplate", operation.id, context.userId);
    if (existing === "forbidden") return rejected(operation, "Séance modèle introuvable.");
    if (existing && isStale(operation, existing)) return stale(operation, existing);

    const document: SyncDocument = {
      _id: operation.id,
      userId: context.userId,
      name: data.name,
      nameNormalized: normalizeText(data.name),
      blocks: data.blocks,
      createdAt: existing?.createdAt ?? new Date(data.createdAt),
      updatedAt: new Date(operation.updatedAt),
      deletedAt: operation.deletedAt ? new Date(operation.deletedAt) : null,
      serverUpdatedAt: context.now,
      schemaVersion: 1,
    };
    await this.repository.replace("workoutTemplate", document);
    return applied(operation, context.now);
  }

  private async applyRoutine(
    operation: SyncOperation & { entity: "routine"; data: RoutineSyncData },
    context: {
      userId: string;
      now: Date;
      knownTemplateIds: Set<string>;
    }
  ): Promise<SyncOperationResult> {
    const { data } = operation;
    for (const templateId of data.templateIds) {
      if (!context.knownTemplateIds.has(templateId)) {
        return rejected(operation, `Séance modèle introuvable : ${templateId}.`);
      }
    }

    const existing = await this.findOwned("routine", operation.id, context.userId);
    if (existing === "forbidden") return rejected(operation, "Boucle introuvable.");
    if (existing && isStale(operation, existing)) return stale(operation, existing);

    const document: SyncDocument = {
      _id: operation.id,
      userId: context.userId,
      name: data.name,
      nameNormalized: normalizeText(data.name),
      status: data.status,
      isCyclic: data.isCyclic,
      templateIds: data.templateIds,
      nextIndex: Math.min(data.nextIndex, data.templateIds.length - 1),
      createdAt: existing?.createdAt ?? new Date(data.createdAt),
      updatedAt: new Date(operation.updatedAt),
      deletedAt: operation.deletedAt ? new Date(operation.deletedAt) : null,
      serverUpdatedAt: context.now,
      schemaVersion: 1,
    };
    await this.repository.replace("routine", document);
    return applied(operation, context.now);
  }

  private async applyFavorite(
    operation: SyncOperation & { entity: "exerciseFavorite" },
    context: { userId: string; now: Date; knownExerciseIds: Set<string> }
  ): Promise<SyncOperationResult> {
    const { data } = operation;
    if (!context.knownExerciseIds.has(data.exerciseId)) {
      return rejected(operation, "Exercice introuvable.");
    }

    const existing = await this.findOwned("exerciseFavorite", operation.id, context.userId);
    if (existing === "forbidden") return rejected(operation, "Favori introuvable.");
    if (existing && isStale(operation, existing)) return stale(operation, existing);

    if (!operation.deletedAt) {
      const duplicate = await this.repository.findActiveFavorite(
        context.userId,
        data.exerciseId,
        operation.id
      );
      if (duplicate) {
        return {
          ...stale(operation, duplicate),
          message: "Un favori existe déjà pour cet exercice.",
        };
      }
    }

    const document: SyncDocument = {
      _id: operation.id,
      userId: context.userId,
      exerciseId: data.exerciseId,
      createdAt: existing?.createdAt ?? new Date(data.createdAt),
      updatedAt: new Date(operation.updatedAt),
      deletedAt: operation.deletedAt ? new Date(operation.deletedAt) : null,
      serverUpdatedAt: context.now,
      schemaVersion: 1,
    };

    try {
      await this.repository.replace("exerciseFavorite", document);
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      const duplicate = await this.repository.findActiveFavorite(
        context.userId,
        data.exerciseId,
        operation.id
      );
      if (duplicate) {
        return {
          ...stale(operation, duplicate),
          message: "Un favori existe déjà pour cet exercice.",
        };
      }
      throw error;
    }

    return applied(operation, context.now);
  }

  private async applySession(
    operation: SyncOperation & { entity: "session"; data: SessionSyncData },
    context: { userId: string; now: Date }
  ): Promise<SyncOperationResult> {
    const { data } = operation;
    const existing = await this.findOwned("session", operation.id, context.userId);
    if (existing === "forbidden") return rejected(operation, "Séance introuvable.");
    if (existing && isStale(operation, existing)) return stale(operation, existing);

    const document: SyncDocument = {
      _id: operation.id,
      userId: context.userId,
      templateId: data.templateId,
      routineId: data.routineId,
      status: data.status,
      startedAt: new Date(data.startedAt),
      finishedAt: data.finishedAt ? new Date(data.finishedAt) : null,
      countedInRoutine: data.countedInRoutine,
      snapshot: data.snapshot,
      performed: data.performed,
      notes: data.notes,
      restEndsAt: data.restEndsAt ? new Date(data.restEndsAt) : null,
      createdAt: existing?.createdAt ?? new Date(data.createdAt),
      updatedAt: new Date(operation.updatedAt),
      deletedAt: operation.deletedAt ? new Date(operation.deletedAt) : null,
      serverUpdatedAt: context.now,
      schemaVersion: 1,
    };
    await this.repository.replace("session", document);
    return applied(operation, context.now);
  }

  // ── helpers ───────────────────────────────────────────────────────────────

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
      if (operation.entity === "exerciseVariant") {
        ids.add(operation.data.exerciseId);
        if (operation.data.linkedExerciseId) ids.add(operation.data.linkedExerciseId);
      } else if (operation.entity === "workoutTemplate") {
        for (const block of operation.data.blocks) {
          for (const exercise of block.exercises) {
            ids.add(exercise.exerciseId);
          }
        }
      } else if (operation.entity === "exerciseFavorite") {
        ids.add(operation.data.exerciseId);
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
        entity: operation.entity,
        entityId: operation.id,
        status: result.status,
        message: result.message,
        incomingUpdatedAt: new Date(operation.updatedAt),
        serverUpdatedAt: result.serverUpdatedAt ? new Date(result.serverUpdatedAt) : undefined,
      });
    } catch (error) {
      this.app.log.warn(
        { err: error, entity: operation.entity, id: operation.id },
        "Failed to write sync log"
      );
    }
  }
}

function collectVariantIds(operations: SyncOperation[]): string[] {
  const ids = new Set<string>();
  for (const operation of operations) {
    if (operation.entity === "workoutTemplate") {
      for (const block of operation.data.blocks) {
        for (const exercise of block.exercises) {
          if (exercise.fallbackVariantId) ids.add(exercise.fallbackVariantId);
        }
      }
    }
  }
  return [...ids];
}

function collectTemplateIds(operations: SyncOperation[]): string[] {
  const ids = new Set<string>();
  for (const operation of operations) {
    if (operation.entity === "routine") {
      for (const templateId of operation.data.templateIds) ids.add(templateId);
    }
  }
  return [...ids];
}

function isStale(operation: SyncOperation, existing: SyncDocument): boolean {
  return new Date(operation.updatedAt).getTime() <= new Date(existing.updatedAt).getTime();
}

function applied(operation: SyncOperation, now: Date): SyncOperationResult {
  return {
    entity: operation.entity,
    id: operation.id,
    status: "applied",
    serverUpdatedAt: now.toISOString(),
  };
}

function stale(operation: SyncOperation, existing: SyncDocument): SyncOperationResult {
  return {
    entity: operation.entity,
    id: operation.id,
    status: "stale",
    serverUpdatedAt: existing.serverUpdatedAt.toISOString(),
    current: toSyncData(operation.entity, existing),
  };
}

function rejected(operation: SyncOperation, message: string): SyncOperationResult {
  return { entity: operation.entity, id: operation.id, status: "rejected", message };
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
