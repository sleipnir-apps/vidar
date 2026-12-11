import type { PerformedSegment, TrackingType } from "@template/contracts";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";

import { SessionRepository } from "@/data/session.repository";
import { SettingsRepository } from "@/data/settings.repository";
import { getDatabase } from "@/db/database";
import type { LocalExercise } from "@/db/rows";
import { computeRecords, type ExerciseRecords, type PastSet } from "@/domain/session-records";
import type { RatingValues, StepValues } from "@/domain/session-plan";
import { localWriteEvents } from "@/lib/local-write-events";
import { useSession } from "@/store/session.store";
import type { LocalSession } from "@/data/session.repository";

function useUserId(): string {
  return useSession().user?.id ?? "";
}

const KEEP_AWAKE_KEY = "keepAwakeOnLive";

function invalidateSession(queryClient: QueryClient, userId: string, session: LocalSession): void {
  queryClient.setQueryData(["session", userId, session.id], session);
  void queryClient.invalidateQueries({ queryKey: ["sessions-in-progress", userId] });
  void queryClient.invalidateQueries({ queryKey: ["sessions", userId] });
  void queryClient.invalidateQueries({ queryKey: ["session-calendar", userId] });
  void queryClient.invalidateQueries({ queryKey: ["sessions-day", userId] });
  void queryClient.invalidateQueries({ queryKey: ["exercise-history", userId] });
  void queryClient.invalidateQueries({ queryKey: ["session-sets", userId] });
}

function useLiveAction<TVariables>(
  action: (
    repository: SessionRepository,
    userId: string,
    variables: TVariables
  ) => Promise<LocalSession>,
  options: { delayMs: number; finishing?: boolean }
) {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async (variables: TVariables) => {
      const db = await getDatabase();
      return action(new SessionRepository(db), userId, variables);
    },
    onSuccess: (session) => {
      invalidateSession(queryClient, userId, session);
      if (options.finishing) {
        void queryClient.invalidateQueries({ queryKey: ["routines", userId] });
        void queryClient.invalidateQueries({ queryKey: ["routine-active", userId] });
        void queryClient.invalidateQueries({ queryKey: ["previous-session", userId] });
      }
      localWriteEvents.emit({ delayMs: options.delayMs });
    },
  });
}

/** Latest live session, for the resume banner. */
export function useInProgressSession() {
  const userId = useUserId();
  const query = useQuery({
    queryKey: ["sessions-in-progress", userId, "latest"],
    enabled: userId.length > 0,
    queryFn: async () => {
      const db = await getDatabase();
      return new SessionRepository(db).getInProgress(userId);
    },
  });
  return { session: query.data ?? null, isLoading: query.isLoading };
}

/** Every live session, including one pulled from another device. */
export function useInProgressSessions() {
  const userId = useUserId();
  const query = useQuery({
    queryKey: ["sessions-in-progress", userId, "all"],
    enabled: userId.length > 0,
    queryFn: async () => {
      const db = await getDatabase();
      return new SessionRepository(db).listInProgress(userId);
    },
  });
  return { sessions: query.data ?? [], isLoading: query.isLoading };
}

export function useValidateStep() {
  return useLiveAction<{
    sessionId: string;
    stepIndex: number;
    values: StepValues;
    exerciseName: string;
  }>(
    (repository, userId, variables) =>
      repository.validateStep(
        userId,
        variables.sessionId,
        variables.stepIndex,
        variables.values,
        variables.exerciseName
      ),
    { delayMs: 0 }
  );
}

export function useApplyRating() {
  return useLiveAction<{
    sessionId: string;
    stepIndex: number;
    rating: RatingValues;
    exerciseName: string;
  }>(
    (repository, userId, variables) =>
      repository.applyRating(
        userId,
        variables.sessionId,
        variables.stepIndex,
        variables.rating,
        variables.exerciseName
      ),
    { delayMs: 2000 }
  );
}

