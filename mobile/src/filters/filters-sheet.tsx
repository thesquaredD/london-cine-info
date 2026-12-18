import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  BackHandler,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type HostInstance,
} from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { ViewState } from "@readograph/core/catalogue";
import type { FacetKey } from "@readograph/core/data";
import { clearFilters, FILTERS } from "@readograph/core/filters";
import { shortcutItems, type ShortcutItem } from "@readograph/core/shortcuts";
import { toggleDecade } from "@readograph/core/years";
import { useCatalogue } from "@/catalogue/provider";
import { SearchField } from "@/films/search-field";
import { useNow } from "@/films/use-now";
import { useView, useViewStore } from "@/films/view-context";
import { NearMePanel } from "@/nearby/near-me-panel";
import { mobileShortcuts, myCinemasSummary, myCinemasUnavailable } from "@/cinemas/my-cinemas";
import { CinemaPicker } from "@/cinemas/picker-panel";
import { useCinemas } from "@/cinemas/provider";
import {
  usable,
  watchlistSetup,
  watchlistShortcut,
  type WatchlistAccess,
} from "@/watchlist/eligibility";
import { usePersonal } from "@/watchlist/personal";
import { useClearComparison } from "@/friends/together";
import { openWatchlistSetup } from "@/watchlist/setup";
import { SheetScrollView } from "@/ui/sheet-components";
import { Text } from "@/ui/text";
import { colors, radius, space, touchTarget } from "@/ui/tokens";
import { FacetSection, Hint, ToggleRow } from "./facet-section";
import { decadeCounts, optionCounts, resultCount, resultLabel, type ScopeKind } from "./results";

/**
 * The Filters sheet (plan: "The Filters drawer"), shared by the iOS formSheet route and
 * Android BottomSheetModal. It owns no filter state: every change writes straight to the tab's
 * `ViewState` store, so the list behind updates while the sheet is open and the count in the
 * heading is the list's live count. Closing commits nothing.
 *
 * Top to bottom, as the website's sheet at 390px: the quick filters from `shortcutItems` in
 * capitals, search, the When, Where and What groups with every facet, counts and exclusions,
 * the Only show toggles, then a footer bar with Reset all and Show N films.
 */
