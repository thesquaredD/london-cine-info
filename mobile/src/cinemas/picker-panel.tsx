import { memo, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  AccessibilityInfo,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type HostInstance,
} from "react-native";
import * as Location from "expo-location";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { DataMeta } from "@readograph/core/data";
import type { Coordinates } from "@readograph/core/distance";
import { SearchField } from "@/films/search-field";
import { nearMePermission } from "@/nearby/near-me";
import { ChoiceSheet, showIosChoices, type Choice } from "@/ui/choice-sheet";
import { Icon } from "@/ui/icon";
import { SheetScrollView } from "@/ui/sheet-components";
import { Text } from "@/ui/text";
import { colors, radius, space, touchTarget } from "@/ui/tokens";
import {
  chosenLabel,
  milesText,
  pickerSections,
  pickerVenues,
  saveLabel,
  toggleChoice,
  type PickerOrder,
  type PickerVenue,
} from "./my-cinemas";
import { useSession } from "@/session/provider";
import { commitPicker, type PickerTarget } from "./commit";
import { useCinemas, useCinemasStore } from "./provider";

type Place =
  | { kind: "checking" }
  | { kind: "ask" }
  | { kind: "denied" }
  | { kind: "locating" }
  | { kind: "found"; point: Coordinates }
  | { kind: "failed" };

/** How long to wait for one position before falling back to boroughs; the prompt is not counted. */
const LOCATE_TIMEOUT = 15000;

/**
 * Choose cinemas (board "02B · Choose cinemas"), a panel of the Filters sheet: it replaces the
 * sheet's content rather than opening a second modal. The draft lives here until Save; Back,
 * Cancel and Close discard it. Chosen cinemas stay visible and removable as chips above search,
 * even when search hides their rows.
 *
 * Location is foreground only and never prompts by itself: an existing grant reads one
 * position at balanced accuracy and orders by straight-line distance; otherwise the list is by
 * borough with an optional Use my location action. The position stays in this panel's memory.
 */
