import { ExerciseListResponseSchema } from "@template/contracts";
import { useSyncExternalStore } from "react";

import { apiClient } from "@/api/client";
import { ExerciseRepository } from "@/data/exercise.repository";
import { SyncStateRepository } from "@/data/sync-state.repository";
import type { SqlDatabase } from "@/db/sql-database";
import { isOnline } from "@/store/network.store";

const PAGE_SIZE = 100;
const RESYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;

export interface CatalogProgress {
  running: boolean;
  done: number;
  total: number;
  error: string | null;
  /** True when a first download is required (empty catalog) and impossible. */
  needsNetwork: boolean;
}

let progress: CatalogProgress = {
  running: false,
  done: 0,
  total: 0,
  error: null,
  needsNetwork: false,
};
const listeners = new Set<() => void>();
let runningPromise: Promise<void> | null = null;

function emit(next: Partial<CatalogProgress>): void {
  progress = { ...progress, ...next };
  for (const listener of listeners) listener();
}

/**
 * Downloads the catalog page by page. Progress is persisted after every page,
 * so a killed app resumes where it stopped; every insert is an idempotent
 * upsert by catalog id.
 */
export function ensureCatalogSynced(db: SqlDatabase, userId: string, force = false): Promise<void> {
  if (runningPromise) return runningPromise;
  runningPromise = runCatalogSync(db, userId, force).finally(() => {
    runningPromise = null;
    emit({ running: false });
  });
  return runningPromise;
}

async function runCatalogSync(db: SqlDatabase, userId: string, force: boolean): Promise<void> {
  const exercises = new ExerciseRepository(db);
  const state = new SyncStateRepository(db);
  const localCount = await exercises.countCatalog();
  const row = await state.get(userId);

  const syncedRecently =
    row.catalog_synced_at !== null &&
    Date.now() - new Date(row.catalog_synced_at).getTime() < RESYNC_INTERVAL_MS;

  if (!force && localCount > 0 && syncedRecently) return;

  if (!isOnline()) {
    emit({
      running: false,
      done: localCount,
      total: row.catalog_total ?? 0,
      error: null,
      needsNetwork: localCount === 0,
    });
    return;
  }

  let page = Math.max(1, row.catalog_page);
  let total = row.catalog_total ?? 0;
  emit({ running: true, done: (page - 1) * PAGE_SIZE, total, error: null, needsNetwork: false });

  try {
    for (;;) {
      const response = ExerciseListResponseSchema.parse(
        await apiClient<unknown>(`/exercises?source=catalog&limit=${PAGE_SIZE}&page=${page}`)
      );
      total = response.meta.total;
      const totalPages = Math.max(1, response.meta.totalPages);
      const isLastPage = page >= totalPages;
      const nextPage = isLastPage ? 1 : page + 1;

      await db.withTransactionAsync(async () => {
        await exercises.upsertCatalog(response.data);
        if (isLastPage) {
          await state.recordCatalogPage(userId, total, 1);
          await state.markCatalogComplete(userId);
        } else {
          await state.recordCatalogPage(userId, total, nextPage);
        }
      });

      emit({
        running: true,
        done: isLastPage ? total : (page - 1) * PAGE_SIZE + response.data.length,
        total,
        error: null,
        needsNetwork: false,
      });

      if (isLastPage) break;
      page = nextPage;
    }
  } catch (error) {
    emit({
      running: false,
      total,
      error: error instanceof Error ? error.message : String(error),
      needsNetwork: localCount === 0,
    });
  }
}

export const catalogProgressStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getSnapshot(): CatalogProgress {
    return progress;
  },
};

export function useCatalogProgress(): CatalogProgress {
  return useSyncExternalStore(
    catalogProgressStore.subscribe,
    catalogProgressStore.getSnapshot,
    catalogProgressStore.getSnapshot
  );
}
