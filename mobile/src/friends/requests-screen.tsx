import { useState } from "react";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { ChoiceSheet, showIosChoices, type Choice } from "@/ui/choice-sheet";
import { Notice } from "@/ui/notice";
import { Text } from "@/ui/text";
import { colors, space } from "@/ui/tokens";
import type { Friend } from "@readograph/core/friends";
import { Avatar, FriendsFeedback, GroupLabel, RowButton, friendStyles } from "./parts";
import { useFriends, useFriendsRefresh, useFriendsStore } from "./provider";
import { friendGroups } from "./store";

type Confirm = { title: string; message: string; choices: Choice[] };

/** Asks with the platform's action sheet (iOS) or the shared bottom sheet (Android). */
export function useConfirm() {
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const ask = (next: Confirm) => {
    if (Platform.OS === "ios") showIosChoices(next.title, next.message, next.choices);
    else setConfirm(next);
  };
  const sheet = (
    <ChoiceSheet
      visible={!!confirm}
      title={confirm?.title ?? ""}
      message={confirm?.message ?? ""}
      choices={confirm?.choices ?? []}
      onClose={() => setConfirm(null)}
    />
  );
  return { ask, sheet };
}

/**
 * Friend requests (board "06 · Friend requests"): Received with Accept and Decline, Sent with
 * Cancel. A pending request is never shown as a friendship. Declining asks first.
 */
export function RequestsScreen() {
  const friends = useFriends();
  const store = useFriendsStore();
  const { ask, sheet } = useConfirm();
  useFriendsRefresh();
  if (!friends?.data)
    return (
      <View style={friendStyles.screen}>
        <Notice
          title={friends?.phase === "failed" ? "Requests could not be loaded" : "Loading requests…"}
          body={friends?.phase === "failed" ? friends.readError : undefined}
          action={
            friends?.phase === "failed"
              ? { label: "Try again", onPress: () => void store.reload() }
              : undefined
          }
        />
      </View>
    );
  const { received, sent } = friendGroups(friends.data);
  const busy = !!friends.busy;
  const row = (friend: Friend, detail: string, actions: React.ReactNode) => (
    <View key={friend.id} style={styles.row}>
      <Avatar name={friend.username} />
      <View style={styles.text}>
        <Text size={4}>{friend.username}</Text>
        <Text size={2} tone="muted">
          {detail}
        </Text>
        <View style={styles.actions}>{actions}</View>
      </View>
    </View>
  );
  return (
    <ScrollView style={friendStyles.screen} contentContainerStyle={friendStyles.content}>
      <FriendsFeedback state={friends} onReload={() => void store.reload()} />
      {!received.length && !sent.length ? (
        <Notice title="No friend requests" body="Requests you send and receive appear here." />
      ) : null}
      {received.length ? <GroupLabel>{`Received · ${received.length}`}</GroupLabel> : null}
      {received.length ? (
        <View style={styles.rule}>
          {received.map((friend) =>
            row(
              friend,
              friends.busy === `accept:${friend.id}`
                ? "Accepting…"
                : friends.busy === `decline:${friend.id}`
                  ? "Declining…"
                  : "Wants to be friends",
              <>
                <RowButton
                  primary
                  label="Accept"
                  accessibilityLabel={`Accept ${friend.username}`}
                  disabled={busy}
                  onPress={() => void store.accept(friend.id)}
                />
                <RowButton
                  label="Decline"
                  accessibilityLabel={`Decline ${friend.username}`}
                  disabled={busy}
                  onPress={() =>
                    ask({
                      title: `Decline ${friend.username}'s request?`,
                      message: "Their request is removed. They can send you a new one later.",
                      choices: [
                        {
                          label: "Decline request",
                          destructive: true,
                          onPress: () => void store.decline(friend.id),
                        },
                      ],
                    })
                  }
                />
              </>,
            ),
          )}
        </View>
      ) : null}
      {sent.length ? <GroupLabel>{`Sent · ${sent.length}`}</GroupLabel> : null}
      {sent.length ? (
        <View style={styles.rule}>
          {sent.map((friend) =>
            row(
              friend,
              friends.busy === `cancel:${friend.id}`
                ? "Cancelling…"
                : `Waiting for ${friend.username} to accept`,
              <RowButton
                label="Cancel"
                accessibilityLabel={`Cancel your request to ${friend.username}`}
                disabled={busy}
                onPress={() => void store.cancel(friend.id)}
              />,
            ),
          )}
        </View>
      ) : null}
      {sheet}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.rowLine },
  row: {
    flexDirection: "row",
    gap: space.m,
    paddingHorizontal: space.l,
    paddingVertical: space.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.rowLine,
  },
  text: { flex: 1, gap: 2 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space.s, marginTop: space.s },
});
