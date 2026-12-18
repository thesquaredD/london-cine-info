import { useListRoute } from "@/navigation/list-route";
import { DiscoverySections } from "@/discovery/sections";
import { memo, useMemo, useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { formatDate } from "@readograph/core/catalogue";
import { groupEvents } from "@readograph/core/event-view";
import { displayTitle, type TitleMode } from "@readograph/core/display";
import { useDisplay } from "@/display/provider";
import { bookingEvent } from "@/analytics/client";
import { analytics } from "@/analytics/instance";
import type { DataMeta, EventOccurrence, Film } from "@readograph/core/data";
import { useCatalogue, useCatalogueStore } from "@/catalogue/provider";
import { CatalogueStatus } from "@/catalogue/status";
import { DetailLink, detailHref } from "@/films/detail-link";
import { LinkPressable } from "@/ui/link-pressable";
import { ResultsBar } from "@/films/discovery-bar";
import { bookingLabel } from "@/films/present";
import { useNow } from "@/films/use-now";
import { calendarInput } from "@/calendar/input";
import { ScreeningActions } from "@/calendar/screening-actions";
import { useView, useScrollToTopOnReset } from "@/films/view-context";
import { eventResults, resultLabel } from "@/filters/results";
import { SearchAndFilters } from "@/filters/search-and-filters";
import { Banner, Notice } from "@/ui/notice";
import { ListEmpty } from "@/cinemas/empty";
import { openLink } from "@/ui/open-link";
import { Text } from "@/ui/text";
import { Poster } from "@/ui/poster";
import { colors, radius, space, touchTarget } from "@/ui/tokens";
import { WatchlistBanner } from "@/watchlist/list-states";
import { ON_WATCHLIST, WatchlistRibbon } from "@/watchlist/marker";
import { usePersonal, watchlistMarks } from "@/watchlist/personal";

type Item =
  | { type: "day"; key: string; date: string; count: number }
  | { type: "event"; key: string; event: EventOccurrence };

/**
 * An Events category: special cinema experiences in London date order, grouped by day as on
 * the website. Its event type comes from the category store. Each event books in the in-app
 * browser; film details stay inside the category's stack.
 */
export default function EventsScreen() {
  const { catalogue, error, updateRequired, refreshing } = useCatalogue();
  const catalogueStore = useCatalogueStore();
  const state = useView();
  const now = useNow();
  // Events print titles only (no ratings), so Hide ratings in My watchlist does not apply.
  const { titleMode } = useDisplay().display;
  const listRef = useRef<FlashListRef<Item>>(null);
  // Turn off My watchlist and Show all my watchlist films start again at the first result.
  useScrollToTopOnReset(listRef);
  const personal = usePersonal();
  const marks = watchlistMarks(personal.watchlist);
  const events = useMemo(
    () => (catalogue ? eventResults(catalogue, state, now, personal) : []),
    [catalogue, state, now, personal],
  );
  const items = useMemo(
    () =>
      groupEvents(events).flatMap(([date, rows]): Item[] => [
        { type: "day", key: `day:${date}`, date, count: rows.length },
        ...rows.map((event): Item => ({ type: "event", key: event.id, event })),
      ]),
    [events],
  );
  const films = useMemo(
    () => new Map((catalogue?.films ?? []).map((film) => [film.id, film])),
    [catalogue],
  );
  // Rows re-render when the markers or the minute change (a started event cannot be saved).
  const extra = useMemo(() => ({ marks, now, titleMode }), [marks, now, titleMode]);

  if (!catalogue)
    return (
      <View style={styles.screen}>
        <CatalogueStatus />
      </View>
    );

  const header = (
    <View>
      <SearchAndFilters scope="events" />
      {updateRequired ? (
        <Banner>New listings need the latest version of the app. Update it to see them.</Banner>
      ) : null}
      {error ? (
        <Banner>Showing saved listings. They will update when you are back online.</Banner>
      ) : null}
      <WatchlistBanner />
      <Text size={2} tone="muted" style={styles.note}>
        Special cinema experiences, in London date order. Formats alone are listed in Radar.
      </Text>
      <ResultsBar label={resultLabel("events", events.length)} />
    </View>
  );

  return (
    <View style={styles.screen}>
      <DiscoverySections />
      <FlashList
        ref={listRef}
        data={items}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.type}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={header}
        ListEmptyComponent={
          <ListEmpty
            fallback={
              <Notice
                title="No events match"
                body="Try another event type, fewer filters or a shorter search."
              />
            }
          />
        }
        refreshing={refreshing}
        onRefresh={() => void catalogueStore.refresh()}
        extraData={extra}
        renderItem={({ item }) =>
          item.type === "day" ? (
            <View style={styles.day} accessible accessibilityRole="header">
              <Text weight="medium">{formatDate(item.date).toUpperCase()}</Text>
              <Text size={2} tone="muted">
                {item.count} {item.count === 1 ? "event" : "events"}
              </Text>
            </View>
          ) : (
            <EventRow
              event={item.event}
              film={films.get(item.event.filmId)}
              meta={catalogue.meta}
              marked={!!marks?.has(item.event.filmId)}
              now={now.getTime()}
              titleMode={titleMode}
            />
          )
        }
      />
    </View>
  );
}

