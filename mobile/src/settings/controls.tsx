import type { ReactNode } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";
import { Text } from "@/ui/text";
import { colors, radius, space, touchTarget } from "@/ui/tokens";

/**
 * The building blocks of Account → Settings (board "05 · Settings"): a group heading in small
 * capitals, a panel of rows separated by the row rule, and switch and link rows that keep the
 * 48-point touch target and grow with the system text size.
 */

export function GroupHeading({ children }: { children: string }) {
  return (
    <Text size={1} tone="muted" accessibilityRole="header" style={styles.heading}>
      {children.toUpperCase()}
    </Text>
  );
}

export function Panel({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <View style={styles.panel} accessibilityLabel={label}>
      {children}
    </View>
  );
}

/** A row inside a Panel; every row after the first draws the rule above itself. */
export function PanelRow({ first, children }: { first?: boolean; children: ReactNode }) {
  return <View style={[styles.row, !first && styles.rule]}>{children}</View>;
}

export function SwitchRow({
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={[styles.switchRow, disabled && styles.disabled]}>
      <View style={styles.switchText}>
        <Text>{label}</Text>
        {hint ? (
          <Text size={2} tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      <Switch
        style={styles.switchTarget}
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        accessibilityLabel={label}
        accessibilityHint={hint}
        trackColor={{ false: colors.shade, true: colors.red }}
        thumbColor={colors.fg}
        ios_backgroundColor={colors.shade}
      />
    </View>
  );
}

/** A row that opens a website page in the in-app browser: "Privacy ↗". */
export function LinkRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityHint="Opens the Readograph website"
      onPress={onPress}
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}
    >
      <Text style={styles.linkText}>{label}</Text>
      <Text tone="muted" accessibilityElementsHidden importantForAccessibility="no">
        ↗
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  heading: { letterSpacing: 0.84, marginTop: space.s },
  panel: { backgroundColor: colors.panel, borderRadius: radius },
  row: { minHeight: touchTarget, paddingHorizontal: space.m, justifyContent: "center" },
  rule: { borderTopWidth: 1, borderTopColor: colors.rowLine },
  switchRow: { flexDirection: "row", alignItems: "center", gap: space.m, minHeight: touchTarget },
  switchText: { flex: 1, gap: 2 },
  disabled: { opacity: 0.5 },
  switchTarget: { minWidth: touchTarget, minHeight: touchTarget },
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.m,
    minHeight: touchTarget,
  },
  linkText: { flex: 1 },
  pressed: { opacity: 0.75 },
});
