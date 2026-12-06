import { Platform } from "react-native";

import { authEvents } from "@/lib/auth-events";
import { authStore } from "@/store/auth.store";
import { env } from "../config/env";
import { ApiError } from "./api-error";

/** Single source: mirrors apps/api config/api-prefix.ts. */
const API_PREFIX = "/api/v1";

const TIMEOUT_MS = 10000;
const REFRESH_TIMEOUT_MS = 10000;

export class NetworkError extends Error {
  constructor(message = "NETWORK_UNAVAILABLE") {
    super(message);
    this.name = "NetworkError";
  }
}

interface RequestOptions extends RequestInit {
  timeout?: number;
  /**
   * Ne pas tenter le refresh automatique sur 401. À mettre sur les routes
   * d'auth (login, register, refresh, logout) où un 401 signifie autre
   * chose qu'un token d'accès expiré (mauvais identifiants, etc.).
   */
  skipRefresh?: boolean;
}

const CLIENT_PLATFORM = Platform.OS === "web" ? "web" : "mobile";

export async function apiClient<T>(path: string, options: RequestOptions = {}): Promise<T> {
  try {
    return await doFetch<T>(path, options);
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 401 && !options.skipRefresh) {
      const outcome = await refreshAccessTokenOutcome();
      if (outcome === "refreshed") {
        return doFetch<T>(path, { ...options, skipRefresh: true });
      }
      if (outcome === "network") {
        throw new NetworkError();
      }
    }
    throw error;
  }
}

async function doFetch<T>(path: string, options: RequestOptions): Promise<T> {
  const { timeout = TIMEOUT_MS, skipRefresh: _skipRefresh, ...init } = options;

  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);

  const token = await authStore.getAccessToken();

  const headers = new Headers(init.headers);
  if (init.body !== undefined && init.body !== null) {
    headers.set("Content-Type", "application/json");
  }
  headers.set("X-Client-Platform", CLIENT_PLATFORM);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  void _skipRefresh;

  try {
    const response = await fetch(`${env.apiUrl}${API_PREFIX}${path}`, {
      ...init,
      headers,
      // Send cookies (the httpOnly refresh token on web) cross-origin.
      credentials: "include",
      signal: controller.signal,
    });

    clearTimeout(id);

    if (!response.ok) {
      throw new ApiError(await readErrorPayload(response), response.status);
    }

    if (response.status === 204) {
      return {} as T;
    }

    return (await response.json()) as T;
  } catch (error) {
    clearTimeout(id);
    if (error instanceof ApiError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new NetworkError("NETWORK_TIMEOUT");
    }
    throw new NetworkError();
  }
}

type RefreshOutcome = "refreshed" | "unauthorized" | "network";

let refreshPromise: Promise<RefreshOutcome> | null = null;

/**
 * Refreshes the access token. Concurrent 401s all await the same request:
 * the refresh token is single-use, so firing two would revoke the session.
 *
 * A network failure does NOT log the user out: offline use must stay possible.
 * Only a 401/403 from the refresh endpoint ends the session.
 */
export function refreshAccessTokenOutcome(): Promise<RefreshOutcome> {
  if (!refreshPromise) {
    refreshPromise = performRefresh().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

/** Media downloads and startup checks use this boolean form. */
export async function refreshAccessToken(): Promise<boolean> {
  return (await refreshAccessTokenOutcome()) === "refreshed";
}

async function performRefresh(): Promise<RefreshOutcome> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), REFRESH_TIMEOUT_MS);

  try {
    const isWeb = Platform.OS === "web";
    const refreshToken = await authStore.getRefreshToken();

    // Native clients must present a token. Without one the session is already
    // unrecoverable: don't hammer the API with an empty body on every 401.
    if (!isWeb && !refreshToken) {
      return endSession();
    }

    const body = refreshToken ? JSON.stringify({ refreshToken }) : undefined;

    const response = await fetch(`${env.apiUrl}${API_PREFIX}/auth/refresh`, {
      method: "POST",
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        "X-Client-Platform": CLIENT_PLATFORM,
      },
      body,
      credentials: "include",
      signal: controller.signal,
    });
    clearTimeout(id);

    // 400 = malformed refresh payload, 401/403 = token missing/invalid/revoked.
    // All three mean the session cannot be recovered; do not keep retrying.
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      return endSession();
    }
    if (!response.ok) {
      // 5xx is a server problem, not a revoked session: keep the user in.
      return "network";
    }

    const data = (await response.json()) as { accessToken?: string; refreshToken?: string };
    if (!data.accessToken) {
      return endSession();
    }
    await authStore.setTokens({
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
    });
    authEvents.notifyTokensChanged();
    return "refreshed";
  } catch {
    clearTimeout(id);
    return "network";
  }
}

/** Drops the local session and notifies the app; the refresh cannot succeed. */
async function endSession(): Promise<RefreshOutcome> {
  await authStore.clearTokens();
  authEvents.emit();
  return "unauthorized";
}

async function readErrorPayload(response: Response): Promise<{
  error: { code: string; message: string; details?: unknown[] };
  requestId: string;
}> {
  try {
    const payload = (await response.json()) as {
      error?: { code?: string; message?: string; details?: unknown[] };
      requestId?: string;
    };
    if (payload?.error?.message) {
      return {
        error: {
          code: payload.error.code ?? `HTTP_${response.status}`,
          message: payload.error.message,
          details: payload.error.details,
        },
        requestId: payload.requestId ?? "",
      };
    }
  } catch {
    // Non-JSON error bodies (proxy, gateway) fall through to the generic one.
  }
  return {
    error: { code: `HTTP_${response.status}`, message: "Erreur du serveur." },
    requestId: "",
  };
}
