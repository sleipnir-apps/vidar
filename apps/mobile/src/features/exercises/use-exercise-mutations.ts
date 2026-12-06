import type {
  CreateExerciseVariantInput,
  CustomExerciseInput,
  SimilarExercisesResponse,
  UpdateCustomExerciseInput,
} from "@template/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "@/api/client";
import { FavoriteRepository } from "@/data/favorite.repository";
import { ExerciseRepository } from "@/data/exercise.repository";
import { VariantRepository, type LocalVariant } from "@/data/variant.repository";
import { getDatabase } from "@/db/database";
import type { LocalExercise } from "@/db/rows";
import { refreshMediaPins } from "@/features/media/media-cache.service";
import { localWriteEvents } from "@/lib/local-write-events";
import { useNetwork } from "@/store/network.store";
import { useSession } from "@/store/session.store";

function useUserId(): string {
  return useSession().user?.id ?? "";
}

function invalidateExerciseData(
  queryClient: ReturnType<typeof useQueryClient>,
  userId: string,
  exerciseId?: string
): void {
  void queryClient.invalidateQueries({ queryKey: ["exercises", userId] });
  void queryClient.invalidateQueries({ queryKey: ["exercise-filters", userId] });
  if (exerciseId) {
    void queryClient.invalidateQueries({ queryKey: ["exercise", userId, exerciseId] });
  }
}

/** The star updates every cached list immediately, then syncs in the queue. */
export function useToggleFavorite() {
  const queryClient = useQueryClient();
  const userId = useUserId();

  return useMutation<
    boolean,
    Error,
    { exerciseId: string; next: boolean },
    { previous: Array<[readonly unknown[], unknown]> }
  >({
    mutationFn: async ({ exerciseId }) => {
      const db = await getDatabase();
      return new FavoriteRepository(db).toggle(userId, exerciseId);
    },
    onMutate: async ({ exerciseId, next }) => {
      await queryClient.cancelQueries({ queryKey: ["exercises", userId] });
      const previous = queryClient.getQueriesData({ queryKey: ["exercises", userId] });

      queryClient.setQueriesData({ queryKey: ["exercises", userId] }, (data: unknown) => {
        if (!data || typeof data !== "object" || !("pages" in data)) return data;
        const infinite = data as { pages: Array<{ data: LocalExercise[] }> };
        return {
          ...infinite,
          pages: infinite.pages.map((page) => ({
            ...page,
            data: page.data.map((exercise) =>
              exercise.id === exerciseId ? { ...exercise, isFavorite: next } : exercise
            ),
          })),
        };
      });
      queryClient.setQueryData<LocalExercise | null>(
        ["exercise", userId, exerciseId],
        (exercise) => (exercise ? { ...exercise, isFavorite: next } : exercise)
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      for (const [key, data] of context?.previous ?? []) {
        queryClient.setQueryData(key, data);
      }
    },
    onSettled: async (_data, _error, { exerciseId }) => {
      invalidateExerciseData(queryClient, userId, exerciseId);
      const db = await getDatabase();
      await refreshMediaPins(db, userId);
      localWriteEvents.emit();
    },
  });
}

export function useCreateCustomExercise() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation<LocalExercise, Error, CustomExerciseInput>({
    mutationFn: async (input) => {
      const db = await getDatabase();
      return new ExerciseRepository(db).createCustom(userId, input);
    },
    onSuccess: async () => {
      invalidateExerciseData(queryClient, userId);
      localWriteEvents.emit();
    },
  });
}

export function useUpdateCustomExercise() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation<LocalExercise, Error, { id: string; patch: UpdateCustomExerciseInput }>({
    mutationFn: async ({ id, patch }) => {
      const db = await getDatabase();
      return new ExerciseRepository(db).updateCustom(userId, id, patch);
    },
    onSuccess: async (exercise) => {
      invalidateExerciseData(queryClient, userId, exercise.id);
      localWriteEvents.emit();
    },
  });
}

export function useDeleteCustomExercise() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation<void, Error, string>({
    mutationFn: async (id) => {
      const db = await getDatabase();
      await new ExerciseRepository(db).deleteCustom(userId, id);
    },
    onSuccess: async (_data, id) => {
      invalidateExerciseData(queryClient, userId, id);
      localWriteEvents.emit();
    },
  });
}

export function useVariants(exerciseId: string | undefined): {
  variants: LocalVariant[];
  isLoading: boolean;
} {
  const userId = useUserId();
  const query = useQuery({
    queryKey: ["variants", userId, exerciseId],
    enabled: Boolean(userId && exerciseId),
    queryFn: async () => {
      const db = await getDatabase();
      return new VariantRepository(db).list(userId, exerciseId as string);
    },
  });
  return { variants: query.data ?? [], isLoading: query.isLoading };
}

export function useCreateVariant(exerciseId: string) {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation<LocalVariant, Error, CreateExerciseVariantInput>({
    mutationFn: async (input) => {
      const db = await getDatabase();
      return new VariantRepository(db).create(userId, exerciseId, input);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["variants", userId, exerciseId] });
      localWriteEvents.emit();
    },
  });
}

export function useDeleteVariant(exerciseId: string) {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation<void, Error, string>({
    mutationFn: async (id) => {
      const db = await getDatabase();
      await new VariantRepository(db).softDelete(userId, id);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["variants", userId, exerciseId] });
      localWriteEvents.emit();
    },
  });
}

/**
 * Variant suggestions: the API's similarity when reachable, otherwise a local
 * same-body-part / same-target fallback so the flow works offline.
 */
export function useVariantSuggestions(exercise: LocalExercise | null): Array<{
  id: string;
  label: string;
}> {
  const { user } = useSession();
  const userId = user?.id ?? "";
  const online = useNetwork().online !== false;
  const query = useQuery({
    queryKey: ["variant-suggestions", userId, exercise?.id, online],
    enabled: Boolean(exercise),
    queryFn: async () => {
      if (!exercise) return [];
      if (online) {
        try {
          const response = await apiClient<SimilarExercisesResponse>(
            `/exercises/${encodeURIComponent(exercise.id)}/similar`
          );
          return response.data.map((item) => ({ id: item.id, label: item.name }));
        } catch {
          // Fall through to the local suggestions when offline or failed.
        }
      }
      const db = await getDatabase();
      const local = await new ExerciseRepository(db).suggestSimilar(userId, {
        id: exercise.id,
        bodyPart: exercise.bodyPart,
        target: exercise.target,
      });
      return local.map((item) => ({ id: item.id, label: item.name }));
    },
  });
  return query.data ?? [];
}
