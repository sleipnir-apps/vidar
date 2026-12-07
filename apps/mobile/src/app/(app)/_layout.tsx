import { Stack } from "expo-router";

export default function AppLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="exercise/[id]" />
      <Stack.Screen name="exercise/new" />
      <Stack.Screen name="exercise/[id]/edit" />
      <Stack.Screen name="template/new" />
      <Stack.Screen name="template/[id]/edit" />
      <Stack.Screen name="loop/new" />
      <Stack.Screen name="loop/[id]/edit" />
      <Stack.Screen name="session/[id]" />
    </Stack>
  );
}
