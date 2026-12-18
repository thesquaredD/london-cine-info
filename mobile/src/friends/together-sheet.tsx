import { useEffect, useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { normalizeUsername } from "@readograph/core/friends";
import { useCatalogue } from "@/catalogue/provider";
import { Icon } from "@/ui/icon";
import { Text } from "@/ui/text";
import {
  colors,
  fonts,
  maxFontSizeMultiplier,
  radius,
  space,
  textSize,
  touchTarget,
} from "@/ui/tokens";
import { friendKey, publicKey, type CompareResult, type SourceData } from "./comparison";
import { homeFilms, listFilmIds } from "./overlap";
import { useNow } from "@/films/use-now";
import { Avatar } from "./parts";
import { useComparison, useShowComparison, useTogetherStore } from "./together";
import type { PublicList } from "./together-store";

const filmsText = (count: number) =>
  `${count.toLocaleString("en-GB")} ${count === 1 ? "film" : "films"}`;

/** The heading's live count, or what stands in the way of one. */
export function headingCount(result: CompareResult, films: number | null): string {
  switch (result.status) {
    case "none":
      return "No one ticked";
    case "loading":
      return "Reading lists…";
    case "unavailable":
      return "A list is unavailable";
    case "ready":
      return films === null ? "" : filmsText(films);
  }
}

/**
 * Find a film together (board "06 · Find a film together"): a sheet built like Filters. Who's
 * coming lists You and each friend as checkbox rows (a list that cannot be used is disabled
 * with the reason), public Letterboxd lists added for this session, then On everyone's list /
 * On anyone's list and a Reset / Show N films footer. iOS presents it as the system page
 * sheet; Android as a bottom sheet over a dimmed backdrop.
 */
export function TogetherSheet({ onClose }: { onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const store = useTogetherStore();
  const comparison = useComparison();
  const show = useShowComparison();
  const { catalogue } = useCatalogue();
  const now = useNow();
  const { state, accepted, own, youOn, result } = comparison;
  const [adding, setAdding] = useState(false);
  const [input, setInput] = useState("");

  // A friend who is no longer accepted cannot stay ticked.
  useEffect(() => {
    if (!comparison.friends?.data) return;
    const ids = new Set(accepted.map((friend) => friend.id));
    store.keepOnly((key) => !key.startsWith("f:") || ids.has(key.slice(2)));
  }, [store, accepted, comparison.friends?.data]);

  const count = useMemo(
    () =>
      result.status === "ready" && catalogue
        ? homeFilms(catalogue, listFilmIds(catalogue.films, result.slugs), now).length
        : null,
    [result, catalogue, now],
  );
  const ready = result.status === "ready" && count !== null;
  const add = async () => {
    const username = normalizeUsername(input);
    const pending = store.add(input, own.status === "ready");
    // Once the list has its own row (reading, read or failed with Retry), the field closes; a
    // refused username (invalid, repeated, over the limit) stays for correcting.
    if (store.getState().publicLists.has(username)) {
      setInput("");
      setAdding(false);
    }
    await pending;
  };

  const body = (
    <View style={[styles.sheet, Platform.OS === "android" && styles.androidSheet]}>
      {Platform.OS === "android" ? <View style={styles.handle} /> : null}
      <View style={styles.header}>
        <Text size={5} weight="medium" accessibilityRole="header">
          Find a film together
        </Text>
        <Text
          size={2}
          tone="muted"
          style={styles.flex}
          accessibilityLiveRegion="polite"
          numberOfLines={2}
        >
          {headingCount(result, count)}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onClose}
          style={styles.close}
        >
          <Icon name="close" size={24} />
        </Pressable>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
        <Label>Who's coming</Label>
        <View style={styles.rule}>
          <SourceRow
            name="You"
            detail={own.status === "ready" ? "Your watchlist" : reasonText(own)}
            checked={youOn}
            data={own}
            onPress={() => store.toggle("you", own.status === "ready")}
          />
          {accepted.map((friend) => {
            const key = friendKey(friend.id);
            const data = comparison.data(key);
            return (
              <SourceRow
                key={key}
                name={friend.username}
                detail={
                  data.status === "ready"
                    ? data.stale
                      ? "Friend · list may be out of date"
                      : "Friend"
                    : reasonText(data)
                }
                checked={state.selected.includes(key)}
                data={data}
                onPress={() => store.toggle(key, own.status === "ready")}
              />
            );
          })}
          {[...state.publicLists].map(([username, list]) => (
            <PublicRow
              key={username}
              username={username}
              list={list}
              checked={state.selected.includes(publicKey(username))}
            />
          ))}
        </View>
        {adding ? (
          <View style={styles.add}>
            <Text>Letterboxd username</Text>
            <TextInput
              value={input}
              onChangeText={(text) => {
                setInput(text);
                store.dismissError();
              }}
              autoFocus
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              maxLength={40}
              returnKeyType="done"
              onSubmitEditing={() => void add()}
              accessibilityLabel="Letterboxd username"
              placeholder="e.g. davidehrlich"
              placeholderTextColor={colors.muted}
              allowFontScaling
              maxFontSizeMultiplier={maxFontSizeMultiplier}
              style={styles.input}
            />
            <Text size={2} tone="muted">
              Their watchlist must be public on Letterboxd. It's read for this session only and
              isn't saved or sent a friend request.
            </Text>
            <View style={styles.addButtons}>
              <SheetButton
                label="Cancel"
                onPress={() => {
                  setAdding(false);
                  setInput("");
                  store.dismissError();
                }}
              />
              <SheetButton
                primary
                label="Add"
                disabled={!input.trim()}
                onPress={() => void add()}
              />
            </View>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => setAdding(true)}
            style={({ pressed }) => [styles.addLink, pressed && styles.pressed]}
          >
            <Text tone="brass">+ Add someone by Letterboxd username</Text>
          </Pressable>
        )}
        {state.error ? (
          <Text tone="soldOut" accessibilityRole="alert" style={styles.error}>
            {state.error}
          </Text>
        ) : null}
        <Label>Show films</Label>
        <View accessibilityRole="radiogroup" accessibilityLabel="Which films" style={styles.radios}>
          {(
            [
              ["all", "On everyone's list"],
              ["any", "On anyone's list"],
            ] as const
          ).map(([value, label]) => {
            const on = state.mode === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityState={{ checked: on, selected: on }}
                onPress={() => store.setMode(value)}
                style={[styles.radio, on && styles.radioOn]}
              >
                <Text
                  tone={on ? "fg" : "muted"}
                  weight={on ? "medium" : "regular"}
                  style={styles.center}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Guidance result={result} />
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: space.l + insets.bottom }]}>
        <SheetButton label="Reset" onPress={() => store.reset()} />
        <SheetButton
          primary
          fill
          label={ready ? `Show ${filmsText(count)}` : "Show films"}
          disabled={!ready || !show}
          onPress={() => {
            if (!show || result.status !== "ready") return;
            show({
              keys: comparison.keys,
              mode: state.mode,
              names: Object.fromEntries(comparison.keys.map((key) => [key, comparison.name(key)])),
            });
            onClose();
          }}
        />
      </View>
    </View>
  );

  if (Platform.OS === "ios")
    return (
      <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
        <KeyboardAvoidingView style={styles.flex} behavior="padding">
          {body}
        </KeyboardAvoidingView>
      </Modal>
    );
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.flex} behavior="height">
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel="Close Find a film together"
        />
        {body}
      </KeyboardAvoidingView>
    </Modal>
  );
}

