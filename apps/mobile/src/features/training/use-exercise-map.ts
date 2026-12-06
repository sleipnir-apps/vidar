import { useQuery } from "@tanstack/react-query";

import { ExerciseRepository } from "@/data/exercise.repository";
import type { LocalExercise } from "@/db/rows";
import { getDatabase } from "@/db/database";
import { useSession } from "@/store/session.store";

/**
 * Loads the exercises referenced by a template or loop in one query. Missing
 * ids (deleted custom exercise, catalog not downloaded) are simply absent;
 * callers display the "Exercice indisponible" fallback.
 */
export function useExerciseMap(exerciseIds: string[]): {
  exercises: Map<string, LocalExercise>;
  isLoading: boolean;
} {
  const userId = useSession().user?.id ?? "";
  const ids = [...new Set(exerciseIds)].sort();
  const query = useQuery({
    queryKey: ["exercise-map", userId, ids],
    enabled: userId.length > 0 && ids.length > 0,
    queryFn: async () => {
      const db = await getDatabase();
      const repository = new ExerciseRepository(db);
      const loaded = await Promise.all(ids.map((id) => repository.getById(userId, id)));
      const map = new Map<string, LocalExercise>();
      for (const exercise of loaded) {
        if (exercise) map.set(exercise.id, exercise);
      }
      return map;
    },
  });
  return { exercises: query.data ?? new Map(), isLoading: query.isLoading };
}
