import { StyleSheet, View } from "react-native";
import { consent } from "@/analytics/instance";
import { useConsent } from "@/analytics/provider";
import { Text } from "@/ui/text";
import { space } from "@/ui/tokens";
import { GroupHeading, SwitchRow } from "./controls";

/**
 * Settings → Privacy (plan 05C): the explicit usage-analytics choice for this phone. Off until
 * the reader turns it on; independent of the account and of the display settings.
 */
export function PrivacySection() {
  const state = useConsent();
  return (
    <View style={styles.group}>
      <GroupHeading>Privacy</GroupHeading>
      <SwitchRow
        label="Share usage analytics"
        hint={
          state.enabled
            ? "On for this phone. Turn it off at any time."
            : "Off until you turn it on."
        }
        value={state.enabled}
        disabled={!state.hydrated || state.saving}
        onChange={(enabled) => void consent.setEnabled(enabled)}
      />
      <Text size={2} tone="muted">
        When on, the app sends anonymous usage events, such as opening a film or a booking link, to
        help improve Readograph. It never sends your email, usernames, watchlist, saved screenings
        or location.
      </Text>
      {state.failure === "write" ? (
        <Text tone="soldOut" accessibilityRole="alert">
          This phone could not save your choice, so analytics stays off. Try again.
        </Text>
      ) : state.failure === "read" ? (
        <Text size={2} accessibilityRole="summary">
          This phone could not read your earlier choice, so analytics is off.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ group: { gap: space.m } });
