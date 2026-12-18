import { Pressable, StyleSheet, View } from "react-native";
import { router } from "expo-router";
import { screeningKey, type CalendarInput } from "@readograph/core/calendar";
import { useSession } from "@/session/provider";
import { Icon } from "@/ui/icon";
import { Text } from "@/ui/text";
import { colors, radius, space, touchTarget } from "@/ui/tokens";
import { useCalendar, useCalendarStore } from "./provider";
import { findSaved } from "./store";

/**
 * Save / Saved under a screening (board "04 · Save / Add to calendar"). Saving is a plan to
 * attend, not a booking, and it never opens the booking link or the film row.
 *
 * - Signed out, Save opens the sign-in modal. Nothing is queued: after signing in (or
 *   cancelling) the reader is back on this screen and taps Save again.
 * - Signed in, Save posts the screening; Saved removes it. Memory changes only after the
 *   service confirms. A failure keeps the previous state and says so; tapping again retries.
 * - A screening that has started cannot be saved; a saved one can still be removed.
 */
export function ScreeningActions({
  input,
  description,
  now,
}: {
  /** Null when the catalogue row cannot make a valid saved screening. */
  input: CalendarInput | null;
  /** "Harakiri at Prince Charles Cinema 16:35", for the accessible labels. */
  description: string;
  now: number;
}) {
  const { user, loading: sessionLoading } = useSession();
  const calendar = useCalendar();
  const store = useCalendarStore();
  const key = input ? screeningKey(input) : null;
  const saved = input ? findSaved(calendar, input) : undefined;
  const pending = key ? calendar.pending[key] : undefined;
  const failure = key ? calendar.failures[key] : undefined;
  const started = !input || input.start <= now;
  const signedIn = !!user;

  const label =
    pending === "save" ? "Saving…" : pending === "remove" ? "Removing…" : saved ? "Saved" : "Save";
  const disabled =
    !!pending ||
    !input ||
    (!saved && started) ||
    // Signed in, the saved state is unknown until the first read; Save waits for it.
    (signedIn && calendar.screenings === null && calendar.loading) ||
    (!signedIn && sessionLoading);

  const press = () => {
    if (!input || pending) return;
    if (!signedIn) {
      router.push("/sign-in");
      return;
    }
    if (saved) void store.remove(saved);
    else void store.save(input);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Pressable
          onPress={press}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityState={{ disabled, selected: !!saved }}
          accessibilityLabel={
            saved
              ? `Saved: ${description}. Remove from saved screenings`
              : `Save ${description} to your saved screenings`
          }
          style={({ pressed }) => [
            styles.button,
            saved && styles.saved,
            disabled && styles.disabled,
            pressed && styles.pressed,
          ]}
        >
          <Icon
            name={saved ? "saved" : "save"}
            size={18}
            color={saved ? colors.brass : colors.fg}
          />
          <Text tone={saved ? "brass" : "fg"}>{label}</Text>
        </Pressable>
      </View>
      {failure ? (
        <Text size={2} tone="soldOut" accessibilityRole="alert" accessibilityLiveRegion="polite">
          {failure.message}{" "}
          {failure.action === "remove" ? "Tap Saved to try again." : "Tap Save to try again."}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s },
  row: { flexDirection: "row", gap: space.s },
  button: {
    flex: 1,
    flexDirection: "row",
    gap: space.s,
    minHeight: touchTarget,
    paddingHorizontal: space.m,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.line,
  },
  saved: { borderColor: colors.brass },
  disabled: { opacity: 0.5 },
  pressed: { backgroundColor: colors.shade },
});
