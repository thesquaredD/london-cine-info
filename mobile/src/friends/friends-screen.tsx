import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { useCatalogue } from "@/catalogue/provider";
import { useSession } from "@/session/provider";
import { AccountButton } from "@/account/controls";
import { Banner, Notice } from "@/ui/notice";
import { Text } from "@/ui/text";
import { Icon } from "@/ui/icon";
import { colors, space } from "@/ui/tokens";
import { usePersonal } from "@/watchlist/personal";
import { openWatchlistSetup } from "@/watchlist/setup";
import { homeFilms, importDate, sharedFilmIds, sharedLabel } from "./overlap";
import { FriendsFeedback, GroupLabel, PersonRow, friendStyles } from "./parts";
import { useFriends, useFriendsRefresh, useFriendsStore } from "./provider";
import { useOpenTogether } from "./together";
import { friendGroups, type FriendList } from "./store";
import type { Friend } from "@readograph/core/friends";
import type { WatchlistAccess } from "@/watchlist/eligibility";
import type { Catalogue } from "@readograph/core/catalogue-loader";
import { useNow } from "@/films/use-now";

/** Profile, where the Readograph username is set. */
export const openProfile = () =>
  router.navigate({ pathname: "/account", params: { section: "profile", at: String(Date.now()) } });

/** The line under a friend's name (board "06 · Friends"). */
export function friendDetail(
  friend: Friend,
  list: FriendList | undefined,
  catalogue: Catalogue | null,
  own: WatchlistAccess,
  now: Date,
): string {
  if (!friend.letterboxdUsername) return "Hasn't connected Letterboxd yet";
  if (friend.fetchedAt === null) return "Hasn't imported a watchlist yet";
  if (list?.status === "failed") return "Their watchlist could not be loaded";
  const ids = catalogue ? sharedFilmIds(catalogue.films, own, list) : null;
  const shared = catalogue && ids ? homeFilms(catalogue, ids, now) : null;
  const imported = `Watchlist imported ${importDate(friend.fetchedAt)}`;
  if (!shared) return list?.status === "loading" ? "Loading their watchlist…" : imported;
  return friend.stale
    ? `${sharedLabel(shared.length)} · list from ${importDate(friend.fetchedAt)}`
    : sharedLabel(shared.length);
}

/**
 * Friends (boards "06 · Friends" and "06 · No friends yet"): your friends first, a Friend
 * requests row when there are requests, and an add-person button in the header. Refreshes on
 * focus and on returning to the foreground, never on a timer.
 */
