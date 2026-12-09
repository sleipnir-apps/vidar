import { mock } from "bun:test";

let scheme: "light" | "dark" = "light";

/** Chooses the token set returned by the mocked `useTheme`. */
export function setTestScheme(next: "light" | "dark") {
  scheme = next;
}

/**
 * React Native itself is mocked once by the test preload (`src/test/
 * react-native-preload.ts`). This helper only redirects the theme hook to the
 * real token sets, loaded after the preload has taken effect.
 */
export async function setupNativeMocks() {
  const { Colors } = await import("@/constants/theme");
  mock.module("@/hooks/use-theme", () => ({
    useTheme: () => Colors[scheme],
  }));
}
