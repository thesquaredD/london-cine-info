import { useEffect, useState, type ReactNode } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { ChoiceSheet, showIosChoices, type Choice } from "@/ui/choice-sheet";
import { Text } from "@/ui/text";
import { colors, radius, space, touchTarget } from "@/ui/tokens";
import { SEE_MY_WATCHLIST, normaliseUsername, validLetterboxdUsername } from "@/watchlist/store";
import { useSeeMyWatchlist, useWatchlist, useWatchlistPolling } from "@/watchlist/provider";
import { AccountButton, AccountInput } from "./controls";

const LONDON = "Europe/London";
const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: LONDON,
  hour: "2-digit",
  minute: "2-digit",
});
const day = new Intl.DateTimeFormat("en-GB", { timeZone: LONDON, day: "numeric", month: "long" });
/** Sync timestamps are seconds. */
const time = (at: number) => clock.format(new Date(at * 1000));
const date = (at: number) => day.format(new Date(at * 1000));
const dateTime = (at: number) => `${date(at)} at ${time(at)}`;

/** Re-renders when a retry time passes, so Refresh becomes available without a request. */
function useRetryTick(retryAt: number | null, tick: () => void) {
  useEffect(() => {
    if (!retryAt) return;
    const timer = setTimeout(tick, Math.max(0, retryAt * 1000 - Date.now()) + 500);
    return () => clearTimeout(timer);
  }, [retryAt, tick]);
}

/** Account → Profile's Letterboxd section: connect, import status and refresh. */
export function LetterboxdSection() {
  const watchlist = useWatchlist();
  const { store, phase, username, busy } = watchlist;
  const seeMyWatchlist = useSeeMyWatchlist();
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  useWatchlistPolling();
  useRetryTick(watchlist.retryAt, store.tick);
  useEffect(() => {
    // A saved or cleared username ends editing; failures keep the entered value.
    setEditing(false);
    if (!username) setInput("");
  }, [username]);

  if (phase === "signedOut") return null;
  if (phase === "loading" && !watchlist.error)
    return (
      <Section>
        <Heading />
        <Text tone="muted">Checking your Letterboxd connection…</Text>
      </Section>
    );
  if (phase === "loading")
    return (
      <Section>
        <Heading />
        <Panel alert title="Your Letterboxd connection could not be checked">
          <Text size={2}>{watchlist.error}</Text>
        </Panel>
        <AccountButton
          label={watchlist.checking ? "Checking…" : "Check again"}
          disabled={watchlist.checking}
          onPress={() => void store.reload()}
        />
      </Section>
    );

  const connected = !!username && !editing && busy !== "save";
  if (!connected) {
    const value = input.trim();
    const invalid = !!value && !validLetterboxdUsername(value);
    const unchanged = editing && normaliseUsername(value) === normaliseUsername(username);
    return (
      <Section>
        <Heading />
        <Text tone="muted">
          Connect your public Letterboxd watchlist to filter films by it and mark them while you
          browse.
        </Text>
        <AccountInput
          label="Letterboxd username"
          value={input}
          onChangeText={(text) => {
            setInput(text);
            if (watchlist.error) store.dismissError();
          }}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          maxLength={30}
          editable={!busy}
          returnKeyType="done"
          onSubmitEditing={() => {
            if (!busy && value && !invalid && !unchanged) void store.connect(value);
          }}
        />
        <Text size={2} tone="muted">
          The watchlist must be public on Letterboxd.
          {editing ? " Saving a different username replaces your imported list." : ""}
        </Text>
        {invalid ? (
          <Text tone="soldOut">Enter a username, not a link. Use letters, numbers, _ or -.</Text>
        ) : null}
        {watchlist.error ? <Failure message={watchlist.error} retryAt={watchlist.retryAt} /> : null}
        <AccountButton
          primary
          label={busy === "save" ? "Saving…" : "Save and import"}
          disabled={!!busy || !value || invalid || unchanged}
          onPress={() => void store.connect(value)}
        />
        {editing ? (
          <AccountButton
            label="Cancel"
            disabled={!!busy}
            onPress={() => {
              store.dismissError();
              setEditing(false);
            }}
          />
        ) : null}
      </Section>
    );
  }

  const { sync, list, retryAt } = watchlist;
  const pending = phase === "queued" || phase === "importing";
  const sheetTitle = "Change or disconnect Letterboxd?";
  const sheetMessage =
    "Changing your username replaces your imported watchlist with the new account's list. Disconnecting removes the imported list from Readograph.";
  const choices: Choice[] = [
    {
      label: "Change username",
      onPress: () => {
        store.dismissError();
        setInput(username ?? "");
        setEditing(true);
      },
    },
    { label: "Disconnect", destructive: true, onPress: () => void store.disconnect() },
  ];
  const changeOrDisconnect = () =>
    Platform.OS === "ios" ? showIosChoices(sheetTitle, sheetMessage, choices) : setSheetOpen(true);
  return (
    <Section>
      <View style={styles.headingRow}>
        <Heading />
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: !!busy }}
          disabled={!!busy}
          onPress={changeOrDisconnect}
          hitSlop={space.s}
          style={({ pressed }) => [styles.textAction, (pressed || !!busy) && styles.dim]}
        >
          <Text size={2} tone="brass">
            {busy === "disconnect" ? "Disconnecting…" : "Change or disconnect"}
          </Text>
        </Pressable>
      </View>
      <View style={styles.connectedAs}>
        <Text size={2} tone="muted">
          Connected as
        </Text>
        <Text size={4} selectable>
          {username}
        </Text>
      </View>

      {phase === "submitting" ? (
        <Panel title="Starting your import…" dot>
          <Text size={2} tone="muted">
            Asking Letterboxd for your public watchlist.
          </Text>
        </Panel>
      ) : pending ? (
        <Panel title={phase === "queued" ? "Import queued" : "Importing your watchlist"} dot>
          <Text size={2} tone="muted">
            {phase === "importing" && sync?.startedAt
              ? `Started at ${time(sync.startedAt)}. `
              : sync?.requestedAt
                ? `Requested at ${time(sync.requestedAt)}. `
                : ""}
            This updates by itself while Profile is open.
          </Text>
        </Panel>
      ) : phase === "failed" ? (
        <Panel alert title="The last import didn't finish">
          <Text size={2}>
            {sync?.error ?? "The import could not be completed. Please try again later."}
            {list ? ` Your list from ${date(list.fetchedAt)} is still in use.` : ""}
          </Text>
          <RetryLine retryAt={retryAt} />
        </Panel>
      ) : watchlist.dispatchFailed ? (
        <Panel title="Your username is saved">
          <Text size={2}>
            The import could not be started. {watchlist.error || "Please try again later."}
          </Text>
          <RetryLine retryAt={retryAt} />
        </Panel>
      ) : phase === "notImported" ? (
        <Panel title="Not imported yet">
          <Text size={2} tone="muted">
            Choose Refresh to import your public watchlist.
          </Text>
        </Panel>
      ) : null}

      {watchlist.error && !watchlist.dispatchFailed ? (
        <Failure message={watchlist.error} retryAt={phase === "failed" ? null : retryAt} />
      ) : null}
      {list ? <Text tone="muted">Last import: {dateTime(list.fetchedAt)}</Text> : null}
      {phase === "completed" && list?.count === 0 ? (
        <Text size={2} tone="muted">
          Your public watchlist is empty. Add films on Letterboxd, then refresh here.
        </Text>
      ) : null}

      <View style={styles.actions}>
        <View style={styles.action}>
          <AccountButton
            fill
            label={busy === "refresh" ? "Refreshing…" : "Refresh"}
            disabled={!!busy || pending || phase === "submitting" || !!retryAt}
            onPress={() => void store.refresh()}
          />
        </View>
        <View style={styles.action}>
          <AccountButton
            fill
            primary
            label="See my watchlist"
            disabled={!seeMyWatchlist || !list}
            onPress={() => seeMyWatchlist?.(SEE_MY_WATCHLIST)}
          />
        </View>
      </View>
      {retryAt && (phase === "completed" || phase === "notImported") && !watchlist.error ? (
        <Text size={2} tone="muted">
          Readograph imports a watchlist at most once an hour. You can refresh again at{" "}
          {time(retryAt)}.
        </Text>
      ) : null}
      <Text size={2} tone="muted">
        {!seeMyWatchlist
          ? "Filtering Films by your watchlist arrives in a later update."
          : pending && list
            ? "See my watchlist uses your last import until this one finishes."
            : ""}
      </Text>
      <ChoiceSheet
        visible={sheetOpen}
        title={sheetTitle}
        message={sheetMessage}
        choices={choices}
        onClose={() => setSheetOpen(false)}
      />
    </Section>
  );
}

