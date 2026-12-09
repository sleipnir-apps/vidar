/**
 * Design tokens for the black & white theme.
 *
 * Every screen reads colours from here through `useTheme()`; no screen may
 * hardcode a colour. There is deliberately no accent colour: states are
 * carried by icons, weights and surfaces, never by hue. The only exception is
 * `danger`, a red reserved for invalid form fields and destructive actions.
 */

import "@/global.css";

import { Platform } from "react-native";

export interface Theme {
  background: string;
  surface: string;
  surfacePressed: string;
  text: string;
  textSecondary: string;
  border: string;
  inverted: string;
  onInverted: string;

  // Backwards-compatible aliases used by older components.
  backgroundElement: string;
  backgroundSelected: string;
  primary: string;
  onPrimary: string;
  danger: string;
}

export const Colors: { light: Theme; dark: Theme } = {
  light: {
    /** Page background. */
    background: "#FFFFFF",
    /** Cards, sheets, rows. */
    surface: "#F2F2F4",
    /** Pressed state for surfaces. */
    surfacePressed: "#E4E4E8",
    /** Primary text. */
    text: "#000000",
    /** Secondary text, captions, placeholders. */
    textSecondary: "#5F5F67",
    /** Hairlines and outlines. */
    border: "#D8D8DE",
    /** Inverted surface (filled buttons, selected pills). */
    inverted: "#000000",
    /** Text/icon drawn on `inverted`. */
    onInverted: "#FFFFFF",

    // Backwards-compatible aliases used by older components.
    backgroundElement: "#F2F2F4",
    backgroundSelected: "#E4E4E8",
    primary: "#000000",
    onPrimary: "#FFFFFF",
    danger: "#D92D20",
  },
  dark: {
    background: "#000000",
    surface: "#17171A",
    surfacePressed: "#26262B",
    text: "#FFFFFF",
    textSecondary: "#A3A3AC",
    border: "#2C2C32",
    inverted: "#FFFFFF",
    onInverted: "#000000",

    backgroundElement: "#17171A",
    backgroundSelected: "#26262B",
    primary: "#FFFFFF",
    onPrimary: "#000000",
    danger: "#FF6B6B",
  },
};

export type ThemeColor = keyof Theme;

export const Fonts = Platform.select({
  ios: {
    sans: "system-ui",
    serif: "ui-serif",
    rounded: "ui-rounded",
    mono: "ui-monospace",
  },
  default: {
    sans: "normal",
    serif: "serif",
    rounded: "normal",
    mono: "monospace",
  },
  web: {
    sans: "system-ui",
    serif: "Georgia, serif",
    rounded: "system-ui",
    mono: "ui-monospace, monospace",
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const FontSizes = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 24,
  xl: 32,
  display: 40,
  xxl: 48,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const;

/** Minimum touch target, in density-independent pixels. */
export const MinTouchTarget = 48;

export const MaxContentWidth = 800;
