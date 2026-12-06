import { dirname, join, resolve, sep } from "node:path";
import { mkdir } from "node:fs/promises";
import type { Db } from "mongodb";
import type { ExerciseSourceAdapter } from "./catalog.adapter";
import { readCatalogCorrections, VidarDatasetAdapter } from "./catalog.adapter";
import { applyCatalogCorrection, normalizeCatalogExercise } from "./catalog.normalizer";
import { CatalogRepository } from "./catalog.repository";
import type {
  CatalogCorrection,
  CatalogExerciseDocument,
  NormalizedCatalogExercise,
  RawCatalogExercise,
} from "./catalog.types";
import { env } from "../../config/env";

export interface CatalogLogger {
  info(message: string): void;
  warn(message: string): void;
}

export interface ImportCatalogOptions {
  adapter?: ExerciseSourceAdapter;
  datasetDir?: string;
  mediaDir?: string;
  corrections?: Record<string, CatalogCorrection>;
  logger?: CatalogLogger;
  now?: Date;
  /** Tests and lightweight environments can skip the media copy. */
  skipMedia?: boolean;
}

export interface ImportCatalogResult {
  adapter: string;
  read: number;
  inserted: number;
  updated: number;
  unchanged: number;
  locked: number;
  mediaCopied: number;
  mediaSkipped: number;
  mediaMissing: number;
  checksum: string;
}

interface MediaCopyStats {
  copied: number;
  skipped: number;
  missing: number;
}

/**
 * Idempotent catalog import.
 * - Upserts by source id, so replaying never duplicates.
 * - Skips documents whose normalized content hash is unchanged.
 * - Never overwrites a document flagged `locked` (manual correction).
 * - Copies media to the media volume, skipping files already present.
 */
export async function importCatalog(
  db: Db,
  options: ImportCatalogOptions = {}
): Promise<ImportCatalogResult> {
  const datasetDir = options.datasetDir ?? env.DATASET_DIR;
  const mediaDir = options.mediaDir ?? env.MEDIA_DIR;
  const adapter = options.adapter ?? new VidarDatasetAdapter(datasetDir);
  const corrections = options.corrections ?? (await readCatalogCorrections(datasetDir));
  const logger = options.logger;
  const now = options.now ?? new Date();

  const rawExercises = await adapter.load();
  const repository = new CatalogRepository(db);
  await repository.ensureIndexes();

  const normalized = rawExercises.map((raw) => {
    const base = normalizeCatalogExercise(raw);
    const correction = corrections[raw.id];
    return correction ? applyCatalogCorrection(base, correction) : base;
  });

  const knownIds = new Set(normalized.map((exercise) => exercise.id));
  for (const id of Object.keys(corrections)) {
    if (!knownIds.has(id)) {
      logger?.warn(`Catalog correction ignored: unknown exercise ${id}`);
    }
  }

  const existing = await repository.findByIds(normalized.map((exercise) => exercise.id));
  const rawById = new Map(rawExercises.map((raw) => [raw.id, raw]));

  const documents: CatalogExerciseDocument[] = [];
  let inserted = 0;
  let updated = 0;
  let unchanged = 0;
  let locked = 0;

  for (const exercise of normalized) {
    const current = existing.get(exercise.id);
    if (current?.locked) {
      locked += 1;
      continue;
    }
    if (current && current.sourceHash === exercise.sourceHash) {
      unchanged += 1;
      continue;
    }

    const raw = rawById.get(exercise.id);
    if (!raw) continue;

    documents.push(toDocument(exercise, raw, now));
    if (current) updated += 1;
    else inserted += 1;
  }

  if (documents.length > 0) {
    await repository.bulkUpsert(documents);
  }

  const media = options.skipMedia
    ? { copied: 0, skipped: 0, missing: 0 }
    : await copyMedia(rawExercises, datasetDir, mediaDir, logger);

  const checksum = computeChecksum(normalized);
  await repository.setMeta({
    _id: "catalog",
    checksum,
    adapter: adapter.name,
    exerciseCount: rawExercises.length,
    importedAt: now,
  });

  return {
    adapter: adapter.name,
    read: rawExercises.length,
    inserted,
    updated,
    unchanged,
    locked,
    mediaCopied: media.copied,
    mediaSkipped: media.skipped,
    mediaMissing: media.missing,
    checksum,
  };
}

function toDocument(
  exercise: NormalizedCatalogExercise,
  raw: RawCatalogExercise,
  now: Date
): CatalogExerciseDocument {
  return {
    ...exercise,
    _id: exercise.id,
    ownerId: null,
    isCustom: false,
    source: raw,
    createdAt: new Date(raw.createdAt),
    updatedAt: now,
    deletedAt: null,
    serverUpdatedAt: now,
    schemaVersion: 1,
  };
}

function computeChecksum(exercises: NormalizedCatalogExercise[]): string {
  const payload = exercises.map((exercise) => [exercise.id, exercise.sourceHash]);
  return new Bun.CryptoHasher("sha256").update(JSON.stringify(payload)).digest("hex");
}

async function copyMedia(
  exercises: Array<{ imagePath: string; gifPath: string }>,
  datasetDir: string,
  mediaDir: string,
  logger?: CatalogLogger
): Promise<MediaCopyStats> {
  const stats: MediaCopyStats = { copied: 0, skipped: 0, missing: 0 };
  const root = resolve(mediaDir);

  for (const exercise of exercises) {
    for (const relativePath of [exercise.imagePath, exercise.gifPath]) {
      const targetPath = resolve(root, relativePath);
      if (!isInside(root, targetPath)) {
        stats.missing += 1;
        logger?.warn(`Refusing media path outside the media volume: ${relativePath}`);
        continue;
      }

      const sourceFile = Bun.file(join(datasetDir, relativePath));
      if (!(await sourceFile.exists())) {
        stats.missing += 1;
        logger?.warn(`Missing media file in dataset: ${relativePath}`);
        continue;
      }

      const targetFile = Bun.file(targetPath);
      if ((await targetFile.exists()) && targetFile.size === sourceFile.size) {
        stats.skipped += 1;
        continue;
      }

      await mkdir(dirname(targetPath), { recursive: true });
      await Bun.write(targetPath, sourceFile);
      stats.copied += 1;
    }
  }

  return stats;
}

function isInside(root: string, path: string): boolean {
  return path === root || path.startsWith(root + sep);
}
