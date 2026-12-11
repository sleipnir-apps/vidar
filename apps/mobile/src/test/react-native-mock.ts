import { createElement as h } from "react";
import type { ComponentType, ReactNode } from "react";

function host(name: string): ComponentType<Record<string, unknown>> {
  return function HostComponent(props) {
    return h(name, props, props.children as ReactNode);
  };
}

/**
 * Complete `react-native` surface for Bun tests. The real package ships Flow
 * syntax Bun cannot parse, and module mocks are shared by every test file in
 * the process: a partial mock (only `Platform`) breaks the next file that
 * renders a component.
 */
export function createReactNativeMock(os: "android" | "ios" | "web") {
  const View = host("View");
  return {
    View,
    Text: host("Text"),
    TextInput: host("TextInput"),
    Pressable: host("Pressable"),
    ScrollView: host("ScrollView"),
    Image: host("Image"),
    Modal: host("Modal"),
    Switch: host("Switch"),
    ActivityIndicator: host("ActivityIndicator"),
    FlatList: host("FlatList"),
    KeyboardAvoidingView: host("KeyboardAvoidingView"),
    SafeAreaView: host("SafeAreaView"),
    StyleSheet: {
      create: (styles: Record<string, unknown>) => styles,
      flatten: (style: unknown) => {
        if (Array.isArray(style)) {
          return Object.assign({}, ...style.filter(Boolean));
        }
        return style ?? {};
      },
      hairlineWidth: 1,
      absoluteFillObject: {},
    },
    Platform: {
      OS: os,
      select: (value: Record<string, unknown>) => value[os] ?? value.native ?? value.default,
    },
    useColorScheme: () => "light",
    PanResponder: {
      create: (handlers: Record<string, unknown>) => ({ panHandlers: handlers }),
    },
    Dimensions: { get: () => ({ width: 360, height: 640 }) },
    Animated: {
      View,
      createAnimatedComponent: (component: unknown) => component,
      timing: () => ({ start: () => undefined }),
      Value: class {
        constructor(_value: number) {}
        setValue() {}
      },
    },
  };
}
