import { Stack } from "expo-router";
import { headerOptions } from "@/ui/header";

/** Account's stack: the sections, and film details opened from a saved screening. */
export default function AccountLayout() {
  return (
    <Stack screenOptions={headerOptions}>
      <Stack.Screen name="index" options={{ title: "Account" }} />
      <Stack.Screen name="[id]" options={{ title: "", headerBackTitle: "Account" }} />
    </Stack>
  );
}