export function useGoToStep() {
  return useLiveAction<{ sessionId: string; stepIndex: number }>(
    (repository, userId, variables) =>
      repository.goToStep(userId, variables.sessionId, variables.stepIndex),
    { delayMs: 2000 }
  );
}

export function useSkipRest() {
  return useLiveAction<{ sessionId: string }>(
    (repository, userId, variables) => repository.skipRest(userId, variables.sessionId),
    { delayMs: 2000 }
  );
}

export function useSkipExercise() {
  return useLiveAction<{ sessionId: string; blockIndex: number }>(
    (repository, userId, variables) =>
      repository.skipExercise(userId, variables.sessionId, variables.blockIndex),
    { delayMs: 2000 }
  );
}

export function useFinishSession() {
  return useLiveAction<{ sessionId: string; early: boolean; countInLoop: boolean }>(
    (repository, userId, variables) =>
      repository.finish(userId, variables.sessionId, {
        early: variables.early,
        countInLoop: variables.countInLoop,
      }),
    { delayMs: 0, finishing: true }
  );
}

export function useAddStep() {
  return useLiveAction<{ sessionId: string; stepIndex: number; permanent: boolean }>(
    (repository, userId, variables) =>
      repository.addStep(userId, variables.sessionId, variables.stepIndex, {
        permanent: variables.permanent,
      }),
    { delayMs: 2000 }
  );
}

export function useRemoveStep() {
  return useLiveAction<{ sessionId: string; stepIndex: number; permanent: boolean }>(
    (repository, userId, variables) =>
      repository.removeStep(userId, variables.sessionId, variables.stepIndex, {
        permanent: variables.permanent,
      }),
    { delayMs: 2000 }
  );
}

export function useAddExerciseToSession() {
  return useLiveAction<{
    sessionId: string;
    exercise: Pick<LocalExercise, "id" | "name" | "trackingType">;
    permanent: boolean;
    afterBlockIndex: number | null;
  }>(
    (repository, userId, variables) =>
      repository.addExercise(userId, variables.sessionId, variables.exercise, {
        permanent: variables.permanent,
        afterBlockIndex: variables.afterBlockIndex,
      }),
    { delayMs: 2000 }
  );
}

export function useRemoveExerciseFromSession() {
  return useLiveAction<{
    sessionId: string;
    blockId: string;
    itemId: string;
    permanent: boolean;
  }>(
    (repository, userId, variables) =>
      repository.removeExercise(userId, variables.sessionId, variables.blockId, variables.itemId, {
        permanent: variables.permanent,
      }),
    { delayMs: 2000 }
  );
}

export function useReorderSessionExercises() {
  return useLiveAction<{
    sessionId: string;
    fromBlockIndex: number;
    toBlockIndex: number;
    permanent: boolean;
  }>(
    (repository, userId, variables) =>
      repository.reorderExercises(
        userId,
        variables.sessionId,
        variables.fromBlockIndex,
        variables.toBlockIndex,
        { permanent: variables.permanent }
      ),
    { delayMs: 2000 }
  );
}

export function useSetSessionFallbackVariant() {
  return useLiveAction<{
    sessionId: string;
    blockId: string;
    itemId: string;
    variantId: string | null;
    permanent: boolean;
  }>(
    (repository, userId, variables) =>
      repository.setFallbackVariant(
        userId,
        variables.sessionId,
        variables.blockId,
        variables.itemId,
        variables.variantId,
        { permanent: variables.permanent }
      ),
    { delayMs: 2000 }
  );
}

export function useSetSessionNotes() {
  return useLiveAction<{ sessionId: string; notes: string | null }>(
    (repository, userId, variables) =>
      repository.setNotes(userId, variables.sessionId, variables.notes),
    { delayMs: 2000, finishing: true }
  );
}

