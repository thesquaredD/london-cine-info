import { Pressable, ScrollView, StyleSheet } from "react-native";
import { Text } from "./text";
import { colors, space, touchTarget } from "./tokens";

/** Page sections sit directly below the native title, with the existing brass underline. */
export function SectionTabs<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      accessibilityLabel={label}
      style={styles.bar}
      contentContainerStyle={styles.row}
    >
      {options.map((option) => (
        <Pressable
          key={option.value}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === option.value }}
          onPress={() => onChange(option.value)}
          style={[styles.item, value === option.value && styles.selected]}
        >
          <Text tone={value === option.value ? "fg" : "muted"}>{option.label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexGrow: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.rowLine,
  },
  row: { gap: space.xl, paddingHorizontal: space.l },
  item: {
    minHeight: touchTarget,
    justifyContent: "center",
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  selected: { borderBottomColor: colors.brass },
});
