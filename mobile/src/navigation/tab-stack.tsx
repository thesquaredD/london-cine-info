import { Stack } from "expo-router";
import { headerOptions } from "@/ui/header";

/**
 * Each tab is its own native stack, so a pushed screen (the film detail) keeps the tab bar and
 * Back returns within the tab. Only Films uses the wordmark; other tabs have named titles.
 */
export function TabStack({ title }: { title: string }) {
  return (
    <Stack screenOptions={headerOptions}>
      <Stack.Screen name="index" options={{ title }} />
    </Stack>
  );
}
