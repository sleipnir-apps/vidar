import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import Head from "expo-router/head";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";

import { useAppBootstrap, useSessionRuntime } from "@/hooks/use-app-bootstrap";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useTheme } from "@/hooks/use-theme";
import { DatabaseGate } from "@/components/database-gate";
import { AppProviders } from "@/lib/app-providers";
import { useSession } from "@/store/session.store";
import { useThemeMode } from "@/store/theme.store";

void SplashScreen.preventAutoHideAsync();

/** Runs the per-user sync runtime inside the providers it depends on. */
function SessionRuntime() {
  useSessionRuntime();
  return null;
}

function RootNavigator() {
  const { status } = useSession();
  const isAuthenticated = status === "authenticated";

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={isAuthenticated}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!isAuthenticated}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const { ready, databaseError, retryDatabase } = useAppBootstrap();
  const systemScheme = useColorScheme();
  const mode = useThemeMode();
  const theme = useTheme();
  const scheme = mode === "system" ? systemScheme : mode;

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: theme.background,
        }}
      >
        <ActivityIndicator color={theme.text} />
      </View>
    );
  }

  if (databaseError) {
    return <DatabaseGate onRetry={retryDatabase} />;
  }

  const navigationTheme = {
    ...(scheme === "dark" ? DarkTheme : DefaultTheme),
    colors: {
      ...(scheme === "dark" ? DarkTheme : DefaultTheme).colors,
      primary: theme.text,
      background: theme.background,
      card: theme.background,
      text: theme.text,
      border: theme.border,
      notification: theme.text,
    },
  };

  return (
    <AppProviders>
      <SessionRuntime />
      <ThemeProvider value={navigationTheme}>
        <Head>
          <title>vidar</title>
          <meta name="description" content="Vidar — musculation et suivi d'entraînement" />
        </Head>
        <RootNavigator />
      </ThemeProvider>
    </AppProviders>
  );
}
