import { useCallback, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { AccountButton } from "@/account/controls";
import { useSession } from "@/session/provider";
import { ChoiceSheet, showIosChoices, type Choice } from "@/ui/choice-sheet";
import { Text } from "@/ui/text";
import { colors, radius, space, touchTarget } from "@/ui/tokens";
import { GroupHeading, SwitchRow } from "./controls";
import { useEmailSettings, useEmailStore } from "./email-provider";
import { shownValues, SUGGESTED_WEEKDAY, WEEKDAYS } from "./email-store";

const SHEET_TITLE = "Watchlist email";
const SHEET_MESSAGE =
  "A weekly email listing films from your watchlist that are showing in London.";

/** Opens Account → Profile, where the Letterboxd and Readograph usernames are set. */
const openProfile = () => router.setParams({ section: "profile", at: String(Date.now()) });

/**
 * Settings → Weekly email (plan 05B): the watchlist email day and the friends option, the same
 * account values the website's Emails section edits. Choices stay unsaved until Save.
 */
export function EmailSection() {
  const { user } = useSession();
  const store = useEmailStore();
  const email = useEmailSettings();
  const [sheetOpen, setSheetOpen] = useState(false);
  const signedIn = !!user;

  // Settings focus reads again: the website may have changed these since the last read.
  useFocusEffect(
    useCallback(() => {
      if (signedIn) void store.reload();
    }, [store, signedIn]),
  );

  if (!signedIn)
    return (
      <View style={styles.group}>
        <GroupHeading>Weekly email</GroupHeading>
        <Text tone="muted">
          Sign in to choose weekly emails. They stay off until you turn them on.
        </Text>
        <View style={styles.start}>
          <AccountButton label="Sign in" onPress={() => router.push("/sign-in")} />
        </View>
      </View>
    );

  const { server, draft } = email;
  if (!server)
    return (
      <View style={styles.group}>
        <GroupHeading>Weekly email</GroupHeading>
        {email.readError ? (
          <>
            <Text>Your email settings could not be loaded.</Text>
            <Text size={2} tone="muted">
              {email.readError}
            </Text>
            <View style={styles.start}>
              <AccountButton label="Try again" onPress={() => void store.reload()} />
            </View>
          </>
        ) : (
          <Text tone="muted">Loading your email settings…</Text>
        )}
      </View>
    );

  const shown = shownValues(server, draft);
  const dirty = Object.keys(draft).length > 0;
  const dayLabel = shown.digestWeekday === null ? "Off" : WEEKDAYS[shown.digestWeekday]!;
  const choose = (digestWeekday: number | null) => store.change({ digestWeekday });
  const choices: Choice[] = [
    { label: shown.digestWeekday === null ? "Off (current)" : "Off", onPress: () => choose(null) },
    ...WEEKDAYS.map((name, index) => ({
      label:
        index === shown.digestWeekday
          ? `${name} (current)`
          : shown.digestWeekday === null && index === SUGGESTED_WEEKDAY
            ? `${name} (suggested)`
            : name,
      onPress: () => choose(index),
    })),
  ];
  const openSheet = () =>
    Platform.OS === "ios"
      ? showIosChoices(SHEET_TITLE, SHEET_MESSAGE, choices)
      : setSheetOpen(true);

  return (
    <View style={styles.group}>
      <GroupHeading>Weekly email</GroupHeading>
      <View style={styles.dayRow}>
        <Text style={styles.flex}>Watchlist screenings</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Watchlist screenings email: ${dayLabel}`}
          accessibilityHint="Chooses the day, or Off"
          accessibilityState={{ disabled: !server.letterboxd || email.saving }}
          disabled={!server.letterboxd || email.saving}
          onPress={openSheet}
          style={({ pressed }) => [
            styles.chip,
            !server.letterboxd && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          <Text size={2}>{dayLabel} ▾</Text>
        </Pressable>
      </View>
      {server.letterboxd ? null : <Setup text="This email needs your Letterboxd watchlist." />}
      <SwitchRow
        label="Films in common with friends"
        hint="Added to your weekly watchlist email."
        // Without a Readograph username the option does nothing, so it shows as off.
        value={!!server.appUsername && shown.friendsDigest}
        disabled={!server.appUsername || email.saving}
        onChange={(friendsDigest) => store.change({ friendsDigest })}
      />
      {server.appUsername ? null : <Setup text="This needs a Readograph username." />}

      {email.readError ? (
        <View style={styles.banner} accessibilityRole="summary">
          <Text size={2}>Showing the settings from the last time they loaded.</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void store.reload()}
            style={({ pressed }) => [styles.inline, pressed && styles.pressed]}
          >
            <Text size={2} tone="brass">
              Try again
            </Text>
          </Pressable>
        </View>
      ) : null}
      <View accessibilityLiveRegion="polite" style={styles.status}>
        {email.saveError ? (
          <Text tone="soldOut" accessibilityRole="alert">
            {email.saveError}
          </Text>
        ) : email.notice ? (
          <Text accessibilityRole="summary">{email.notice}</Text>
        ) : (
          <Text size={2} tone="muted">
            {email.saving
              ? "Saving…"
              : dirty
                ? "Unsaved changes"
                : email.saved
                  ? "Email settings saved."
                  : "Email settings are up to date"}
          </Text>
        )}
      </View>
      <View style={styles.actions}>
        <AccountButton
          primary
          fill
          label={email.saving ? "Saving…" : "Save email settings"}
          disabled={!dirty || email.saving}
          onPress={() => void store.save()}
        />
        {dirty && !email.saving ? (
          <AccountButton fill label="Discard" onPress={() => store.discard()} />
        ) : null}
      </View>
      <Text size={1} tone="muted">
        Sent to {user.email}. Every email has an unsubscribe link. You can also change these on the
        website.
      </Text>
      <ChoiceSheet
        visible={sheetOpen}
        title={SHEET_TITLE}
        message={SHEET_MESSAGE}
        choices={choices}
        onClose={() => setSheetOpen(false)}
      />
    </View>
  );
}

function Setup({ text }: { text: string }) {
  return (
    <View style={styles.setup}>
      <Text size={2} tone="muted" style={styles.flex}>
        {text}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Opens Account, Profile"
        onPress={openProfile}
        style={({ pressed }) => [styles.inline, pressed && styles.pressed]}
      >
        <Text size={2} tone="brass">
          Set up in Profile
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.m },
  flex: { flex: 1 },
  start: { alignItems: "flex-start" },
  dayRow: { flexDirection: "row", alignItems: "center", gap: space.m, minHeight: touchTarget },
  chip: {
    minHeight: touchTarget,
    justifyContent: "center",
    paddingHorizontal: space.l,
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.line,
  },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.75 },
  setup: { flexDirection: "row", alignItems: "center", gap: space.m, flexWrap: "wrap" },
  inline: { minHeight: touchTarget, justifyContent: "center" },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: space.m,
    paddingHorizontal: space.m,
    backgroundColor: colors.panel,
    borderRadius: radius,
  },
  status: { minHeight: 20 },
  actions: { flexDirection: "row", gap: space.m },
});
