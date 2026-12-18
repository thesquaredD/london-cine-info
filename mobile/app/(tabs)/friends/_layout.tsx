import { Pressable } from "react-native";
import { router, Stack } from "expo-router";
import { headerOptions } from "@/ui/header";
import { Icon } from "@/ui/icon";
import { colors, touchTarget } from "@/ui/tokens";

/**
 * Friends' stack (plan 06): the friends list, then native pushes for Friend requests, Add
 * friend, a friend and a film opened from a friend's page.
 */
export default function FriendsLayout() {
  return (
    <Stack screenOptions={headerOptions}>
      <Stack.Screen
        name="index"
        options={{
          title: "Friends",
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add friend"
              onPress={() => router.push("/friends/add")}
              style={{
                minWidth: touchTarget,
                minHeight: touchTarget,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="addPerson" color={colors.onRed} size={24} />
            </Pressable>
          ),
        }}
      />
      <Stack.Screen name="requests" options={{ title: "Friend requests" }} />
      <Stack.Screen name="add" options={{ title: "Add friend" }} />
      <Stack.Screen name="friend/[friend]" options={{ title: "" }} />
      <Stack.Screen name="[id]" options={{ title: "", headerBackTitle: "Friends" }} />
    </Stack>
  );
}