function reasonText(data: SourceData): string {
  return data.status === "unavailable"
    ? data.reason
    : data.status === "loading"
      ? "Loading their watchlist…"
      : "";
}

function Label({ children }: { children: string }) {
  return (
    <Text size={1} tone="muted" accessibilityRole="header" style={styles.label}>
      {children.toUpperCase()}
    </Text>
  );
}

function Checkbox({ checked, disabled }: { checked: boolean; disabled: boolean }) {
  return checked ? (
    <View style={[styles.box, styles.boxOn, disabled && styles.dim]}>
      <Icon name="check" size={18} color={colors.onRed} />
    </View>
  ) : (
    <View style={[styles.box, disabled && styles.boxDisabled]} />
  );
}

/** A tickable source. A list that cannot be used is disabled unless it is ticked. */
function SourceRow({
  name,
  detail,
  checked,
  data,
  onPress,
  extra,
}: {
  name: string;
  detail: string;
  checked: boolean;
  data: SourceData;
  onPress: () => void;
  extra?: React.ReactNode;
}) {
  const disabled = data.status === "unavailable" && !checked;
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityLabel={name}
        accessibilityHint={detail}
        accessibilityState={{ checked, disabled }}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [
          styles.rowPress,
          disabled && styles.dimRow,
          pressed && styles.pressed,
        ]}
      >
        <Avatar name={name} />
        <View style={styles.flex}>
          <Text size={4}>{name}</Text>
          {detail ? (
            <Text size={2} tone="muted">
              {detail}
            </Text>
          ) : null}
        </View>
        <Checkbox checked={checked} disabled={disabled} />
      </Pressable>
      {extra}
    </View>
  );
}

