import { useState } from "react";
import { ScrollView, Share, StyleSheet, View } from "react-native";
import { normalizeUsername, validAppUsername } from "@readograph/core/friends";
import { AccountButton, AccountInput } from "@/account/controls";
import { useSession } from "@/session/provider";
import { Notice } from "@/ui/notice";
import { Text } from "@/ui/text";
import { colors, space } from "@/ui/tokens";
import { openProfile } from "./friends-screen";
import { FriendsFeedback, friendStyles } from "./parts";
import { useFriends, useFriendsStore } from "./provider";
import { router } from "expo-router";

/**
 * Add friend (board "06 · Add friend"): a request by Readograph username, never by email or
 * Letterboxd username, and the reader's own username with Share (the system share sheet with
 * plain text; no invite links, no contacts permission). The entered username is kept when the
 * request fails.
 */
export function AddFriendScreen() {
  const { user } = useSession();
  const friends = useFriends();
  const store = useFriendsStore();
  const [input, setInput] = useState("");
  if (!user)
    return (
      <View style={friendStyles.screen}>
        <Notice
          title="Sign in to add friends"
          action={{ label: "Sign in", onPress: () => router.push("/sign-in") }}
        />
      </View>
    );
  if (!friends?.data)
    return (
      <View style={friendStyles.screen}>
        <Notice
          title={friends?.phase === "failed" ? "Friends could not be loaded" : "Loading…"}
          body={friends?.phase === "failed" ? friends.readError : undefined}
          action={
            friends?.phase === "failed"
              ? { label: "Try again", onPress: () => void store.reload() }
              : undefined
          }
        />
      </View>
    );
  const own = friends.data.appUsername;
  if (!own)
    return (
      <ScrollView style={friendStyles.screen}>
        <Notice
          title="Choose your Readograph username first"
          body="Friends find each other by Readograph username. Choose yours in Account → Profile, then come back to add a friend."
          action={{ label: "Open Profile", onPress: openProfile }}
        />
      </ScrollView>
    );
  const sending = friends.busy === "send:";
  const normalized = normalizeUsername(input);
  const send = async () => {
    if (await store.send(input)) setInput("");
  };
  return (
    <ScrollView
      style={friendStyles.screen}
      contentContainerStyle={friendStyles.content}
      keyboardShouldPersistTaps="handled"
    >
      <FriendsFeedback state={friends} onReload={() => void store.reload()} />
      <View style={styles.section}>
        <AccountInput
          label="Their Readograph username"
          value={input}
          onChangeText={(text) => {
            setInput(text);
            if (friends.actionError || friends.notice) store.dismissMessages();
          }}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          maxLength={31}
          returnKeyType="send"
          onSubmitEditing={() => {
            if (validAppUsername(normalized) && !friends.busy) void send();
          }}
        />
        <Text size={2} tone="muted">
          It's on their Account → Profile. They'll see your request in Friends.
        </Text>
        <AccountButton
          primary
          label={sending ? "Sending…" : "Send request"}
          disabled={!!friends.busy || !validAppUsername(normalized)}
          onPress={() => void send()}
        />
      </View>
      <View style={[styles.section, styles.rule]}>
        <Text size={1} tone="muted" accessibilityRole="header" style={styles.label}>
          YOUR USERNAME
        </Text>
        <View style={styles.own}>
          <Text size={4} selectable style={styles.flex}>
            {own}
          </Text>
          <AccountButton
            label="Share"
            onPress={() =>
              void Share.share({ message: `Add me as a friend on Readograph: ${own}` }).catch(
                () => undefined,
              )
            }
          />
        </View>
        <Text size={2} tone="muted">
          Send it to a friend so they can add you.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: space.l, paddingTop: space.xl, gap: space.m },
  rule: {
    marginTop: space.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.rowLine,
  },
  label: { letterSpacing: 1.1 },
  own: { flexDirection: "row", alignItems: "center", gap: space.m },
  flex: { flex: 1 },
});
