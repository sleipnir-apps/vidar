import type { ExerciseFilterValuesResponse } from "@template/contracts";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { ExerciseRepository, type LocalExercisePage } from "@/data/exercise.repository";
import { getDatabase } from "@/db/database";
import type { LocalExercise } from "@/db/rows";
import { useSession } from "@/store/session.store";

const PAGE_SIZE = 100;

/** Every facet accepts several values; selected values are combined with AND. */
export interface ExerciseListFilters {
  search?: string;
  bodyPart?: string[];
  muscle?: string[];
  equipment?: string[];
  type?: string[];
  trackingType?: string[];
  favoritesOnly?: boolean;
}

export interface ExerciseListResult {
  items: LocalExercise[];
  total: number;
  hasMore: boolean;
  fetchNextPage: () => void;
  isFetchingNextPage: boolean;
  isLoading: boolean;
  error: string | null;
  refetch: () => void;
}

/** Local, paginated exercise list. Search and filters never hit the network. */
export function useExercises(filters: ExerciseListFilters): ExerciseListResult {
  const { user } = useSession();
  const userId = user?.id ?? "";
  const query = useInfiniteQuery<LocalExercisePage>({
    queryKey: ["exercises", userId, filters],
    enabled: userId.length > 0,
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const db = await getDatabase();
      return new ExerciseRepository(db).list(userId, {
        ...filters,
        page: pageParam as number,
        limit: PAGE_SIZE,
      });
    },
    getNextPageParam: (lastPage, _pages, lastPageParam) =>
      (lastPageParam as number) < lastPage.totalPages ? (lastPageParam as number) + 1 : undefined,
  });

  const items = useMemo(() => query.data?.pages.flatMap((page) => page.data) ?? [], [query.data]);

  return {
    items,
    total: query.data?.pages[0]?.total ?? 0,
    hasMore: query.hasNextPage,
    fetchNextPage: () => {
      if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
    },
    isFetchingNextPage: query.isFetchingNextPage,
    isLoading: query.isLoading,
    error: query.error
      ? query.error instanceof Error
        ? query.error.message
        : String(query.error)
      : null,
    refetch: () => {
      void query.refetch();
    },
  };
}

export function useExercise(id: string | undefined): {
  exercise: LocalExercise | null;
  isLoading: boolean;
  refetch: () => void;
} {
  const { user } = useSession();
  const userId = user?.id ?? "";
  const query = useQuery({
    queryKey: ["exercise", userId, id],
    enabled: Boolean(userId && id),
    queryFn: async () => {
      const db = await getDatabase();
      return new ExerciseRepository(db).getById(userId, id as string);
    },
  });
  return {
    exercise: query.data ?? null,
    isLoading: query.isLoading,
    refetch: () => {
      void query.refetch();
    },
  };
}

/**
 * Facet values and counts, recomputed for the active filters. The previous
 * values stay rendered while the new counts load, so pills never flash away.
 */
export function useFilterValues(filters: ExerciseListFilters = {}): {
  values: ExerciseFilterValuesResponse | null;
  isLoading: boolean;
} {
  const { user } = useSession();
  const userId = user?.id ?? "";
  const query = useQuery({
    queryKey: ["exercise-filters", userId, filters],
    enabled: userId.length > 0,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const db = await getDatabase();
      return new ExerciseRepository(db).getFilterValues(userId, filters);
    },
  });
  return { values: query.data ?? null, isLoading: query.isLoading };
}
