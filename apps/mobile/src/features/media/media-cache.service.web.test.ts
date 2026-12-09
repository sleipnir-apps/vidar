import { afterEach, expect, mock, test } from "bun:test";

import { createReactNativeMock } from "@/test/react-native-mock";

mock.module("react-native", () => createReactNativeMock("web"));
mock.module("expo-secure-store", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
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
}

(globalThis as { sessionStorage?: Storage }).sessionStorage = memoryStorage();
(globalThis as { localStorage?: Storage }).localStorage = memoryStorage();

const { ensureMediaCached } = await import("./media-cache.service.web");
const { tokenStorage } = await import("@/lib/storage");
type SqlDatabase = import("@/db/sql-database").SqlDatabase;

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("a media download retries with the rotated token after a 401", async () => {
  await tokenStorage.setAccessToken("stale-access");
  await tokenStorage.setRefreshToken("refresh-1");

  const requests: { url: string; authorization: string | null }[] = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    requests.push({ url: String(url), authorization: headers.Authorization ?? null });

    if (String(url).endsWith("/api/v1/auth/refresh")) {
      return new Response(
        JSON.stringify({ accessToken: "fresh-access", refreshToken: "refresh-2" }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    }
    if (headers.Authorization === "Bearer stale-access") {
      return new Response(null, { status: 401 });
    }
    return new Response(new Blob(["image-bytes"]), { status: 200 });
  }) as typeof fetch;

  const uri = await ensureMediaCached({} as SqlDatabase, {
    userId: "user-1",
    exerciseId: "exercise-1",
    remotePath: "/api/v1/media/exercises/exercise-1.png",
    kind: "image",
  });

  expect(uri).toStartWith("blob:");
  expect(requests).toHaveLength(3);
  expect(requests[0]?.authorization).toBe("Bearer stale-access");
  expect(requests[1]?.url).toEndWith("/api/v1/auth/refresh");
  expect(requests[2]?.authorization).toBe("Bearer fresh-access");
  expect(await tokenStorage.getRefreshToken()).toBe("refresh-2");
});

test("concurrent requests for the same media share one download", async () => {
  await tokenStorage.setAccessToken("access");

  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 10));
    return new Response(new Blob(["image-bytes"]), { status: 200 });
  }) as unknown as typeof fetch;

  const request = {
    userId: "user-1",
    exerciseId: "exercise-1",
    remotePath: "/api/v1/media/exercises/dedupe.png",
    kind: "image" as const,
  };
  const [first, second] = await Promise.all([
    ensureMediaCached({} as SqlDatabase, request),
    ensureMediaCached({} as SqlDatabase, request),
  ]);

  expect(calls).toBe(1);
  expect(first).toStartWith("blob:");
  expect(second).toBe(first);
});
