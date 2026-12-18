import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon } from "@/ui/icon";
import { Text } from "@/ui/text";
import { colors, radius, space, touchTarget } from "@/ui/tokens";
import type { FriendsState } from "./store";

/** The initial-letter avatar on the Friends boards. */
export function Avatar({
  name,
  dim = false,
  large = false,
}: {
  name: string;
  dim?: boolean;
  large?: boolean;
}) {
  return (
    <View style={[styles.avatar, large && styles.large, dim && styles.dim]} accessible={false}>
      <Text size={large ? 6 : 4} weight="medium" tone="brass" importantForAccessibility="no">
        {(name[0] ?? "?").toUpperCase()}
      </Text>
    </View>
  );
}

/** A capitalised group label: "YOUR FRIENDS · 4", "RECEIVED · 2". */
export function GroupLabel({ children }: { children: string }) {
  return (
    <Text size={1} tone="muted" accessibilityRole="header" style={styles.label}>
      {children.toUpperCase()}
    </Text>
  );
}

/** A full-width row that opens something: avatar, two lines and a chevron. */
export function PersonRow({
  name,
  detail,
  onPress,
  label,
  right,
}: {
  name: string;
  detail?: string;
  onPress: () => void;
  label: string;
  right?: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Avatar name={name} />
      <View style={styles.rowText}>
        <Text size={4}>{name}</Text>
        {detail ? (
          <Text size={2} tone="muted">
            {detail}
          </Text>
        ) : null}
      </View>
      {right}
      <Icon name="chevron" color={colors.muted} />
    </Pressable>
  );
}

/** The result of the last friend action: neutral for a success, the alert colour for a failure. */
export function FriendsFeedback({
  state,
  onReload,
}: {
  state: FriendsState;
  onReload?: () => void;
}) {
  const { actionError, notice, retryAt, changed } = state;
  if (!actionError && !notice) return null;
  return (
    <View
      accessibilityRole={actionError ? "alert" : "summary"}
      accessibilityLiveRegion="polite"
      style={styles.feedback}
    >
      <Text tone={actionError ? "soldOut" : "fg"}>{actionError || notice}</Text>
      {actionError && retryAt ? (
        <Text size={2} tone="muted">
          The service limits how many friend changes can be made in an hour. Try again after{" "}
          {new Date(retryAt * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.
        </Text>
      ) : null}
      {actionError && changed && onReload ? (
        <Pressable
          accessibilityRole="button"
          onPress={onReload}
          style={({ pressed }) => [styles.inline, pressed && styles.pressed]}
        >
          <Text tone="brass">Reload friends</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** A small action button in a request row (Accept, Decline, Cancel). */
export function RowButton({
  label,
  accessibilityLabel,
  onPress,
  primary = false,
  disabled = false,
}: {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary && styles.primary,
        disabled && styles.disabled,
        pressed && styles.pressedButton,
      ]}
    >
      <Text tone={primary ? "onRed" : "fg"}>{label}</Text>
    </Pressable>
  );
}

export const friendStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: space.xxxl * 2 },
  padded: { paddingHorizontal: space.l, paddingTop: space.l, gap: space.m },
});

const styles = StyleSheet.create({
  avatar: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: touchTarget / 2,
    backgroundColor: colors.shade,
    alignItems: "center",
    justifyContent: "center",
  },
  large: { width: 64, height: 64, borderRadius: 32 },
  dim: { opacity: 0.5 },
  label: {
    letterSpacing: 1.1,
    paddingHorizontal: space.l,
    paddingTop: space.xl,
    paddingBottom: space.s,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.m,
    minHeight: 72,
    paddingHorizontal: space.l,
    paddingVertical: space.m,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.rowLine,
  },
  rowText: { flex: 1, gap: 2 },
  pressed: { backgroundColor: colors.shade },
  feedback: {
    gap: space.s,
    margin: space.l,
    marginBottom: 0,
    padding: space.l,
    backgroundColor: colors.panel,
    borderRadius: radius,
  },
  inline: { minHeight: touchTarget, justifyContent: "center", alignSelf: "flex-start" },
  button: {
    minHeight: touchTarget,
    minWidth: touchTarget * 2,
    paddingHorizontal: space.l,
    borderRadius: radius,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
  },
  primary: { backgroundColor: colors.red, borderColor: colors.red },
  disabled: { opacity: 0.5 },
  pressedButton: { opacity: 0.75 },
});
