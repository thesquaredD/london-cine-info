import { useCallback, useEffect, useMemo, useState } from "react";
import { AppState, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { FlashList } from "@shopify/flash-list";
import { router, useFocusEffect } from "expo-router";
import { screeningKey, type CalendarScreening } from "@readograph/core/calendar";
import { londonDate } from "@readograph/core/filters";
import { useCatalogue } from "@/catalogue/provider";
import { screenLabel } from "@/films/present";
import { useSession } from "@/session/provider";
import type { Choice } from "@/ui/choice-sheet";
import { AccountButton } from "@/account/controls";
import { Icon } from "@/ui/icon";
import { Notice } from "@/ui/notice";
import { openLink } from "@/ui/open-link";
import { Text } from "@/ui/text";
import { colors, maxFontSizeMultiplier, radius, space, touchTarget } from "@/ui/tokens";
import { agendaDays, agendaHeading, agendaTime, nextBoundary, type AgendaView } from "./agenda";
import { useCalendar, useCalendarStore } from "./provider";
import type { CalendarFailure } from "./store";
import { calendarExports } from "./device";
import { useActionMenu } from "./export-menu";

type Item =
  | { type: "day"; key: string; date: string }
  | { type: "screening"; key: string; screening: CalendarScreening };

const VIEWS: readonly { value: AgendaView; label: string }[] = [
  { value: "upcoming", label: "Upcoming" },
  { value: "past", label: "Past" },
];

/**
 * The current time for the agenda: once a minute, on returning to the foreground, and exactly
 * when the next upcoming screening starts, so it moves into Past once and on time.
 */
function useAgendaNow(screenings: readonly CalendarScreening[] | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 60_000);
    const subscription = AppState.addEventListener("change", (status) => {
      if (status === "active") tick();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);
  useEffect(() => {
    const next = screenings ? nextBoundary(screenings, now) : null;
    if (next === null) return;
    // setTimeout holds at most about 24.8 days; a later boundary is re-armed by the next tick.
    const timer = setTimeout(() => setNow(Date.now()), Math.min(next - now + 1, 2 ** 31 - 1));
    return () => clearTimeout(timer);
  }, [screenings, now]);
  return now;
}

/**
 * Account → Calendar (board "04 · Calendar agenda"): the reader's saved screenings grouped by
 * London date, Upcoming by default and Past separately. Each row has a ⋯ menu with booking,
 * film details (while the film is still listed) and removal. Saved details are a snapshot of
 * the screening when it was saved, so they stay usable after the film leaves the listings.
 */
export function CalendarScreen() {
  const { user, loading: sessionLoading } = useSession();
  const calendar = useCalendar();
  const store = useCalendarStore();
  const { catalogue } = useCatalogue();
  const [view, setView] = useState<AgendaView>("upcoming");
  const actions = useActionMenu();
  const now = useAgendaNow(calendar.screenings);
  const signedIn = !!user;

  // Calendar focus reads again (another device may have changed the list).
  useFocusEffect(
    useCallback(() => {
      if (signedIn) void store.reload();
    }, [store, signedIn]),
  );

  const films = useMemo(
    () => (catalogue ? new Set(catalogue.films.map((film) => film.id)) : null),
    [catalogue],
  );
  const items = useMemo(
    () =>
      agendaDays(calendar.screenings ?? [], view, now).flatMap((day): Item[] => [
        { type: "day", key: `day:${day.date}`, date: day.date },
        ...day.screenings.map((screening): Item => ({
          type: "screening",
          key: screening.id,
          screening,
        })),
      ]),
    [calendar.screenings, view, now],
  );

  const choices = (screening: CalendarScreening): Choice[] => [
    { label: "Open booking page ↗", onPress: () => void openLink(screening.bookingUrl) },
    {
      label: "Add to phone calendar",
      onPress: () => actions.run(() => calendarExports.addToPhoneCalendar(screening)),
    },
    {
      label: "Share .ics file",
      onPress: () => actions.run(() => calendarExports.shareIcs([screening])),
    },
    ...(films?.has(screening.filmId)
      ? [
          {
            label: "Film details",
            onPress: () =>
              router.push({ pathname: "/account/[id]", params: { id: screening.filmId } }),
          },
        ]
      : []),
    {
      label: "Remove from saved screenings",
      destructive: true,
      onPress: () => void store.remove(screening),
    },
  ];
  const menuMessage = (screening: CalendarScreening) =>
    `${agendaHeading(londonDate(new Date(screening.start)), now)}, ${agendaTime(screening.start)} · ${place(screening)}\nRemoving a saved screening does not cancel a booking.`;
  const openMenu = (screening: CalendarScreening) =>
    actions.present({
      title: screening.title,
      message: menuMessage(screening),
      choices: choices(screening),
    });
  const all = calendar.screenings ?? [];
  // The footer names the scope (Upcoming and Past) and that copies are snapshots.
  const exportAll = () => actions.run(() => calendarExports.shareIcs(all));

  if (!signedIn)
    return sessionLoading ? (
      <Notice title="Loading your account…" />
    ) : (
      <Notice
        title="Your saved screenings"
        body="Sign in to save screenings you plan to see and find them here by date. Saving is a plan, not a booking."
        action={{ label: "Sign in", onPress: () => router.push("/sign-in") }}
      />
    );
  if (calendar.screenings === null)
    return calendar.error ? (
      <Notice
        title="Your saved screenings could not be loaded"
        body={calendar.error}
        action={{ label: "Try again", onPress: () => void store.reload() }}
      />
    ) : (
      <Notice title="Loading saved screenings…" />
    );

  const header = (
    <View style={styles.header}>
      <View style={styles.track} accessibilityRole="tablist" accessibilityLabel="Saved screenings">
        {VIEWS.map((option) => {
          const selected = option.value === view;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => setView(option.value)}
              style={[styles.segment, selected && styles.segmentOn]}
            >
              <Text tone={selected ? "fg" : "muted"} weight={selected ? "medium" : "regular"}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {calendar.error ? (
        <View style={styles.stale} accessibilityRole="summary">
          <Text size={2}>
            Showing your saved screenings from the last successful update. {calendar.error}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void store.reload()}
            style={({ pressed }) => [styles.inlineButton, pressed && styles.pressed]}
          >
            <Text size={2} tone="brass">
              {calendar.loading ? "Updating…" : "Try again"}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
  const footer = (
    <View style={styles.footer}>
      <Text size={1} tone="muted">
        Saving is a plan, not a booking. Book on the cinema&apos;s site.
      </Text>
      <AccountButton
        label="Export all saved screenings (.ics)"
        onPress={exportAll}
        disabled={!all.length}
      />
      <Text size={1} tone="muted">
        The file includes Upcoming and Past. Exported and phone-calendar copies are snapshots, not a
        subscription: they do not change when you remove a saved screening, sign out or delete your
        account.
      </Text>
    </View>
  );

  return (
    <View style={styles.screen}>
      <FlashList
        data={items}
        keyExtractor={(item) => item.key}
        getItemType={(item) => item.type}
        extraData={calendar}
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        contentContainerStyle={styles.content}
        ListEmptyComponent={
          <View style={styles.empty}>
            {view === "upcoming" ? (
              <Notice
                title="No upcoming saved screenings"
                body="Tap Save under a screening in a film's details or in Events to plan it here."
              />
            ) : (
              <Notice
                title="No past saved screenings"
                body="Screenings you saved move here once they have started."
              />
            )}
          </View>
        }
        renderItem={({ item }) =>
          item.type === "day" ? (
            <Text weight="medium" accessibilityRole="header" style={styles.day}>
              {agendaHeading(item.date, now).toUpperCase()}
            </Text>
          ) : (
            <AgendaRow
              screening={item.screening}
              missing={films !== null && !films.has(item.screening.filmId)}
              removing={calendar.pending[screeningKey(item.screening)] === "remove"}
              failure={calendar.failures[screeningKey(item.screening)]}
              onMenu={() => openMenu(item.screening)}
              onRetry={() => void store.retry(screeningKey(item.screening))}
            />
          )
        }
      />
      {actions.outcome ? (
        <View style={styles.outcome} accessibilityLiveRegion="polite">
          <Text size={2} tone={actions.outcome.kind === "failed" ? "soldOut" : "fg"}>
            {actions.outcome.message}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
            onPress={actions.clear}
            style={({ pressed }) => [styles.inlineButton, pressed && styles.pressed]}
          >
            <Text size={2} tone="brass">
              OK
            </Text>
          </Pressable>
        </View>
      ) : null}
      {actions.sheet}
    </View>
  );
}

function place(screening: CalendarScreening): string {
  return [screening.venueName, screenLabel(screening.screen)].filter(Boolean).join(" · ");
}

function AgendaRow({
  screening,
  missing,
  removing,
  failure,
  onMenu,
  onRetry,
}: {
  screening: CalendarScreening;
  missing: boolean;
  removing: boolean;
  failure: CalendarFailure | undefined;
  onMenu: () => void;
  onRetry: () => void;
}) {
  const time = agendaTime(screening.start);
  // One column width for every time, so titles line up at any text size.
  const { fontScale } = useWindowDimensions();
  const timeWidth = 52 * Math.min(Math.max(fontScale, 1), maxFontSizeMultiplier);
  return (
    <View style={styles.row}>
      <View style={[styles.rowMain, removing && styles.removing]}>
        <Text tone="brass" weight="medium" style={{ width: timeWidth }}>
          {time}
        </Text>
        <View style={styles.rowText}>
          <Text size={4}>{screening.title}</Text>
          <Text size={2} tone="muted">
            {place(screening)}
          </Text>
          {missing ? (
            <Text size={2} tone="muted">
              No longer in the current listings. The saved details stay here.
            </Text>
          ) : null}
          {removing ? (
            <Text size={2} tone="muted">
              Removing…
            </Text>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`More for ${screening.title}, ${time}`}
          disabled={removing}
          onPress={onMenu}
          style={({ pressed }) => [styles.more, pressed && styles.pressed]}
        >
          <Icon name="more" size={24} color={colors.muted} />
        </Pressable>
      </View>
      {failure ? (
        <View style={styles.failure} accessibilityRole="alert" accessibilityLiveRegion="polite">
          <Text size={2} tone="soldOut">
            {failure.message}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={onRetry}
            style={({ pressed }) => [styles.inlineButton, pressed && styles.pressed]}
          >
            <Text size={2} tone="brass">
              Try again
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingHorizontal: space.xl, paddingBottom: space.xxxl },
  header: { paddingTop: space.xl, gap: space.m },
  track: {
    flexDirection: "row",
    backgroundColor: colors.panel,
    borderRadius: radius,
    padding: space.xs,
  },
  segment: {
    flex: 1,
    minHeight: touchTarget - 4,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius,
  },
  segmentOn: { backgroundColor: colors.shade },
  stale: {
    padding: space.m,
    gap: space.xs,
    borderRadius: radius,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.brassRuleSoft,
  },
  inlineButton: { minHeight: touchTarget, justifyContent: "center", alignSelf: "flex-start" },
  pressed: { opacity: 0.7 },
  day: {
    marginTop: 28,
    paddingBottom: 10,
    letterSpacing: 0.5,
    borderBottomWidth: 1,
    borderBottomColor: colors.brassRuleSoft,
  },
  row: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.rowLine },
  rowMain: { flexDirection: "row", alignItems: "center", gap: space.m, paddingVertical: space.m },
  removing: { opacity: 0.6 },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  more: {
    minWidth: touchTarget,
    minHeight: touchTarget,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius,
  },
  failure: { paddingBottom: space.m },
  /** Notice brings its own padding; line its text up with the list's. */
  empty: { marginHorizontal: -space.xl },
  outcome: {
    position: "absolute",
    left: space.l,
    right: space.l,
    bottom: space.l,
    padding: space.m,
    gap: space.xs,
    borderRadius: radius,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.line,
  },
  footer: { paddingTop: space.xl, gap: space.m },
});