export function FiltersSheet({
  kind,
  onClose,
  focusReady = true,
  registerBack,
}: {
  kind: ScopeKind;
  onClose?: () => void;
  focusReady?: boolean;
  registerBack?: (handler: () => void) => () => void;
}) {
  const { catalogue } = useCatalogue();
  const store = useViewStore();
  const state = useView();
  const now = useNow();
  const insets = useSafeAreaInsets();
  const heading = useRef<HostInstance>(null);
  const rootOffset = useRef(0);
  const [panel, setPanel] = useState<
    "filters" | "nearby" | "cinemas" | "picker" | FacetKey | "year"
  >("filters");
  const inGroup = panel !== "filters";
  const cinemas = useCinemas();
  const personal = usePersonal();
  const clearComparison = useClearComparison();
  // A setup handoff (sign-in, Account → Profile) runs once this sheet has fully closed, on
  // both platforms, so a second sheet or modal never opens over it.
  const handoff = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      const action = handoff.current;
      // Two frames let Android's native dialog removal commit first (as AndroidModalHost's
      // focus restoration does).
      if (action) requestAnimationFrame(() => requestAnimationFrame(action));
    },
    [],
  );
  // The picker owns its draft; Android Back goes through its cancel so the draft is discarded.
  const pickerCancel = useRef<(() => void) | null>(null);
  const registerPickerCancel = useCallback((cancel: (() => void) | null) => {
    pickerCancel.current = cancel;
  }, []);

  // VoiceOver and TalkBack start on the heading; the native sheet already hides the content
  // behind it from them.
  useEffect(() => {
    if (!focusReady) return;
    const frame = requestAnimationFrame(() => {
      if (heading.current) AccessibilityInfo.sendAccessibilityEvent(heading.current, "focus");
    });
    return () => cancelAnimationFrame(frame);
  }, [panel, focusReady]);

  // Both the hardware button and native/predictive navigation go up one level first.
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const goBack = () => {
      if (panel === "picker" && pickerCancel.current) pickerCancel.current();
      else if (inGroup) setPanel("filters");
      else onClose?.();
    };
    // A native Modal owns Android Back events; its onRequestClose delegates here.
    if (registerBack) return registerBack(goBack);
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      goBack();
      return true;
    });
    return () => subscription.remove();
  }, [inGroup, panel, onClose, registerBack]);

  const change = (changes: Partial<ViewState>) => store.update({ ...changes, page: 1 });
  const close = () => {
    if (onClose) onClose();
    else if (router.canGoBack()) router.back();
  };

  const count = useMemo(
    () => (catalogue ? resultCount(kind, catalogue, state, now, personal) : 0),
    [kind, catalogue, state, now, personal],
  );
  // The option counts are the heaviest work in the sheet, so each facet counts its options only
  // while it is open (FacetSection), and React may finish them after the tap has already
  // updated the list and the heading count.
  const deferred = useDeferredValue(state);
  const countsFor = useCallback(
    (key: FacetKey) =>
      catalogue
        ? optionCounts(kind, catalogue, deferred, now, key, personal)
        : new Map<string, number>(),
    [kind, catalogue, deferred, now, personal],
  );
  const decadesFor = useCallback(
    () => (catalogue ? decadeCounts(kind, catalogue, deferred, now, personal) : []),
    [kind, catalogue, deferred, now, personal],
  );
  // The mobile adapters keep MY WATCHLIST and MY CINEMAS visible before setup, where they hand
  // off to setup instead of toggling. The website's shortcut rules are unchanged.
  const cinemasLoading = !cinemas.hydrated || cinemas.loading;
  const shortcuts = useMemo(
    () =>
      watchlistShortcut(
        mobileShortcuts(
          shortcutItems({
            account: { user: null, watchlist: null },
            cinemas: { venues: cinemas.acknowledged, loading: cinemasLoading },
            state,
            // The counts only feed each item's `title`, which the app does not show.
            counts: null,
          }),
          cinemasLoading,
        ),
        state,
        personal.watchlist,
      ),
    [state, cinemas.acknowledged, cinemasLoading, personal],
  );
  const setupWatchlist = () => {
    const setup = watchlistSetup(personal.watchlist);
    if (!setup) return;
    handoff.current = () => openWatchlistSetup(setup);
    close();
  };

  if (panel === "picker" && catalogue)
    return (
      <CinemaPicker
        meta={catalogue.meta}
        headingRef={heading}
        onBack={() => setPanel("filters")}
        onClose={close}
        registerCancel={registerPickerCancel}
        // The list store this sheet was opened for (Films or that Discover category). The picker
        // applies the saved cinemas to it, even if the sheet closes while the save runs.
        target={store}
        onSaved={() => setPanel("filters")}
      />
    );

  if (panel === "nearby" && catalogue)
    return (
      <NearMePanel
        headingRef={heading}
        meta={catalogue.meta}
        events={kind === "events"}
        onBack={() => setPanel("filters")}
        onApply={(changes) => {
          change(changes);
          close();
        }}
      />
    );

  const label = (key: FacetKey) => FILTERS.find((item) => item.key === key)!.label;
  const details: Partial<Record<FacetKey, Partial<Parameters<typeof FacetSection>[0]>>> = {
    time: {
      summaryValue:
        state.from || state.to
          ? `Starts ${state.from || "00:00"}–${state.to || "23:59"}`
          : undefined,
      before: <Hint>Morning: before 12:00. Afternoon: 12:00–16:59. Evening: from 17:00.</Hint>,
    },
    venue: {
      summaryValue:
        state.independent && !state.excluded.venue?.length
          ? state.filters.venue?.length
            ? `${state.filters.venue.length} selected · independent only`
            : "Independent only"
          : undefined,
      before: (
        <ToggleRow
          label="Independent cinemas only"
          hint="Shows cinemas we’ve checked that are independent, charities or run by a public or educational body. Chains, and cinemas we haven’t checked yet, are left out."
          value={!!state.independent}
          onChange={(independent) => change({ independent })}
        />
      ),
    },
    membership: {
      after: <Hint>Memberships show eligible venues. Check exclusions with the cinema.</Hint>,
    },
  };
  const facet = (key: FacetKey) =>
    catalogue ? (
      <FacetSection
        key={key}
        open={panel === key}
        onOpen={() => setPanel(key)}
        facet={key}
        label={label(key)}
        icon={key}
        meta={catalogue.meta}
        selected={state.filters[key] ?? []}
        excluded={state.excluded[key] ?? []}
        countsFor={countsFor}
        onChange={(selected, excluded) =>
          change({
            filters: { ...state.filters, [key]: selected },
            excluded: { ...state.excluded, [key]: excluded },
            ...(key === "venue" ? { myCinemas: false } : {}),
          })
        }
        {...details[key]}
      />
    ) : null;
  const year = () => (
    <DecadeSection
      open={panel === "year"}
      onOpen={() => setPanel("year")}
      decadesFor={decadesFor}
      selected={state.decades ?? []}
      years={state.years ?? []}
      onToggle={(decade) => change(toggleDecade(state, decade))}
    />
  );

  return (
    <View style={styles.sheet} accessibilityViewIsModal>
      <View style={styles.heading}>
        {inGroup ? (
          <Pressable
            onPress={() => setPanel("filters")}
            accessibilityRole="button"
            accessibilityLabel="Back to filters"
            style={styles.back}
          >
            <Text size={6} accessibilityElementsHidden importantForAccessibility="no">
              ‹
            </Text>
          </Pressable>
        ) : null}
        <View ref={heading} accessible accessibilityRole="header" style={styles.title}>
          <Text size={5} weight="medium">
            {panel === "filters"
              ? "Filters"
              : panel === "year"
                ? "Year"
                : panel === "nearby"
                  ? "Near me"
                  : panel === "cinemas"
                    ? "My cinemas"
                    : panel === "picker"
                      ? "Choose cinemas"
                      : label(panel)}
          </Text>
          {panel !== "cinemas" ? (
            <Text size={2} tone="muted" accessibilityLiveRegion="polite">
              {resultLabel(kind, count)}
            </Text>
          ) : null}
        </View>
        <Pressable
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel="Close filters"
          hitSlop={8}
          style={styles.close}
        >
          <Text size={6} accessibilityElementsHidden importantForAccessibility="no">
            ×
          </Text>
        </Pressable>
      </View>
      <SheetScrollView
        key={panel}
        style={styles.body}
        contentOffset={{ x: 0, y: panel === "filters" ? rootOffset.current : 0 }}
        onScroll={
          panel === "filters"
            ? (event) => {
                rootOffset.current = event.nativeEvent.contentOffset.y;
              }
            : undefined
        }
        contentContainerStyle={styles.content}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {panel === "filters" ? (
          <>
            <QuickFilters
              items={shortcuts}
              onToggle={(item) =>
                item.changes
                  ? change(item.changes)
                  : item.id === "cinemas"
                    ? setPanel("cinemas")
                    : item.id === "watchlist"
                      ? setupWatchlist()
                      : undefined
              }
              onNearby={() => setPanel("nearby")}
            />
            {state.watchlist ? (
              <MyCinemasContext
                summary={watchlistSummary(personal.watchlist)}
                action={
                  watchlistSetup(personal.watchlist) === "sign-in"
                    ? "Sign in"
                    : watchlistSetup(personal.watchlist)
                      ? "Open Account"
                      : undefined
                }
                disabled={false}
                onPress={setupWatchlist}
              />
            ) : null}
            {state.myCinemas && catalogue ? (
              <MyCinemasContext
                summary={
                  cinemasLoading && myCinemasUnavailable(state, catalogue.meta)
                    ? "My cinemas · loading…"
                    : myCinemasSummary(state, catalogue.meta)
                }
                action={
                  myCinemasUnavailable(state, catalogue.meta) ? "Choose cinemas" : "Edit cinemas"
                }
                disabled={cinemasLoading}
                onPress={() => setPanel("picker")}
              />
            ) : null}
            <View style={styles.search}>
              <SearchField
                value={state.search}
                onChange={(search) => change({ search })}
                placeholder="Film or director"
              />
            </View>
          </>
        ) : null}

        {panel === "filters" ? (
          <>
            <Group title="When">
              {facet("day")}
              {facet("time")}
            </Group>
            <Group title="Where">
              {facet("venue")}
              {facet("borough")}
              {facet("membership")}
            </Group>
            <Group title="What">
              {facet("genre")}
              {facet("format")}
              {facet("language")}
              {year()}
              {facet("accessibility")}
            </Group>
            <Group title="Only show">
              <View style={styles.toggles}>
                <ToggleRow
                  label="Hide sold-out screenings"
                  value={state.available}
                  onChange={(available) => change({ available })}
                />
                <ToggleRow
                  label="Under 2 hours"
                  value={!!state.short}
                  onChange={(short) => change({ short })}
                />
              </View>
            </Group>
          </>
        ) : (
          <View style={styles.detail}>
            {panel === "year" ? (
              year()
            ) : panel === "cinemas" ? (
              <View style={styles.setup}>
                <Text size={4}>Choose the cinemas you go to</Text>
                <Text tone="muted">
                  My cinemas then shows only their screenings. Your choice stays on this phone, and
                  in your account when you’re signed in.
                </Text>
                <Pressable
                  onPress={() => setPanel("picker")}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.setupButton, pressed && styles.pressed]}
                >
                  <Text weight="medium" tone="onRed">
                    Choose cinemas
                  </Text>
                </Pressable>
              </View>
            ) : panel !== "nearby" && panel !== "picker" ? (
              facet(panel)
            ) : null}
          </View>
        )}
      </SheetScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.m) }]}>
        <Pressable
          onPress={() => {
            // Reset all also ends a Find a film together comparison in Films home (plan 06C).
            if (personal.comparison) clearComparison();
            store.update({
              ...clearFilters(state.path),
              eventType: state.eventType,
              radarSection: state.radarSection,
              filmGauge: state.filmGauge,
            });
          }}
          accessibilityRole="button"
          style={({ pressed }) => [styles.reset, pressed && styles.pressed]}
        >
          <Text>Reset all</Text>
        </Pressable>
        <Pressable
          onPress={close}
          accessibilityRole="button"
          style={({ pressed }) => [styles.show, pressed && styles.pressed]}
        >
          <Text weight="medium" tone="onRed">
            Show {resultLabel(kind, count)}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * The quick filters, in the plan's order and in capitals: TODAY, TOMORROW, WEEKEND, WEEK and
 * EVENING toggle; the personal ones (MY WATCHLIST, MY CINEMAS, NEAR ME) have the brass outline,
 * and NEAR ME opens the location finder instead of toggling.
 */