const EventRow = memo(function EventRow({
  event,
  film,
  meta,
  marked,
  now,
  titleMode,
}: {
  event: EventOccurrence;
  film: Film | undefined;
  meta: DataMeta;
  marked: boolean;
  now: number;
  titleMode: TitleMode;
}) {
  const route = useListRoute();
  const venue = meta.venues.find((item) => item.id === event.venue);
  const venueName = venue?.name ?? event.venue;
  const title = film ? displayTitle(film, titleMode) : event.title;
  const occasions = event.labels.filter(
    (label) => !title.toLowerCase().includes(label.toLowerCase()),
  );
  const label = bookingLabel(event);
  const input = useMemo(
    () => calendarInput({ id: event.filmId, title: event.title, runtime: film?.ru }, event, venue),
    [event, film?.ru, venue],
  );
  return (
    <View style={styles.event}>
      {film ? (
        <View
          accessible={marked}
          accessibilityLabel={marked ? ON_WATCHLIST : undefined}
          importantForAccessibility={marked ? "yes" : "no-hide-descendants"}
        >
          <Poster film={film} width={48} height={72} />
          {marked ? <WatchlistRibbon /> : null}
        </View>
      ) : null}
      <View style={styles.eventText}>
        <Text size={4} tone="brass" weight="medium">
          {event.localTime}
        </Text>
        <Text size={4} weight="medium">
          {title}
          {occasions.length ? ` — ${occasions.join(" · ")}` : ""}
        </Text>
        <Text tone="muted">
          {venueName}
          {event.screen ? ` · Screen ${event.screen}` : ""}
        </Text>
        {event.notes ? (
          <Text size={2} tone="muted" numberOfLines={3}>
            {event.notes}
          </Text>
        ) : null}
        {event.soldOut ? (
          <Text size={2} weight="medium" tone="soldOut">
            Sold out
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Pressable
            onPress={() => {
              analytics.capture(bookingEvent(label), {
                film_id: event.filmId,
                venue_id: event.venue,
                sold_out: event.soldOut,
                booking_fallback: event.bookingFallback,
                path: "/events",
              });
              void openLink(event.bookingUrl);
            }}
            accessibilityRole="link"
            accessibilityLabel={`${label === "Book" ? "Book" : "Screening details for"} ${event.title} at ${venueName} ${event.localTime}`}
            style={({ pressed }) => [
              styles.action,
              label === "Book" && styles.book,
              pressed && styles.pressed,
            ]}
          >
            <Text size={2} tone={label === "Book" ? "onRed" : "fg"}>
              {label} ↗
            </Text>
          </Pressable>
          {film ? (
            <DetailLink href={detailHref(route, film)}>
              <LinkPressable
                accessibilityRole="button"
                accessibilityLabel={`Film details: ${title}`}
                style={styles.action}
                pressedStyle={styles.pressed}
              >
                <Text size={2}>Film details</Text>
              </LinkPressable>
            </DetailLink>
          ) : null}
        </View>
        <ScreeningActions
          input={input}
          description={`${event.title} at ${venueName} ${event.localTime}`}
          now={now}
        />
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  note: { paddingHorizontal: space.l, paddingTop: space.m },
  day: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    paddingHorizontal: space.l,
    paddingTop: 28,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.brassRuleSoft,
  },
  event: {
    flexDirection: "row",
    gap: space.m,
    paddingVertical: 14,
    paddingHorizontal: space.l,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.rowLine,
  },
  eventText: { flex: 1, minWidth: 0, gap: space.xs },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space.s, marginTop: space.s },
  action: {
    minHeight: touchTarget,
    justifyContent: "center",
    paddingHorizontal: space.m,
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.line,
  },
  book: { backgroundColor: colors.red, borderColor: colors.red },
  pressed: { opacity: 0.8 },
});
