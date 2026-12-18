import { Pressable, StyleSheet, View, type TextInputProps } from "react-native";
import { SheetTextInput } from "@/ui/sheet-components";
import { Text } from "@/ui/text";
import { colors, fonts, radius, space, textSize, touchTarget } from "@/ui/tokens";
import { useSession } from "@/session/provider";

export function AccountInput({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={styles.field}>
      <Text>{label}</Text>
      <SheetTextInput
        {...props}
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        style={styles.input}
      />
    </View>
  );
}

export function AccountButton({
  label,
  onPress,
  disabled,
  primary = false,
  fill = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  /** Fill the parent's height, so buttons side by side match when one label wraps. */
  fill?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        fill && styles.fill,
        primary && styles.primary,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <Text tone={primary ? "onRed" : "fg"} style={styles.label}>
        {label}
      </Text>
    </Pressable>
  );
}

export function AccountFeedback() {
  const { error, notice, retryAt } = useSession();
  if (!error && !notice) return null;
  return (
    <View
      accessibilityRole={error ? "alert" : "summary"}
      accessibilityLiveRegion="polite"
      style={styles.feedback}
    >
      <Text tone={error ? "soldOut" : "brass"}>{error || notice}</Text>
      {retryAt ? (
        <Text size={2} tone="muted">
          Try again after{" "}
          {new Date(retryAt * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.s },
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
  button: {
    minHeight: touchTarget,
    borderRadius: radius,
    paddingHorizontal: space.l,
    paddingVertical: space.m,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.line,
  },
  label: { textAlign: "center" },
  fill: { flex: 1 },
  primary: { backgroundColor: colors.red, borderColor: colors.red },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.75 },
  feedback: { gap: space.s, padding: space.l, backgroundColor: colors.panel, borderRadius: radius },
});
