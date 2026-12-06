import { Directory, File, Paths } from "expo-file-system";

import { refreshAccessToken } from "@/api/client";
import { env } from "@/config/env";
import { FavoriteRepository } from "@/data/favorite.repository";
import { ExerciseRepository } from "@/data/exercise.repository";
import { MediaCacheRepository, mediaCacheId, type MediaKind } from "@/data/media-cache.repository";
import { RoutineRepository } from "@/data/routine.repository";
import { SettingsRepository } from "@/data/settings.repository";
import { WorkoutTemplateRepository } from "@/data/workout-template.repository";
import type { SqlDatabase } from "@/db/sql-database";
import { authStore } from "@/store/auth.store";

const MAX_PARALLEL_DOWNLOADS = 4;

class DownloadQueue {
  private active = 0;
  private readonly waiting: Array<() => void> = [];

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= MAX_PARALLEL_DOWNLOADS) {
      await new Promise<void>((resolve) => this.waiting.push(resolve));
    }
    this.active += 1;
    try {
      return await task();
    } finally {
      this.active -= 1;
      this.waiting.shift()?.();
    }
  }
}

const downloads = new DownloadQueue();

function mediaDirectory(kind: MediaKind): Directory {
  const directory = new Directory(Paths.document, "media", kind);
  directory.create({ intermediates: true, idempotent: true });
  return directory;
}

function localFile(remotePath: string, kind: MediaKind): File {
  const extension = remotePath.match(/\.[a-zA-Z0-9]+$/)?.[0] ?? (kind === "gif" ? ".gif" : ".jpg");
  return new File(mediaDirectory(kind), `${mediaCacheId(remotePath)}${extension}`);
}

export interface MediaRequest {
  userId: string;
  exerciseId: string;
  remotePath: string;
  kind: MediaKind;
  signal?: AbortSignal;
}

/**
 * Returns a usable local URI for a media path, downloading it if needed.
 * Never throws: offline or failed downloads resolve to `null` and the UI
 * shows a sober placeholder.
 */
export async function ensureMediaCached(
  db: SqlDatabase,
  request: MediaRequest
): Promise<string | null> {
  const repository = new MediaCacheRepository(db);
  const existing = await repository.find(request.userId, request.remotePath);
  if (existing?.local_uri) {
    const file = new File(existing.local_uri);
    if (file.exists) {
      await repository.touch(existing.id);
      return file.uri;
    }
  }
  if (request.signal?.aborted) return null;

  await repository.registerPending(
    request.userId,
    request.exerciseId,
    request.remotePath,
    request.kind
  );

  return downloads.run(async () => {
    if (request.signal?.aborted) return null;
    const destination = localFile(request.remotePath, request.kind);
    try {
      await downloadWithAuth(request.remotePath, destination, request.signal);
      const size = destination.size;
      await repository.markReady(mediaCacheId(request.remotePath), destination.uri, size);
      await enforceCacheLimit(db, request.userId);
      return destination.uri;
    } catch {
      await repository.markError(mediaCacheId(request.remotePath));
      return null;
    }
  });
}

async function downloadWithAuth(
  remotePath: string,
  destination: File,
  signal?: AbortSignal
): Promise<void> {
  const url = `${env.apiUrl}${remotePath}`;
  const attempt = async () => {
    const token = await authStore.getAccessToken();
    return File.downloadFileAsync(url, destination, {
      idempotent: true,
      signal,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        "X-Client-Platform": "mobile",
      },
    });
  };

  try {
    await attempt();
  } catch (error) {
    // An expired access token is transparently refreshed and replayed once.
    if (error instanceof Error && /\b401\b/.test(error.message)) {
      const refreshed = await refreshAccessToken();
      if (!refreshed) throw error;
      await attempt();
      return;
    }
    throw error;
  }
}

/** Recomputes pinned media from favorites, templates and routines. */
export async function refreshMediaPins(db: SqlDatabase, userId: string): Promise<void> {
  const favorites = await new FavoriteRepository(db).ids(userId);
  const templates = new WorkoutTemplateRepository(db);
  const direct = await templates.exerciseIds(userId);
  const routineTemplateIds = await new RoutineRepository(db).templateIds(userId);
  const fromRoutines = await templates.exerciseIds(userId, routineTemplateIds);
  const pinned = [...new Set([...favorites, ...direct, ...fromRoutines])];
  await new MediaCacheRepository(db).setPins(userId, pinned);
}

/** Downloads the GIFs of favorite exercises, only on Wi-Fi and if enabled. */
export async function downloadFavoriteGifs(
  db: SqlDatabase,
  userId: string,
  isWifi: boolean
): Promise<void> {
  const settings = await new SettingsRepository(db).get(userId);
  if (!settings.favoriteGifsOnWifi || !isWifi) return;

  const exerciseRepository = new ExerciseRepository(db);
  const favoriteIds = await new FavoriteRepository(db).ids(userId);
  for (const exerciseId of favoriteIds) {
    const exercise = await exerciseRepository.getById(userId, exerciseId);
    if (!exercise?.gifUrl) continue;
    if (await new MediaCacheRepository(db).find(userId, exercise.gifUrl)) continue;
    await ensureMediaCached(db, {
      userId,
      exerciseId,
      remotePath: exercise.gifUrl,
      kind: "gif",
    });
  }
}

/** Downloads the GIFs of pinned exercises (templates and loops), if online. */
export async function downloadPinnedGifs(
  db: SqlDatabase,
  userId: string,
  online: boolean
): Promise<void> {
  if (!online) return;

  const exerciseRepository = new ExerciseRepository(db);
  const mediaRepository = new MediaCacheRepository(db);
  for (const exerciseId of await mediaRepository.pinnedExerciseIds(userId)) {
    const exercise = await exerciseRepository.getById(userId, exerciseId);
    if (!exercise?.gifUrl) continue;
    const cached = await mediaRepository.find(userId, exercise.gifUrl);
    if (cached?.status === "ready") continue;
    await ensureMediaCached(db, {
      userId,
      exerciseId,
      remotePath: exercise.gifUrl,
      kind: "gif",
    });
  }
}

/** Deletes least-recently-used unpinned files until the budget is respected. */
export async function enforceCacheLimit(db: SqlDatabase, userId: string): Promise<void> {
  const repository = new MediaCacheRepository(db);
  const settings = await new SettingsRepository(db).get(userId);
  const limitBytes = settings.mediaBudgetMb * 1024 * 1024;
  let total = await repository.totalSize(userId);
  if (total <= limitBytes) return;

  for (const candidate of await repository.evictionCandidates(userId)) {
    if (total <= limitBytes) break;
    if (candidate.local_uri) {
      const file = new File(candidate.local_uri);
      if (file.exists) {
        try {
          file.delete();
        } catch {
          // A missing file must not stop the eviction of the next one.
        }
      }
    }
    await repository.remove(candidate.id);
    total -= candidate.size_bytes;
  }
}

export async function getCacheUsage(
  db: SqlDatabase,
  userId: string
): Promise<{ usedBytes: number; limitBytes: number }> {
  const settings = await new SettingsRepository(db).get(userId);
  const usedBytes = await new MediaCacheRepository(db).totalSize(userId);
  return { usedBytes, limitBytes: settings.mediaBudgetMb * 1024 * 1024 };
}
