import { SheetTextInput } from "@/ui/sheet-components";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/ui/text";
import { colors, fonts, radius, space, textSize, touchTarget } from "@/ui/tokens";

/**
 * The search field under the collection switcher, as in mock-up 1, with the icon-only Filters
 * button beside it; the Filters sheet reuses it with its own placeholder. Typing updates the list after a short pause so a 1,500-film
 * catalogue is not re-filtered on every keystroke.
 */
export function SearchField({
  value,
  onChange,
  placeholder = "What do you want to see?",
  accessibilityLabel = "Search films, original titles and directors",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  accessibilityLabel?: string;
}) {
  const [text, setText] = useState(value);
  // The value this field last sent. Its echo must not overwrite characters typed since then
  // (a slow re-render could otherwise drop "io" from "rio"); other changes, such as Clear all,
  // replace the text.
  const sent = useRef(value);
  useEffect(() => {
    if (value !== sent.current) {
      sent.current = value;
      setText(value);
    }
  }, [value]);
  useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => {
      sent.current = text;
      onChange(text);
    }, 150);
    return () => clearTimeout(timer);
  }, [text, value, onChange]);
  return (
    <View style={styles.field}>
      <Text tone="muted" accessibilityElementsHidden importantForAccessibility="no">
        ⌕
      </Text>
      <SheetTextInput
        value={text}
        onChangeText={setText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        accessibilityLabel={accessibilityLabel}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
        selectionColor={colors.brass}
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space.s,
    minHeight: touchTarget,
    paddingHorizontal: 14,
    borderRadius: radius,
    backgroundColor: colors.shade,
  },
  input: {
    flex: 1,
    minWidth: 0,
    paddingVertical: space.s,
    minHeight: touchTarget,
    color: colors.fg,
    fontFamily: fonts.regular,
    fontSize: textSize[3],
  },
});
