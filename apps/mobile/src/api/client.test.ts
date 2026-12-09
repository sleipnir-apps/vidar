import { afterEach, expect, mock, test } from "bun:test";

import { createReactNativeMock } from "@/test/react-native-mock";

// The client reads Platform.OS at module scope, so the mocks must be
// registered before the module is imported (hence the dynamic import below).
mock.module("react-native", () => createReactNativeMock("web"));
mock.module("expo-secure-store", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));

function memoryStorage(): { values: Map<string, string>; storage: Storage } {
  const values = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key: string) => values.get(key) ?? null,
    key: (index: number) => [...values.keys()][index] ?? null,
    removeItem: (key: string) => {
      values.delete(key);
    },
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
  return { values, storage };
}

const session = memoryStorage();
const local = memoryStorage();
const sessionValues = session.values;
(globalThis as { sessionStorage?: Storage }).sessionStorage = session.storage;
(globalThis as { localStorage?: Storage }).localStorage = local.storage;

const { refreshAccessTokenOutcome } = await import("./client");
const { tokenStorage } = await import("@/lib/storage");
const { authEvents } = await import("@/lib/auth-events");

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  sessionValues.clear();
  local.values.clear();
});

test("web refresh sends the session token in the body and stores the rotation", async () => {
  await tokenStorage.setRefreshToken("old-refresh");

  const captured: { value?: { url: string; init: RequestInit } } = {};
  let tokenNotifications = 0;
  const unsubscribe = authEvents.onTokensChanged(() => {
    tokenNotifications += 1;
  });
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    captured.value = { url: String(url), init: init ?? {} };
    return new Response(
      JSON.stringify({ accessToken: "new-access", refreshToken: "new-refresh" }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }) as typeof fetch;

  const outcome = await refreshAccessTokenOutcome();

  expect(outcome).toBe("refreshed");
  expect(captured.value).toBeDefined();
  expect(captured.value?.url).toEndWith("/api/v1/auth/refresh");
  expect(captured.value?.init.method).toBe("POST");
  expect(captured.value?.init.credentials).toBe("include");
  expect((captured.value?.init.headers as Record<string, string>)["X-Client-Platform"]).toBe("web");
  expect(captured.value?.init.body).toBe(JSON.stringify({ refreshToken: "old-refresh" }));
  expect(tokenNotifications).toBe(1);

  expect(await tokenStorage.getRefreshToken()).toBe("new-refresh");
  expect(await tokenStorage.getAccessToken()).toBe("new-access");
  unsubscribe();
});

test("web refresh still calls the API without a local token (cookie path)", async () => {
  const captured: { init?: RequestInit } = {};
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    captured.init = init ?? {};
    return new Response(JSON.stringify({ accessToken: "new-access" }), { status: 200 });
  }) as typeof fetch;

  const outcome = await refreshAccessTokenOutcome();

  expect(outcome).toBe("refreshed");
  expect(captured.init?.body).toBeUndefined();
  expect((captured.init?.headers as Record<string, string>)["Content-Type"]).toBeUndefined();
});

test("a rejected web refresh ends the session and clears both tokens", async () => {
  await tokenStorage.setRefreshToken("revoked");
  await tokenStorage.setAccessToken("stale-access");

  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ error: { message: "Refresh token révoqué" } }), {
      status: 401,
    })) as unknown as typeof fetch;

  const outcome = await refreshAccessTokenOutcome();

  expect(outcome).toBe("unauthorized");
  expect(await tokenStorage.getRefreshToken()).toBeNull();
  expect(await tokenStorage.getAccessToken()).toBeNull();
});
