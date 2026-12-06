import { Colors, type Theme } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useThemeMode } from "@/store/theme.store";

/**
 * Resolves the black & white token set from the saved mode, falling back to
 * the device scheme when the mode is "system".
 */
export function useTheme(): Theme {
  const mode = useThemeMode();
  const system = useColorScheme();
  // useColorScheme() returns null on some platforms; light is the default.
  const scheme = mode === "system" ? system : mode;
  return Colors[scheme === "dark" ? "dark" : "light"];
}
