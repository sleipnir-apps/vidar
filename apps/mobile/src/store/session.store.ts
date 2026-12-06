import type { UserDto } from "@template/contracts";
import { useSyncExternalStore } from "react";

import { apiClient } from "@/api/client";
import { ApiError } from "@/api/api-error";
import { authEvents } from "@/lib/auth-events";
import { authStore } from "./auth.store";

export interface SessionState {
  status: "loading" | "authenticated" | "unauthenticated";
  user: UserDto | null;
}

let state: SessionState = { status: "loading", user: null };
const listeners = new Set<() => void>();

function emit(next: SessionState): void {
  state = next;
  for (const listener of listeners) listener();
}

/**
 * Restores the session from secure storage, without any network call, so the
 * app opens instantly and stays usable offline.
 */
export async function initSession(): Promise<SessionState> {
  const [token, user] = await Promise.all([authStore.getAccessToken(), authStore.getUser()]);
  if (token && user) {
    emit({ status: "authenticated", user });
    void validateSession();
  } else {
    emit({ status: "unauthenticated", user: null });
  }
  return state;
}

/** Refreshes the cached profile in the background; network errors are ignored. */
async function validateSession(): Promise<void> {
  try {
    const response = await apiClient<{ user: UserDto }>("/auth/me");
    await authStore.setUser(response.user);
    if (state.status === "authenticated") {
      emit({ status: "authenticated", user: response.user });
    }
  } catch (error) {
    // An ApiError here means the server rejected the session (401/403).
    // Network failures must not log the user out.
    if (error instanceof ApiError && (error.statusCode === 401 || error.statusCode === 403)) {
      await clearSession();
    }
  }
}

export async function setSession(user: UserDto): Promise<void> {
  await authStore.setUser(user);
  emit({ status: "authenticated", user });
}

export async function clearSession(): Promise<void> {
  await authStore.clearTokens();
  emit({ status: "unauthenticated", user: null });
}

export const sessionStore = {
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getSnapshot(): SessionState {
    return state;
  },
};

// A refresh rejected by the API ends the session; a network failure does not.
authEvents.onSessionExpired(() => {
  void clearSession();
});

export function useSession(): SessionState {
  return useSyncExternalStore(
    sessionStore.subscribe,
    sessionStore.getSnapshot,
    sessionStore.getSnapshot
  );
}
