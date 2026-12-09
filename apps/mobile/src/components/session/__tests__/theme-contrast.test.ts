import { describe, expect, test } from "bun:test";

import { setupNativeMocks } from "./rn-test-setup";

await setupNativeMocks();

const { Colors } = await import("@/constants/theme");

function channel(value: number): number {
  const normalized = value / 255;
  return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrast(foreground: string, background: string): number {
  const first = luminance(foreground);
  const second = luminance(background);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("theme token contrast", () => {
  for (const name of ["light", "dark"] as const) {
    const theme = Colors[name];

    test(`${name}: primary text reaches 4.5:1 on page and cards`, () => {
      expect(contrast(theme.text, theme.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme.text, theme.surface)).toBeGreaterThanOrEqual(4.5);
    });

    test(`${name}: secondary text reaches 4.5:1 on page and cards`, () => {
      expect(contrast(theme.textSecondary, theme.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(theme.textSecondary, theme.surface)).toBeGreaterThanOrEqual(4.5);
    });

    test(`${name}: inverted labels reach 4.5:1`, () => {
      expect(contrast(theme.onInverted, theme.inverted)).toBeGreaterThanOrEqual(4.5);
    });

    test(`${name}: danger text reaches 4.5:1`, () => {
      expect(contrast(theme.danger, theme.background)).toBeGreaterThanOrEqual(4.5);
    });
  }
});
