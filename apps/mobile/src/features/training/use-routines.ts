import type { RoutineDataBase } from "@template/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { RoutineRepository } from "@/data/routine.repository";
import { getDatabase } from "@/db/database";
import { refreshMediaPins } from "@/features/media/media-cache.service";
import { localWriteEvents } from "@/lib/local-write-events";
import { useSession } from "@/store/session.store";

function useUserId(): string {
  return useSession().user?.id ?? "";
}

function invalidateLoops(
  queryClient: ReturnType<typeof useQueryClient>,
  userId: string,
  routineId?: string
): void {
  void queryClient.invalidateQueries({ queryKey: ["routines", userId] });
  void queryClient.invalidateQueries({ queryKey: ["next-session", userId] });
  if (routineId) {
    void queryClient.invalidateQueries({ queryKey: ["routine", userId, routineId] });
  }
}

export function useRoutines() {
  const userId = useUserId();
  const query = useQuery({
    queryKey: ["routines", userId],
    enabled: userId.length > 0,
    queryFn: async () => {
      const db = await getDatabase();
      return new RoutineRepository(db).list(userId);
    },
  });
  return {
    routines: query.data ?? [],
    active: (query.data ?? []).find((routine) => routine.status === "active") ?? null,
    isLoading: query.isLoading,
    refetch: () => {
      void query.refetch();
    },
  };
}

export function useRoutine(routineId: string | undefined) {
  const userId = useUserId();
  const query = useQuery({
    queryKey: ["routine", userId, routineId],
    enabled: Boolean(userId && routineId),
    queryFn: async () => {
      const db = await getDatabase();
      return new RoutineRepository(db).getById(userId, routineId as string);
    },
  });
  return { routine: query.data ?? null, isLoading: query.isLoading };
}

export function useCreateRoutine() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async ({ data, activate }: { data: RoutineDataBase; activate: boolean }) => {
      const db = await getDatabase();
      return new RoutineRepository(db).create(userId, data, { activate });
    },
    onSuccess: async (routine) => {
      invalidateLoops(queryClient, userId, routine.id);
      await pins(userId);
      localWriteEvents.emit();
    },
  });
}

export function useUpdateRoutine() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async ({
      id,
      data,
      activate,
    }: {
      id: string;
      data: RoutineDataBase;
      activate: boolean;
    }) => {
      const db = await getDatabase();
      return new RoutineRepository(db).update(userId, id, data, { activate });
    },
    onSuccess: async (routine) => {
      invalidateLoops(queryClient, userId, routine.id);
      await pins(userId);
      localWriteEvents.emit();
    },
  });
}

export function useRoutineAction() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async ({
      id,
      action,
    }: {
      id: string;
      action: "activate" | "archive" | "advance" | "delete";
    }) => {
      const db = await getDatabase();
      const repository = new RoutineRepository(db);
      if (action === "activate") await repository.activate(userId, id);
      if (action === "archive") await repository.archive(userId, id);
      if (action === "advance") await repository.advance(userId, id);
      if (action === "delete") await repository.delete(userId, id);
    },
    onSuccess: async (_result, { id }) => {
      invalidateLoops(queryClient, userId, id);
      void queryClient.invalidateQueries({ queryKey: ["active-loop", userId] });
      await pins(userId);
      localWriteEvents.emit();
    },
  });
}

export function useDuplicateRoutine() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async (id: string) => {
      const db = await getDatabase();
      return new RoutineRepository(db).duplicate(userId, id);
    },
    onSuccess: async (routine) => {
      invalidateLoops(queryClient, userId, routine.id);
      await pins(userId);
      localWriteEvents.emit();
    },
  });
}

async function pins(userId: string): Promise<void> {
  const db = await getDatabase();
  await refreshMediaPins(db, userId);
}