function Section({ children }: { children: ReactNode }) {
  return (
    <View style={styles.section} accessibilityLabel="Letterboxd">
      {children}
    </View>
  );
}
function Heading() {
  return (
    <Text size={5} weight="medium" accessibilityRole="header">
      Letterboxd
    </Text>
  );
}
function Panel({
  title,
  alert = false,
  dot = false,
  children,
}: {
  title: string;
  alert?: boolean;
  dot?: boolean;
  children: ReactNode;
}) {
  return (
    <View
      accessibilityRole={alert ? "alert" : "summary"}
      accessibilityLiveRegion="polite"
      style={[styles.panel, alert && styles.alertPanel]}
    >
      <View style={styles.panelTitle}>
        {dot ? <View style={styles.dot} /> : null}
        <Text weight="medium" tone={alert ? "soldOut" : "fg"} style={styles.flex}>
          {title}
        </Text>
      </View>
      {children}
    </View>
  );
}
function RetryLine({ retryAt }: { retryAt: number | null }) {
  return (
    <Text size={1} tone="muted">
      {retryAt ? `You can try again after ${time(retryAt)}.` : "Choose Refresh to try again."}
    </Text>
  );
}
function Failure({ message, retryAt }: { message: string; retryAt: number | null }) {
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.failure}>
      <Text size={2} tone="soldOut">
        {message}
      </Text>
      {retryAt ? (
        <Text size={1} tone="muted">
          You can try again after {time(retryAt)}.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: space.m,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingTop: space.xl,
  },
  headingRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: space.m,
  },
  textAction: { minHeight: touchTarget, justifyContent: "center", paddingHorizontal: space.xs },
  dim: { opacity: 0.6 },
  connectedAs: { gap: space.xs },
  panel: { gap: space.s, padding: space.l, backgroundColor: colors.panel, borderRadius: radius },
  alertPanel: { borderWidth: 1, borderColor: colors.line },
  panelTitle: { flexDirection: "row", alignItems: "center", gap: space.m },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brass },
  flex: { flexShrink: 1 },
  actions: { flexDirection: "row", gap: space.m },
  action: { flex: 1 },
  failure: { gap: space.xs },
});