export function useCorrectSet() {
  return useLiveAction<{
    sessionId: string;
    setId: string;
    segmentValues: PerformedSegment[];
    feeling: number | null;
    rpe: number | null;
  }>(
    (repository, userId, variables) =>
      repository.correctSet(userId, variables.sessionId, variables.setId, {
        segments: variables.segmentValues,
        feeling: variables.feeling,
        rpe: variables.rpe,
      }),
    { delayMs: 2000, finishing: true }
  );
}

export function usePastSetsForExercise(exerciseId: string | undefined) {
  const userId = useUserId();
  const query = useQuery({
    queryKey: ["exercise-history", userId, exerciseId],
    enabled: userId.length > 0 && Boolean(exerciseId),
    queryFn: async () => {
      const db = await getDatabase();
      return new SessionRepository(db).pastSetsForExercise(userId, exerciseId as string);
    },
  });
  return { sets: query.data ?? [], isLoading: query.isLoading };
}

/** Performed sets of one session, joined with their exercise metadata. */
export function useSessionPastSets(sessionId: string | undefined) {
  const userId = useUserId();
  const query = useQuery({
    queryKey: ["session-sets", userId, sessionId],
    enabled: userId.length > 0 && Boolean(sessionId),
    queryFn: async () => {
      const db = await getDatabase();
      return new SessionRepository(db).pastSetsForSession(userId, sessionId as string);
    },
  });
  return { sets: query.data ?? [], isLoading: query.isLoading };
}

/** Screen-awake preference, persisted locally and applied while live. */
export function useKeepAwakePreference() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  const query = useQuery({
    queryKey: ["keep-awake", userId],
    enabled: userId.length > 0,
    queryFn: async () => {
      const db = await getDatabase();
      return new SettingsRepository(db).getAppSetting(userId, KEEP_AWAKE_KEY);
    },
  });
  const mutation = useMutation({
    mutationFn: async (enabled: boolean) => {
      const db = await getDatabase();
      await new SettingsRepository(db).setAppSetting(userId, KEEP_AWAKE_KEY, String(enabled));
      return enabled;
    },
    onSuccess: (enabled) => {
      queryClient.setQueryData(["keep-awake", userId], String(enabled));
    },
  });
  return {
    enabled: query.data !== "false",
    isLoading: query.isLoading,
    setEnabled: (enabled: boolean) => mutation.mutate(enabled),
  };
}

export function useExerciseRecords(
  exerciseId: string | undefined,
  trackingType: TrackingType | undefined
) {
  const { sets } = usePastSetsForExercise(exerciseId);
  const records: ExerciseRecords | null =
    trackingType === undefined ? null : computeRecords(sets, trackingType);
  return { records, sets };
}

export function usePreviousSession(session: LocalSession | null) {
  const userId = useUserId();
  const query = useQuery({
    queryKey: ["previous-session", userId, session?.id],
    enabled: userId.length > 0 && Boolean(session) && session?.status !== "in_progress",
    queryFn: async () => {
      const db = await getDatabase();
      const repository = new SessionRepository(db);
      const current = session ? await repository.getById(userId, session.id) : null;
      return current ? repository.previousSession(userId, current) : null;
    },
  });
  return { previous: query.data ?? null, isLoading: query.isLoading };
}

/** Occurrences of one exercise, grouped by finished session, newest first. */
export function useExerciseHistory(exerciseId: string | undefined) {
  const { sets } = usePastSetsForExercise(exerciseId);
  const groups: Array<{ sessionId: string; startedAt: string; sets: PastSet[] }> = [];
  const bySession = new Map<string, PastSet[]>();
  for (const set of sets) {
    const list = bySession.get(set.sessionId) ?? [];
    list.push(set);
    bySession.set(set.sessionId, list);
  }
  for (const [sessionId, sessionSets] of bySession) {
    groups.push({ sessionId, startedAt: sessionSets[0].startedAt, sets: sessionSets });
  }
  groups.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return { groups, sets };
}
