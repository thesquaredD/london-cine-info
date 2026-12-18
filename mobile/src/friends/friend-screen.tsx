import { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { sortFilms } from "@readograph/core/catalogue";
import { useCatalogue } from "@/catalogue/provider";
import { useViewDisplay } from "@/display/provider";
import { listRating } from "@/display/display";
import { detailHref } from "@/films/detail-link";
import { FilmRow } from "@/films/film-row";
import { directorLine, nextScreening } from "@/films/present";
import { useNow } from "@/films/use-now";
import { initialView } from "@/films/view-store";
import { Notice } from "@/ui/notice";
import { Text } from "@/ui/text";
import { colors, space, touchTarget } from "@/ui/tokens";
import { usePersonal, watchlistMarks } from "@/watchlist/personal";
import { homeFilms, importDate, sharedFilmIds } from "./overlap";
import { Avatar, FriendsFeedback, GroupLabel, friendStyles } from "./parts";
import { useFriends, useFriendsRefresh, useFriendsStore } from "./provider";
import { useConfirm } from "./requests-screen";
import { useOpenTogether, useShowComparison } from "./together";
import { friendKey } from "./comparison";
import { AccountButton } from "@/account/controls";
import type { FriendList } from "./store";
import type { Friend } from "@readograph/core/friends";
import { friendDetail } from "./friends-screen";

/** How many shared films the friend page lists before See all. */
export const FRIEND_PREVIEW = 3;

/**
 * A friend (board "06 · A friend"): avatar, username and the friend's last import, the films
 * you both want to see that are showing (the first three as ordinary film rows), and a quiet
 * Remove friend that asks first. The count is hidden while either list is unavailable.
 */
export function FriendScreen() {
  const { friend: id } = useLocalSearchParams<{ friend: string }>();
  const friends = useFriends();
  const store = useFriendsStore();
  const { catalogue } = useCatalogue();
  const { watchlist: own } = usePersonal();
  const { ask, sheet } = useConfirm();
  const openTogether = useOpenTogether();
  const showComparison = useShowComparison();
  const [view] = useState(() => initialView("/"));
  const display = useViewDisplay(view);
  const now = useNow();
  useFriendsRefresh();
  const friend = friends?.data?.friends.find(
    (item) => item.id === id && item.status === "accepted",
  );
  const list = friend ? friends?.lists.get(friend.id) : undefined;
  const shared = useMemo(() => {
    const ids = catalogue && friend ? sharedFilmIds(catalogue.films, own, list) : null;
    return catalogue && ids
      ? sortFilms(
          homeFilms(catalogue, ids, now),
          view.sort,
          view.direction,
          undefined,
          display.titleMode,
        )
      : null;
  }, [catalogue, friend, own, list, now, view, display.titleMode]);
  const films = shared ?? [];
  const marks = watchlistMarks(own);

  if (!friends?.data)
    return (
      <View style={friendStyles.screen}>
        <Notice title="Loading…" />
      </View>
    );
  if (!friend)
    return (
      <View style={friendStyles.screen}>
        <Stack.Screen options={{ title: "" }} />
        <FriendsFeedback state={friends} />
        <Notice
          title="This friendship isn't available"
          body="They may have removed you, or it changed on another device."
          action={{ label: "Back to Friends", onPress: () => router.dismissTo("/friends") }}
        />
      </View>
    );

  const removing = friends.busy === `remove:${friend.id}`;
  const detail = friend.fetchedAt
    ? `Watchlist imported ${importDate(friend.fetchedAt)}`
    : friendDetail(friend, list, null, own, now);
  return (
    <ScrollView style={friendStyles.screen} contentContainerStyle={friendStyles.content}>
      <Stack.Screen options={{ title: friend.username }} />
      <FriendsFeedback state={friends} onReload={() => void store.reload()} />
      <View style={styles.head}>
        <Avatar name={friend.username} large />
        <View style={styles.flex}>
          <Text size={5} weight="medium">
            {friend.username}
          </Text>
          <Text size={2} tone="muted">
            {friend.stale && friend.fetchedAt ? `${detail} · may be out of date` : detail}
          </Text>
        </View>
      </View>
      {shared ? (
        <>
          <GroupLabel>{`You both want to see · ${shared.length}`}</GroupLabel>
          <View style={styles.rule}>
            {films
              .slice(0, FRIEND_PREVIEW)
              .map((film) =>
                catalogue ? (
                  <FilmRow
                    key={film.id}
                    film={film}
                    titleMode={display.titleMode}
                    director={directorLine(film)}
                    next={nextScreening(film, catalogue.meta, view, now)}
                    rating={listRating(film, view, display.ratingOrder)}
                    href={detailHref("/friends", film)}
                    marked={!!marks?.has(film.id)}
                  />
                ) : null,
              )}
          </View>
          {!shared.length ? (
            <Notice
              title="Nothing in common is showing"
              body="None of the films you both want to see has a screening listed right now."
            />
          ) : null}
        </>
      ) : (
        <SharedUnavailable friend={friend} list={list} />
      )}
      <View style={styles.actions}>
        {shared?.length && showComparison ? (
          <AccountButton
            primary
            label={`See all ${shared.length.toLocaleString("en-GB")} ${shared.length === 1 ? "film" : "films"}`}
            onPress={() =>
              showComparison({
                keys: ["you", friendKey(friend.id)],
                mode: "all",
                names: { [friendKey(friend.id)]: friend.username },
              })
            }
          />
        ) : null}
        <AccountButton
          label="Compare with more friends"
          onPress={() =>
            openTogether({ select: { keys: [friendKey(friend.id)], you: "default", mode: "all" } })
          }
        />
      </View>
      <View style={styles.remove}>
        <Pressable
          accessibilityRole="button"
          disabled={!!friends.busy}
          accessibilityState={{ disabled: !!friends.busy }}
          onPress={() =>
            ask({
              title: `Remove ${friend.username}?`,
              message:
                "You'll stop seeing each other's watchlists. You can send a new request later.",
              choices: [
                {
                  label: "Remove friend",
                  destructive: true,
                  onPress: () => {
                    void store.remove(friend.id).then((removed) => {
                      if (removed) router.dismissTo("/friends");
                    });
                  },
                },
              ],
            })
          }
          style={({ pressed }) => [styles.quiet, pressed && styles.pressed]}
        >
          <Text tone="muted">{removing ? "Removing…" : "Remove friend"}</Text>
        </Pressable>
      </View>
      {sheet}
    </ScrollView>
  );
}

/** Why there is no shared count: never shown as zero films. */
function SharedUnavailable({ friend, list }: { friend: Friend; list: FriendList | undefined }) {
  const store = useFriendsStore();
  const { watchlist: own } = usePersonal();
  const { catalogue } = useCatalogue();
  if (!friend.letterboxdUsername || friend.fetchedAt === null)
    return (
      <Notice
        title={`${friend.username} hasn't imported a watchlist yet`}
        body="When they connect Letterboxd in their Readograph profile, the films you both want to see appear here."
      />
    );
  if (list?.status === "failed")
    return (
      <Notice
        title="Their watchlist could not be loaded"
        body={list.message}
        action={{ label: "Try again", onPress: () => void store.reload() }}
      />
    );
  if (list?.status !== "ready") return <Notice title="Loading their watchlist…" />;
  if (own.status === "loading") return <Notice title="Loading your watchlist…" />;
  if (own.status === "failed")
    return <Notice title="Your watchlist could not be loaded" body={own.message} />;
  if (!catalogue) return <Notice title="Loading films…" />;
  return (
    <Notice
      title="Connect your watchlist to compare"
      body="Connect Letterboxd in Account → Profile and import your watchlist to see the films you both want to see."
      action={{
        label: "Open Profile",
        onPress: () =>
          router.navigate({
            pathname: "/account",
            params: { section: "profile", at: String(Date.now()) },
          }),
      }}
    />
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.m,
    paddingHorizontal: space.l,
    paddingTop: space.l,
  },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.rowLine },
  actions: { paddingHorizontal: space.l, paddingTop: space.l, gap: space.m },
  remove: { paddingHorizontal: space.l, paddingTop: space.m },
  quiet: { minHeight: touchTarget, justifyContent: "center", alignSelf: "flex-start" },
  pressed: { opacity: 0.6 },
});
