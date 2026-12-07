import type { SessionSnapshot } from "@template/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { SessionRepository, SessionStartError } from "@/data/session.repository";
import { getDatabase } from "@/db/database";
import { currentMonth, monthRange, type MonthRef } from "@/domain/calendar";
import { localWriteEvents } from "@/lib/local-write-events";
import { useSession } from "@/store/session.store";
import { useMemo } from "react";

function useUserId(): string {
  return useSession().user?.id ?? "";
}

export function useCalendarCounts(month: MonthRef) {
  const userId = useUserId();
  const range = monthRange(month);
  const query = useQuery({
    queryKey: ["session-calendar", userId, range.fromDay, range.toDay],
    enabled: userId.length > 0,
    queryFn: async () => {
      const db = await getDatabase();
      return new SessionRepository(db).calendar(userId, range.fromDay, range.toDay);
    },
  });
  return useMemo(() => query.data ?? {}, [query.data]);
}

export function useSessionsForDay(day: string | null) {
  const userId = useUserId();
  const query = useQuery({
    queryKey: ["sessions-day", userId, day],
    enabled: Boolean(userId && day),
    queryFn: async () => {
      const db = await getDatabase();
      return new SessionRepository(db).listForDay(userId, day as string);
    },
  });
  return { sessions: query.data ?? [], isLoading: query.isLoading };
}

export function useSessionById(sessionId: string | undefined) {
  const userId = useUserId();
  const query = useQuery({
    queryKey: ["session", userId, sessionId],
    enabled: Boolean(userId && sessionId),
    queryFn: async () => {
      const db = await getDatabase();
      return new SessionRepository(db).getById(userId, sessionId as string);
    },
  });
  return { session: query.data ?? null, isLoading: query.isLoading };
}

export interface StartSessionInput {
  templateId: string;
  loopId?: string | null;
}

export function useStartSession() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async ({ templateId, loopId }: StartSessionInput) => {
      const db = await getDatabase();
      return new SessionRepository(db).startWorkoutFromTemplate(userId, templateId, loopId);
    },
    onSuccess: async (session) => {
      invalidateSessions(queryClient, userId);
      void queryClient.invalidateQueries({ queryKey: ["session", userId, session.id] });
      localWriteEvents.emit();
    },
  });
}

/** Starts a session from an already frozen snapshot (tests, future replay). */
export function useStartSessionFromSnapshot() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async (input: {
      templateId: string | null;
      loopId: string | null;
      loopEntryId: string | null;
      countedInLoop: boolean;
      snapshot: SessionSnapshot;
    }) => {
      const db = await getDatabase();
      return new SessionRepository(db).startSession(userId, input);
    },
    onSuccess: async (session) => {
      invalidateSessions(queryClient, userId);
      void queryClient.invalidateQueries({ queryKey: ["session", userId, session.id] });
      localWriteEvents.emit();
    },
  });
}

export function useCancelSession() {
  const queryClient = useQueryClient();
  const userId = useUserId();
  return useMutation({
    mutationFn: async (sessionId: string) => {
      const db = await getDatabase();
      await new SessionRepository(db).delete(userId, sessionId);
    },
    onSuccess: async (_result, sessionId) => {
      invalidateSessions(queryClient, userId);
      void queryClient.invalidateQueries({ queryKey: ["session", userId, sessionId] });
      localWriteEvents.emit();
    },
  });
}

/** Sessions counted in the calendar, used by the history tab. */
export function useFinishedSessions(
  options: {
    filter?: "all" | "completed" | "ended_early";
    search?: string;
    limit?: number;
  } = {}
) {
  const userId = useUserId();
  const filter = options.filter ?? "all";
  const search = options.search ?? "";
  const limit = options.limit ?? 300;
  const query = useQuery({
    queryKey: ["sessions", userId, "finished", filter, search, limit],
    enabled: userId.length > 0,
    queryFn: async () => {
      const db = await getDatabase();
      return new SessionRepository(db).listHistory(userId, { filter, search, limit });
    },
  });
  return { sessions: query.data ?? [], isLoading: query.isLoading };
}

function invalidateSessions(queryClient: ReturnType<typeof useQueryClient>, userId: string): void {
  void queryClient.invalidateQueries({ queryKey: ["session-calendar", userId] });
  void queryClient.invalidateQueries({ queryKey: ["sessions-day", userId] });
  void queryClient.invalidateQueries({ queryKey: ["sessions", userId] });
  void queryClient.invalidateQueries({ queryKey: ["sessions-in-progress", userId] });
}

/** True when starting is impossible; the UI explains why. */
export function startErrorMessage(error: unknown): string | null {
  if (!error) return null;
  if (error instanceof SessionStartError) return error.code;
  return error instanceof Error ? error.message : String(error);
}

/** Convenience for the first month to prefetch: the current one. */
export const initialMonth = currentMonth;
