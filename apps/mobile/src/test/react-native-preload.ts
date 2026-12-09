import { mock } from "bun:test";
import { createElement as h } from "react";
import type { ReactNode } from "react";

import { createReactNativeMock } from "./react-native-mock";

/**
 * Bun cannot parse the Flow sources shipped with `react-native`, so component
 * tests see a minimal host-component surface. This preload runs once for the
 * whole `bun test` process; a per-file mock is reset between files and fails
 * as soon as more than one test file renders React Native.
 */
mock.module("react-native", () => createReactNativeMock("android"));

mock.module("react-native-gesture-handler", () => ({
  Swipeable: ({ children }: { children?: ReactNode; renderRightActions?: () => ReactNode }) =>
    h("View", null, children),
}));

mock.module("@expo/vector-icons", () => ({
  Ionicons: (props: Record<string, unknown>) => h("Ionicons", props),
}));