function QuickFilters({
  items,
  onToggle,
  onNearby,
}: {
  items: ShortcutItem[];
  onToggle: (item: ShortcutItem) => void;
  onNearby: () => void;
}) {
  return (
    <View style={styles.quick} accessibilityLabel="Quick filters">
      {items.map((item) => {
        const personal = item.group === "personal";
        const opens = item.active === undefined;
        return (
          <Pressable
            key={item.id}
            onPress={() => (opens ? onNearby() : onToggle(item))}
            disabled={item.disabled}
            accessibilityRole={opens ? "button" : "togglebutton"}
            accessibilityState={
              opens
                ? { disabled: item.disabled }
                : { checked: !!item.active, disabled: item.disabled }
            }
            accessibilityLabel={item.label}
            style={({ pressed }) => [
              styles.quickItem,
              personal && styles.quickPersonal,
              item.active && styles.quickActive,
              pressed && styles.pressed,
            ]}
          >
            <Text
              size={2}
              weight="medium"
              tone={item.active ? "onRed" : personal ? "brass" : "fg"}
              style={styles.caps}
            >
              {item.label.toUpperCase()}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * "My cinemas · 2 cinemas" with Edit cinemas, or "My watchlist · 12 films showing", under the
 * quick filters while either is on.
 */
function MyCinemasContext({
  summary,
  action,
  disabled,
  onPress,
}: {
  summary: string;
  action?: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <View style={styles.cinemaContext}>
      <Text size={2} tone="muted" style={styles.cinemaSummary}>
        {summary}
      </Text>
      {action ? (
        <Pressable
          onPress={onPress}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityState={{ disabled }}
          style={styles.textButton}
        >
          <Text size={2} tone="brass">
            {action}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** The Filters root line while My watchlist is on. */
function watchlistSummary(access: WatchlistAccess): string {
  const films = (count: number) => `${count} ${count === 1 ? "film" : "films"}`;
  if (usable(access))
    return access.status === "stale" && access.updating
      ? `My watchlist · ${films(access.showing)} showing · updating`
      : `My watchlist · ${films(access.showing)} showing`;
  switch (access.status) {
    case "loading":
      return "My watchlist · loading…";
    case "needsSignIn":
      return "My watchlist · sign in to use it";
    case "needsConnection":
      return "My watchlist · Letterboxd not connected";
    case "needsImport":
      return access.updating ? "My watchlist · importing…" : "My watchlist · not imported yet";
    case "failed":
      return "My watchlist · import failed";
  }
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.group}>
      <Text
        size={1}
        weight="medium"
        tone="muted"
        accessibilityRole="header"
        style={styles.groupTitle}
      >
        {title.toUpperCase()}
      </Text>
      {children}
    </View>
  );
}

/**
 * The Year row, by decade. The website's year picker also offers single years inside a decade;
 * the app keeps to decades for now and shows a single-year choice made elsewhere as a chip.
 */
function DecadeSection({
  open,
  onOpen,
  decadesFor,
  selected,
  years,
  onToggle,
}: {
  open: boolean;
  onOpen: () => void;
  /** The decades with their counts; called only while the section is open. */
  decadesFor: () => { decade: number; count: number }[];
  selected: number[];
  years: number[];
  onToggle: (decade: number) => void;
}) {
  const decades = useMemo(() => (open ? decadesFor() : []), [open, decadesFor]);
  const chosen = selected.length + years.length;
  const summary = chosen
    ? chosen === 1 && selected.length === 1
      ? `${selected[0]}s`
      : `${chosen} selected`
    : "Any year";
  return (
    <View style={styles.decadeSection}>
      {!open ? (
        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={`Year: ${summary}`}
          style={({ pressed }) => [styles.decadeHeader, pressed && styles.pressed]}
        >
          <Text style={styles.decadeLabel}>Year</Text>
          <Text size={2} tone={chosen ? "brass" : "muted"}>
            {summary}
          </Text>
          <Text tone="muted" accessibilityElementsHidden importantForAccessibility="no">
            ›
          </Text>
        </Pressable>
      ) : null}
      {open ? (
        <View style={styles.decades}>
          {decades.map(({ decade, count }) => {
            const on = selected.includes(decade);
            return (
              <Pressable
                key={decade}
                onPress={() => onToggle(decade)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${decade}s, ${count}`}
                style={[styles.decade, on && styles.quickActive]}
              >
                <Text size={2} tone={on ? "onRed" : count ? "fg" : "muted"}>
                  {decade}s
                </Text>
                <Text size={1} tone={on ? "onRed" : "muted"}>
                  {count}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.panel },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: space.xl,
    paddingBottom: space.m,
    paddingHorizontal: space.l,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  title: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: space.s },
  close: {
    width: Math.max(48, touchTarget),
    height: Math.max(48, touchTarget),
    alignItems: "center",
    justifyContent: "center",
    marginRight: -space.s,
  },
  back: {
    minWidth: 48,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: -space.s,
  },
  detail: { paddingTop: space.l },
  body: { flex: 1 },
  content: { paddingBottom: space.xl },
  quick: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: space.s,
    paddingHorizontal: space.l,
    paddingTop: space.l,
  },
  quickItem: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: space.m,
    borderRadius: radius,
    backgroundColor: colors.shade,
  },
  quickPersonal: { backgroundColor: "transparent", borderWidth: 1, borderColor: colors.brass },
  quickActive: { backgroundColor: colors.red, borderColor: colors.red },
  caps: { letterSpacing: 0.6 },
  pressed: { opacity: 0.8 },
  search: { flexDirection: "row", paddingHorizontal: space.l, paddingTop: space.l },
  cinemaContext: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: space.m,
    paddingHorizontal: space.l,
    paddingTop: space.s,
  },
  cinemaSummary: { flexShrink: 1 },
  textButton: { minHeight: 48, justifyContent: "center" },
  setup: { gap: space.m, paddingHorizontal: space.l, paddingTop: space.s },
  setupButton: {
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.l,
    borderRadius: radius,
    backgroundColor: colors.red,
  },
  group: { marginTop: space.xl },
  groupTitle: { paddingHorizontal: space.l, marginBottom: space.xs, letterSpacing: 0.8 },
  toggles: { paddingHorizontal: space.l },
  decadeSection: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.rowLine },
  decadeHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.m,
    minHeight: 52,
    paddingLeft: space.l + 20 + space.m,
    paddingRight: space.l,
  },
  decadeLabel: { flex: 1 },
  decades: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.s,
    paddingHorizontal: space.l,
    paddingBottom: space.m,
  },
  decade: {
    minWidth: 72,
    minHeight: Math.max(48, touchTarget),
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius,
    backgroundColor: colors.shade,
  },
  footer: {
    flexDirection: "row",
    gap: space.s,
    paddingTop: space.m,
    paddingHorizontal: space.l,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    backgroundColor: colors.panel,
  },
  reset: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.line,
  },
  show: {
    flex: 2,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius,
    backgroundColor: colors.red,
  },
});