/** A public Letterboxd list for this session: progress, Cancel, Retry and Remove. */
function PublicRow({
  username,
  list,
  checked,
}: {
  username: string;
  list: PublicList;
  checked: boolean;
}) {
  const store = useTogetherStore();
  const own = useComparison().own;
  const detail =
    list.status === "ready"
      ? `Letterboxd · ${filmsText(list.count)}`
      : list.status === "reading"
        ? list.waitingUntil
          ? "The watchlist service asked us to wait a moment…"
          : list.pages && list.pages > 1
            ? `Reading page ${list.page} of ${list.pages} · ${filmsText(list.read)} so far`
            : "Reading the public watchlist…"
        : list.previous
          ? `${list.message} Using the earlier copy (${filmsText(list.previous.count)}), which may be out of date.`
          : list.message;
  const data: SourceData =
    list.status === "ready" || list.previous
      ? { status: "ready", slugs: (list.status === "ready" ? list : list.previous)!.slugs }
      : list.status === "reading"
        ? { status: "loading" }
        : { status: "unavailable", reason: list.message };
  return (
    <SourceRow
      name={username}
      detail={detail}
      checked={checked}
      data={data}
      onPress={() => store.toggle(publicKey(username), own.status === "ready")}
      extra={
        <View style={styles.rowActions}>
          {list.status === "reading" ? (
            <SmallLink
              label="Cancel"
              hint={`Stop reading ${username}`}
              onPress={() => store.cancel(username)}
            />
          ) : null}
          {list.status === "failed" ? (
            <SmallLink
              label="Retry"
              hint={`Read ${username} again`}
              onPress={() => void store.retry(username)}
            />
          ) : null}
          {list.status !== "reading" ? (
            <SmallLink
              label="Remove"
              hint={`Remove ${username}`}
              onPress={() => store.remove(username)}
            />
          ) : null}
        </View>
      }
    />
  );
}

function SmallLink({ label, hint, onPress }: { label: string; hint: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint}
      onPress={onPress}
      style={({ pressed }) => [styles.smallLink, pressed && styles.pressed]}
    >
      <Text tone="brass">{label}</Text>
    </Pressable>
  );
}

/** What to do when there is no count: never "every film". */
function Guidance({ result }: { result: CompareResult }) {
  if (result.status === "none")
    return (
      <Text tone="muted" style={styles.guidance}>
        Tick at least one list to see the films on it.
      </Text>
    );
  if (result.status === "unavailable")
    return (
      <Text tone="muted" style={styles.guidance}>
        {`${result.reason}. Untick it or wait for it, then the films appear.`}
      </Text>
    );
  return null;
}

function SheetButton({
  label,
  onPress,
  primary = false,
  fill = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  fill?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary && styles.primary,
        fill && styles.flex,
        disabled && styles.disabled,
        pressed && styles.pressedButton,
      ]}
    >
      <Text tone={primary ? "onRed" : "fg"} style={styles.center}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: "center" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: { flex: 1, backgroundColor: colors.panel },
  androidSheet: {
    flex: 0,
    maxHeight: "92%",
    minHeight: "60%",
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
  },
  handle: {
    width: 30,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.muted,
    alignSelf: "center",
    marginTop: space.s,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.s,
    paddingLeft: space.l,
    paddingVertical: space.s,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.rowLine,
  },
  close: {
    width: touchTarget,
    height: touchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: { paddingBottom: space.xl },
  label: {
    letterSpacing: 1.1,
    paddingHorizontal: space.l,
    paddingTop: space.l,
    paddingBottom: space.s,
  },
  rule: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.rowLine },
  row: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.rowLine },
  dimRow: { opacity: 0.5 },
  rowPress: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.m,
    minHeight: 66,
    paddingHorizontal: space.l,
    paddingVertical: space.s,
  },
  rowActions: { flexDirection: "row", gap: space.l, paddingLeft: 76, marginTop: -space.s },
  smallLink: { minHeight: touchTarget, justifyContent: "center" },
  pressed: { backgroundColor: colors.shade },
  box: {
    width: 24,
    height: 24,
    borderRadius: radius,
    borderWidth: 2,
    borderColor: colors.muted,
  },
  boxOn: {
    borderWidth: 0,
    backgroundColor: colors.red,
    alignItems: "center",
    justifyContent: "center",
  },
  boxDisabled: { borderColor: colors.line },
  dim: { opacity: 0.5 },
  addLink: { minHeight: touchTarget, justifyContent: "center", paddingHorizontal: space.l },
  add: { paddingHorizontal: space.l, paddingTop: space.m, gap: space.s },
  addButtons: { flexDirection: "row", gap: space.m, justifyContent: "flex-end" },
  input: {
    minHeight: touchTarget,
    borderRadius: radius,
    backgroundColor: colors.shade,
    color: colors.fg,
    fontFamily: fonts.regular,
    fontSize: textSize[3],
    paddingHorizontal: space.m,
    paddingVertical: space.m,
  },
  error: { paddingHorizontal: space.l, paddingTop: space.s },
  radios: {
    flexDirection: "row",
    marginHorizontal: space.l,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius,
    overflow: "hidden",
  },
  radio: {
    flex: 1,
    minHeight: touchTarget,
    justifyContent: "center",
    paddingHorizontal: space.s,
    paddingVertical: space.s,
  },
  radioOn: { backgroundColor: colors.shade },
  guidance: { paddingHorizontal: space.l, paddingTop: space.m },
  footer: {
    flexDirection: "row",
    gap: space.m,
    paddingHorizontal: space.l,
    paddingTop: space.m,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.rowLine,
  },
  button: {
    minHeight: touchTarget,
    borderRadius: radius,
    paddingHorizontal: space.l,
    paddingVertical: space.s,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.line,
  },
  primary: { backgroundColor: colors.red, borderColor: colors.red },
  disabled: { opacity: 0.5 },
  pressedButton: { opacity: 0.75 },
});