export function CinemaPicker({
  meta,
  headingRef,
  onBack,
  onClose,
  onSaved,
  target,
  registerCancel,
}: {
  meta: DataMeta;
  headingRef: RefObject<HostInstance | null>;
  /** Back and Cancel: return to the Filters root. */
  onBack: () => void;
  onClose: () => void;
  /** Called once the save succeeded and `target` has My cinemas on, while the panel is open. */
  onSaved: () => void;
  /** The list store that opened the sheet; the only one a save may change. */
  target: PickerTarget;
  /** Lets the sheet route Android Back through this panel's cancel. */
  registerCancel: (cancel: (() => void) | null) => void;
}) {
  const cinemas = useCinemas();
  const store = useCinemasStore();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<string[]>(() => [...cinemas.acknowledged]);
  const touched = useRef(false);
  // The account version the draft starts from; Save sends it, so a newer set saved on another
  // device in the meantime returns 409 instead of being replaced (plan 02A.4).
  const base = useRef<number | null>(cinemas.version);
  const [search, setSearch] = useState("");
  const [place, setPlace] = useState<Place>({ kind: "checking" });
  const [order, setOrder] = useState<PickerOrder>("borough");
  const [resolving, setResolving] = useState(false);
  const [reviewNote, setReviewNote] = useState("");
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  // Saved choices that arrive after the panel opened (still loading) become the draft, unless
  // the reader has already changed it.
  const acknowledgedKey = cinemas.acknowledged.join("\n");
  useEffect(() => {
    if (!touched.current) {
      setDraft(acknowledgedKey ? acknowledgedKey.split("\n") : []);
      base.current = store.getState().version;
    }
  }, [acknowledgedKey, store]);

  // Sign-out, account switch or expiry while open: this draft belongs to the previous identity,
  // so it is dropped and the sheet returns to the Filters root.
  const { user, authGeneration } = useSession();
  const identity = `${user?.id ?? ""}:${user ? authGeneration : ""}`;
  const openedAs = useRef(identity);
  useEffect(() => {
    if (identity !== openedAs.current) onBack();
  }, [identity, onBack]);

  const locate = useCallback(async () => {
    setPlace({ kind: "locating" });
    try {
      const position = await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("timeout")), LOCATE_TIMEOUT),
        ),
      ]);
      if (!live.current) return;
      setPlace({
        kind: "found",
        point: { lat: position.coords.latitude, lon: position.coords.longitude },
      });
      setOrder("distance");
    } catch {
      if (live.current) setPlace({ kind: "failed" });
    }
  }, []);

  // Query only: an existing grant is used, otherwise the list stays by borough.
  useEffect(() => {
    void Location.getForegroundPermissionsAsync()
      .then((answer) => {
        if (!live.current) return;
        const permission = nearMePermission(answer);
        if (permission === "granted") void locate();
        else setPlace({ kind: permission });
      })
      .catch(() => live.current && setPlace({ kind: "ask" }));
  }, [locate]);

  // Only this explicit action may show the system prompt.
  const askForLocation = useCallback(async () => {
    const answer = await Location.requestForegroundPermissionsAsync().catch(() => null);
    if (!live.current) return;
    const permission = answer ? nearMePermission(answer) : "denied";
    if (permission === "granted") void locate();
    else setPlace({ kind: permission === "ask" ? "ask" : "denied" });
  }, [locate]);

  const point = place.kind === "found" ? place.point : null;
  const venues = useMemo(() => pickerVenues(meta, point), [meta, point]);
  const sections = useMemo(
    () => pickerSections(venues, point ? order : "borough", search),
    [venues, point, order, search],
  );

  const toggle = useCallback((id: string) => {
    touched.current = true;
    setReviewNote("");
    setDraft((current) => toggleChoice(current, id));
  }, []);
  const chosen = useMemo(() => new Set(draft), [draft]);

  const cancel = useCallback(() => {
    if (cinemas.busy) return;
    // Nothing of the draft is kept: an unresolved conflict reloads the saved choices.
    if (cinemas.conflict) void store.discardAndReload();
    else if (cinemas.dirty) store.discardDraft();
    onBack();
  }, [cinemas.busy, cinemas.conflict, cinemas.dirty, store, onBack]);
  useEffect(() => {
    registerCancel(cancel);
    return () => registerCancel(null);
  }, [cancel, registerCancel]);

  const resolveChoices: Choice[] = [
    {
      label: "Use saved choices",
      onPress: () => {
        void store.discardAndReload().then((ok) => {
          if (!ok || !live.current) return;
          touched.current = false;
          base.current = store.getState().version;
          setDraft([...store.getState().acknowledged]);
          setReviewNote("");
        });
      },
    },
    {
      label: "Review my choices",
      onPress: () => {
        void store.discardAndReload().then((ok) => {
          if (!ok || !live.current) return;
          // Reviewed: the next Save deliberately replaces the version just loaded.
          base.current = store.getState().version;
          const saved = store.getState().acknowledged.map((id) => chosenLabel(meta, id));
          setReviewNote(
            saved.length
              ? `Saved now: ${saved.join(", ")}. Your choices are still shown here; save them to replace the saved list.`
              : "The saved list is now empty. Your choices are still shown here; save them to replace it.",
          );
        });
      },
    },
  ];
  const conflictTitle = "Your cinemas changed elsewhere";
  const conflictMessage =
    "Another device saved a different list since this one loaded. Your choices are kept here until you decide.";
  const resolve = () => {
    if (Platform.OS === "ios") showIosChoices(conflictTitle, conflictMessage, resolveChoices);
    else setResolving(true);
  };

  const save = async () => {
    if (cinemas.conflict) return resolve();
    if (cinemas.busy || cinemas.loading) return;
    setReviewNote("");
    const result = await commitPicker(store, draft, base.current, target);
    if (!live.current) return;
    if (result === "saved") {
      AccessibilityInfo.announceForAccessibility(
        draft.length ? "My cinemas saved" : "My cinemas cleared",
      );
      onSaved();
    } else if (result === "conflict") resolve();
  };

  const placeAction = (() => {
    if (place.kind === "found")
      return order === "distance"
        ? { label: "Sort by borough", onPress: () => setOrder("borough") }
        : { label: "Nearest first", onPress: () => setOrder("distance") };
    if (place.kind === "ask") return { label: "Use my location", onPress: askForLocation };
    if (place.kind === "denied")
      return { label: "Location settings", onPress: () => void Linking.openSettings() };
    if (place.kind === "failed") return { label: "Try location again", onPress: locate };
    return null;
  })();
  const orderLabel =
    place.kind === "locating"
      ? "Finding your location…"
      : point && order === "distance"
        ? "Nearest first"
        : "By borough";

  const error = cinemas.conflict
    ? "Your cinemas changed on another device. Nothing was saved."
    : cinemas.error
      ? `${cinemas.error} Your choices are kept here.`
      : "";

  return (
    <View style={styles.panel}>
      <View style={styles.heading}>
        <Pressable
          onPress={cancel}
          disabled={cinemas.busy}
          accessibilityRole="button"
          accessibilityLabel="Back to filters"
          style={styles.back}
        >
          <Text size={6} accessibilityElementsHidden importantForAccessibility="no">
            ‹
          </Text>
        </Pressable>
        <View ref={headingRef} accessible accessibilityRole="header" style={styles.title}>
          <Text size={5} weight="medium">
            Choose cinemas
          </Text>
          <Text size={2} tone="muted" accessibilityLiveRegion="polite">
            {draft.length} chosen
          </Text>
        </View>
        <Pressable
          onPress={() => {
            if (cinemas.busy) return;
            if (cinemas.conflict) void store.discardAndReload();
            else if (cinemas.dirty) store.discardDraft();
            onClose();
          }}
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
        style={styles.body}
        contentContainerStyle={styles.content}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {error || cinemas.storageError || reviewNote ? (
          <View style={styles.notice} accessibilityLiveRegion="polite">
            <Text size={2}>{error || reviewNote || cinemas.storageError}</Text>
            {cinemas.conflict ? (
              <Pressable onPress={resolve} accessibilityRole="button" style={styles.textButton}>
                <Text size={2} tone="brass">
                  Choose what to keep
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {draft.length ? (
          <View style={styles.chips} accessibilityLabel="Chosen cinemas">
            {draft.map((id) => {
              const label = chosenLabel(meta, id);
              return (
                <Pressable
                  key={id}
                  onPress={() => toggle(id)}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${label}`}
                  style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
                >
                  <Text size={2}>{label}</Text>
                  <Text
                    size={2}
                    tone="muted"
                    accessibilityElementsHidden
                    importantForAccessibility="no"
                  >
                    ×
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        <View style={styles.search}>
          <SearchField
            value={search}
            onChange={setSearch}
            placeholder="Search cinemas"
            accessibilityLabel="Search cinemas or boroughs"
          />
        </View>
        <View style={styles.order}>
          <Text
            size={1}
            weight="medium"
            tone="muted"
            accessibilityLiveRegion="polite"
            style={styles.orderLabel}
          >
            {orderLabel.toUpperCase()}
          </Text>
          {placeAction ? (
            <Pressable
              onPress={() => void placeAction.onPress()}
              accessibilityRole="button"
              style={styles.textButton}
            >
              <Text size={2} tone="brass">
                {placeAction.label}
              </Text>
            </Pressable>
          ) : null}
        </View>
        {place.kind === "denied" ? (
          <Text size={2} tone="muted" style={styles.hint}>
            Location access is off for Readograph, so cinemas are listed by borough.
          </Text>
        ) : null}
        {place.kind === "failed" ? (
          <Text size={2} tone="muted" style={styles.hint}>
            Your location isn’t available right now, so cinemas are listed by borough.
          </Text>
        ) : null}
        <View style={styles.list}>
          {sections.map((section) => (
            <View key={section.key}>
              {section.title ? (
                <Text
                  size={1}
                  weight="medium"
                  tone="muted"
                  accessibilityRole="header"
                  style={styles.sectionTitle}
                >
                  {section.title.toUpperCase()}
                </Text>
              ) : null}
              {section.venues.map((venue) => (
                <VenueRow
                  key={venue.id}
                  venue={venue}
                  boroughShown={!section.title}
                  on={chosen.has(venue.id)}
                  onToggle={toggle}
                />
              ))}
            </View>
          ))}
          {!sections.length ? (
            <Text tone="muted" style={styles.hint}>
              No cinemas match “{search.trim()}”.
            </Text>
          ) : null}
        </View>
      </SheetScrollView>
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.m) }]}>
        <Pressable
          onPress={cancel}
          disabled={cinemas.busy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
        >
          <Text>Cancel</Text>
        </Pressable>
        <Pressable
          onPress={() => void save()}
          disabled={cinemas.busy || cinemas.loading}
          accessibilityRole="button"
          accessibilityState={{ disabled: cinemas.busy || cinemas.loading, busy: cinemas.busy }}
          style={({ pressed }) => [
            styles.save,
            (cinemas.busy || cinemas.loading) && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          <Text weight="medium" tone="onRed">
            {cinemas.busy ? "Saving…" : saveLabel(draft.length)}
          </Text>
        </Pressable>
      </View>
      <ChoiceSheet
        visible={resolving}
        title={conflictTitle}
        message={conflictMessage}
        choices={resolveChoices}
        onClose={() => setResolving(false)}
      />
    </View>
  );
}

/** Memoised: a toggle re-renders only the row that changed, not the whole list. */
const VenueRow = memo(function VenueRow({
  venue,
  boroughShown,
  on,
  onToggle,
}: {
  venue: PickerVenue;
  boroughShown: boolean;
  on: boolean;
  onToggle: (id: string) => void;
}) {
  const detail = [
    boroughShown ? venue.borough : null,
    venue.distance !== null ? milesText(venue.distance) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <Pressable
      onPress={() => onToggle(venue.id)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={detail ? `${venue.name}, ${detail}` : venue.name}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={styles.rowText}>
        <Text size={4}>{venue.name}</Text>
        {detail ? (
          <Text size={2} tone="muted">
            {detail}
          </Text>
        ) : null}
      </View>
      <View style={[styles.box, on && styles.boxOn]}>
        {on ? <Icon name="check" size={18} color={colors.onRed} /> : null}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  panel: { flex: 1, backgroundColor: colors.panel },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: space.xl,
    paddingBottom: space.m,
    paddingHorizontal: space.l,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  back: {
    minWidth: touchTarget,
    minHeight: touchTarget,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: -space.s,
  },
  title: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: space.s },
  close: {
    width: touchTarget,
    height: touchTarget,
    alignItems: "center",
    justifyContent: "center",
    marginRight: -space.s,
  },
  body: { flex: 1 },
  content: { paddingBottom: space.xl },
  notice: {
    marginHorizontal: space.l,
    marginTop: space.m,
    padding: space.m,
    gap: space.xs,
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.shade,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.s,
    paddingHorizontal: space.l,
    paddingTop: space.m,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s,
    minHeight: touchTarget,
    paddingHorizontal: space.m,
    borderRadius: radius,
    backgroundColor: colors.shade,
  },
  search: { flexDirection: "row", paddingHorizontal: space.l, paddingTop: space.m },
  order: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: space.m,
    alignContent: "center",
    minHeight: touchTarget + space.xs,
    paddingHorizontal: space.l,
    paddingTop: space.xs,
  },
  orderLabel: { flex: 1, letterSpacing: 0.8 },
  textButton: { minHeight: touchTarget, justifyContent: "center" },
  hint: { paddingHorizontal: space.l, paddingBottom: space.s },
  list: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.rowLine },
  sectionTitle: {
    paddingHorizontal: space.l,
    paddingTop: space.l,
    paddingBottom: space.xs,
    letterSpacing: 0.8,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.m,
    minHeight: 56,
    paddingHorizontal: space.l,
    paddingVertical: space.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.rowLine,
  },
  rowPressed: { backgroundColor: colors.shade },
  rowText: { flex: 1 },
  box: {
    width: 24,
    height: 24,
    borderRadius: radius,
    borderWidth: 2,
    borderColor: colors.muted,
    alignItems: "center",
    justifyContent: "center",
  },
  boxOn: { backgroundColor: colors.red, borderColor: colors.red },
  footer: {
    flexDirection: "row",
    gap: space.s,
    paddingTop: space.m,
    paddingHorizontal: space.l,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    backgroundColor: colors.panel,
  },
  cancel: {
    flex: 1,
    minHeight: touchTarget,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.line,
  },
  save: {
    flex: 2,
    minHeight: touchTarget,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius,
    backgroundColor: colors.red,
  },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.8 },
});
