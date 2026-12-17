import { Stack } from "expo-router";
import { headerOptions } from "@/ui/header";

export default function DiscoverLayout() {
  return (
    <Stack screenOptions={headerOptions}>
      <Stack.Screen name="index" options={{ title: "Discover" }} />
      <Stack.Screen name="[collection]" options={{ headerShown: false }} />
    </Stack>
  );
}