export function FriendsScreen() {
  const { user, loading: sessionLoading, hasSession } = useSession();
  const friends = useFriends();
  const store = useFriendsStore();
  const { catalogue } = useCatalogue();
  const { watchlist: own } = usePersonal();
  const openTogether = useOpenTogether();
  const now = useNow();
  useFriendsRefresh();

  if (!user) {
    if (sessionLoading || hasSession)
      return (
        <View style={friendStyles.screen}>
          <Notice title="Loading your account…" />
        </View>
      );
    return (
      <ScrollView style={friendStyles.screen} contentContainerStyle={friendStyles.content}>
        <Notice
          title="Find a film together"
          body="Sign in to add friends and see which films you all want to watch, and where they're on."
          action={{ label: "Sign in", onPress: () => router.push("/sign-in") }}
        />
        <View style={styles.guest}>
          <PublicCompare />
        </View>
      </ScrollView>
    );
  }
  if (!friends || friends.phase === "loading")
    return (
      <View style={friendStyles.screen}>
        <Notice title="Loading friends…" />
      </View>
    );
  if (friends.phase === "failed" || !friends.data)
    return (
      <ScrollView style={friendStyles.screen} contentContainerStyle={friendStyles.content}>
        <Notice
          title="Friends could not be loaded"
          body={friends.readError || "Check your connection and try again."}
          action={{ label: "Try again", onPress: () => void store.reload() }}
        />
      </ScrollView>
    );

  const data = friends.data;
  if (!data.appUsername)
    return (
      <ScrollView style={friendStyles.screen} contentContainerStyle={friendStyles.content}>
        <Notice
          title="Choose your Readograph username"
          body="Friends find each other by Readograph username. Choose yours in Account → Profile, then add friends here."
          action={{ label: "Open Profile", onPress: openProfile }}
        />
      </ScrollView>
    );

  const { accepted, received, sent } = friendGroups(data);
  const requests = received.length + sent.length;
  return (
    <View style={friendStyles.screen}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={friendStyles.content}
        contentInsetAdjustmentBehavior="automatic"
      >
        {friends.readError ? (
          <Banner>{`Showing friends from earlier. ${friends.readError}`}</Banner>
        ) : null}
        {friends.readError ? (
          <View style={styles.retry}>
            <AccountButton label="Try again" onPress={() => void store.reload()} />
          </View>
        ) : null}
        <FriendsFeedback state={friends} onReload={() => void store.reload()} />
        {requests ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              received.length
                ? `Friend requests, ${received.length} received`
                : `Friend requests, ${sent.length} sent`
            }
            onPress={() => router.push("/friends/requests")}
            style={({ pressed }) => [styles.requests, pressed && styles.pressed]}
          >
            <Icon name="addPerson" color={colors.muted} size={24} />
            <Text size={4} style={styles.flex}>
              Friend requests
            </Text>
            {received.length ? (
              <View style={styles.badge}>
                <Text size={2} weight="medium" tone="onBrass">
                  {String(received.length)}
                </Text>
              </View>
            ) : null}
            <Text tone="muted" size={5} importantForAccessibility="no">
              ›
            </Text>
          </Pressable>
        ) : null}
        {accepted.length ? (
          <>
            <GroupLabel>{`Your friends · ${accepted.length}`}</GroupLabel>
            <View style={styles.rule}>
              {accepted.map((friend) => {
                const detail = friendDetail(
                  friend,
                  friends.lists.get(friend.id),
                  catalogue,
                  own,
                  now,
                );
                return (
                  <PersonRow
                    key={friend.id}
                    name={friend.username}
                    detail={detail}
                    label={`${friend.username}. ${detail}`}
                    onPress={() =>
                      router.push({
                        pathname: "/friends/friend/[friend]",
                        params: { friend: friend.id },
                      })
                    }
                  />
                );
              })}
            </View>
            {own.status === "needsConnection" || own.status === "needsImport" ? (
              <Notice
                title="See films you both want to see"
                body="Connect your Letterboxd watchlist in Account → Profile to count the films you and each friend want to see."
                action={{ label: "Open Profile", onPress: () => openWatchlistSetup("profile") }}
              />
            ) : null}
          </>
        ) : (
          <EmptyFriends />
        )}
      </ScrollView>
      {accepted.length ? (
        <View style={styles.footer}>
          <AccountButton primary label="Find a film together" onPress={() => openTogether()} />
        </View>
      ) : null}
    </View>
  );
}

/** Board "06 · No friends yet". */
function EmptyFriends() {
  return (
    <View style={styles.empty}>
      <Text size={5} weight="medium" accessibilityRole="header">
        Find a film together
      </Text>
      <Text tone="muted">
        Add friends to see which films you all want to watch, and where they're on.
      </Text>
      <AccountButton primary label="Add a friend" onPress={() => router.push("/friends/add")} />
      <PublicCompare />
    </View>
  );
}

/** Comparing public Letterboxd lists without friends or an account (board "06 · No friends yet"). */
function PublicCompare() {
  const open = useOpenTogether();
  return (
    <View style={styles.public}>
      <Text size={2} tone="muted">
        Friend not on Readograph? Compare with anyone's public Letterboxd watchlist.
      </Text>
      <AccountButton label="Compare Letterboxd watchlists" onPress={() => open()} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  retry: { paddingHorizontal: space.l, paddingTop: space.s },
  requests: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.m,
    minHeight: 64,
    paddingHorizontal: space.l,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.rowLine,
  },
  pressed: { backgroundColor: colors.shade },
  badge: {
    minWidth: 28,
    minHeight: 28,
    borderRadius: 14,
    paddingHorizontal: space.s,
    backgroundColor: colors.brass,
    alignItems: "center",
    justifyContent: "center",
  },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.rowLine },
  empty: { padding: space.xl, gap: space.m, alignItems: "stretch" },
  public: {
    gap: space.m,
    marginTop: space.m,
    paddingTop: space.l,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.rowLine,
  },
  guest: { paddingHorizontal: space.xl },
  footer: {
    padding: space.l,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.rowLine,
  },
});
