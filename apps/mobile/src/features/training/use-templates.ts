import type { WorkoutTemplateData } from "@template/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";

import { getDatabase } from "@/db/database";
import {
  TemplateInUseError,
  WorkoutTemplateRepository,
  type LoopReference,
} from "@/data/workout-template.repository";
import { refreshMediaPins } from "@/features/media/media-cache.service";
import { localWriteEvents } from "@/lib/local-write-events";
import { useSession } from "@/store/session.store";

function useUserId(): string {
  return useSession().user?.id ?? "";
}

function invalidateTemplates(
  queryClient: ReturnType<typeof useQueryClient>,
  userId: string,
  templateId?: string
): void {
  void queryClient.invalidateQueries({ queryKey: ["templates", userId] });
  void queryClient.invalidateQueries({ queryKey: ["routines", userId] });
  void queryClient.invalidateQueries({ queryKey: ["next-session", userId] });
  if (templateId) {
    void queryClient.invalidateQueries({ queryKey: ["template", userId, templateId] });
  }
}

export function useTemplates() {
  const userId = useUserId();
  const query = useQuery({
    queryKey: ["templates", userId],
    enabled: userId.length > 0,
    queryFn: async () => {
      const db = await getDatabase();
      return new WorkoutTemplateRepository(db).list(userId);
    },
  });
  return {
    templates: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error instanceof Error ? query.error.message : null,
    refetch: () => {
      void query.refetch();
    },
  };
}

export function useTemplate(templateId: string | undefined) {
  const userId = useUserId();
  const query = useQuery({
    queryKey: ["template", userId, templateId],
    enabled: Boolean(userId && templateId),
    queryFn: async () => {
      const db = await getDatabase();
      return new WorkoutTemplateRepository(db).getById(userId, templateId as string);
    },
  });
  return { template: query.data ?? null, isLoading: query.isLoading };
}

export function useCreateTemplate() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async (data: WorkoutTemplateData) => {
      const db = await getDatabase();
      return new WorkoutTemplateRepository(db).create(userId, data);
    },
    onSuccess: async (template) => {
      invalidateTemplates(queryClient, userId, template.id);
      await refreshPins(userId);
      localWriteEvents.emit();
    },
  });
}

export function useUpdateTemplate() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async ({ id, data }: { id: string; data: WorkoutTemplateData }) => {
      const db = await getDatabase();
      return new WorkoutTemplateRepository(db).update(userId, id, data);
    },
    onSuccess: async (template) => {
      invalidateTemplates(queryClient, userId, template.id);
      await refreshPins(userId);
      localWriteEvents.emit();
    },
  });
}

export function useDeleteTemplate() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation<{ loops: LoopReference[] } | void, Error, string>({
    mutationFn: async (id) => {
      const db = await getDatabase();
      try {
        await new WorkoutTemplateRepository(db).delete(userId, id);
      } catch (error) {
        if (error instanceof TemplateInUseError) {
          return { loops: error.loops };
        }
        throw error;
      }
    },
    onSuccess: async (result, id) => {
      if (result) return;
      invalidateTemplates(queryClient, userId, id);
      await refreshPins(userId);
      localWriteEvents.emit();
    },
  });
}

export function useDuplicateTemplate() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async (id: string) => {
      const db = await getDatabase();
      return new WorkoutTemplateRepository(db).duplicate(userId, id);
    },
    onSuccess: async (template) => {
      invalidateTemplates(queryClient, userId, template.id);
      await refreshPins(userId);
      localWriteEvents.emit();
    },
  });
}

/** Exercise ids used by the user's templates, keyed for the media pins. */
export function useTemplateExerciseIds() {
  const userId = useUserId();
  const query = useQuery({
    queryKey: ["template-exercise-ids", userId],
    enabled: userId.length > 0,
    queryFn: async () => {
      const db = await getDatabase();
      return new WorkoutTemplateRepository(db).exerciseIds(userId);
    },
  });
  return useMemo(() => query.data ?? [], [query.data]);
}

async function refreshPins(userId: string): Promise<void> {
  const db = await getDatabase();
  await refreshMediaPins(db, userId);
}
