import { refreshAccessToken } from "@/api/client";
import type { MediaKind } from "@/data/media-cache.repository";
import { SettingsRepository } from "@/data/settings.repository";
import type { SqlDatabase } from "@/db/sql-database";
import { env } from "@/config/env";
import { authStore } from "@/store/auth.store";

/**
 * Web fallback for the media cache. `expo-file-system` has no download support
 * in the browser, so media is fetched with the access token and exposed as a
 * blob URL kept in memory for the session. GIF animations survive blob URLs.
 */
const objectUrls = new Map<string, string>();
const inFlight = new Map<string, Promise<string | null>>();

/** Caps the number of concurrent media requests so a long list cannot burst. */
const MAX_CONCURRENT_DOWNLOADS = 6;

class DownloadQueue {
  private active = 0;
  private readonly waiting: Array<() => void> = [];

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= MAX_CONCURRENT_DOWNLOADS) {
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

export interface MediaRequest {
  userId: string;
  exerciseId: string;
  remotePath: string;
  kind: MediaKind;
  signal?: AbortSignal;
}

export async function ensureMediaCached(
  _db: SqlDatabase,
  request: MediaRequest
): Promise<string | null> {
  const existing = objectUrls.get(request.remotePath);
  if (existing) return existing;

  const running = inFlight.get(request.remotePath);
  if (running) return running;

  const task = downloads
    .run(async () => {
      try {
        const response = await fetchWithAuth(`${env.apiUrl}${request.remotePath}`, request.signal);
        if (!response.ok || request.signal?.aborted) return null;
        const blob = await response.blob();
        if (request.signal?.aborted) return null;
        const objectUrl = URL.createObjectURL(blob);
        objectUrls.set(request.remotePath, objectUrl);
        return objectUrl;
      } catch {
        return null;
      }
    })
    .finally(() => inFlight.delete(request.remotePath));

  inFlight.set(request.remotePath, task);
  return task;
}

async function fetchWithAuth(url: string, signal?: AbortSignal): Promise<Response> {
  const attempt = async () => {
    const token = await authStore.getAccessToken();
    return fetch(url, {
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        "X-Client-Platform": "web",
      },
      signal,
    });
  };

  const response = await attempt();
  if (response.status !== 401) return response;

  const refreshed = await refreshAccessToken();
  return refreshed ? attempt() : response;
}

/** Pinning and disk eviction are native concerns. */
export async function refreshMediaPins(_db: SqlDatabase, _userId: string): Promise<void> {}

export async function downloadFavoriteGifs(
  _db: SqlDatabase,
  _userId: string,
  _isWifi: boolean
): Promise<void> {}

export async function downloadPinnedGifs(
  _db: SqlDatabase,
  _userId: string,
  _online: boolean
): Promise<void> {}

export async function enforceCacheLimit(_db: SqlDatabase, _userId: string): Promise<void> {}

export async function getCacheUsage(
  db: SqlDatabase,
  userId: string
): Promise<{ usedBytes: number; limitBytes: number }> {
  const settings = await new SettingsRepository(db).get(userId);
  return { usedBytes: 0, limitBytes: settings.mediaBudgetMb * 1024 * 1024 };
}
