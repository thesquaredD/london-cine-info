import { ActionSheetIOS, Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/ui/text";
import { colors, radius, space, touchTarget } from "@/ui/tokens";

export type Choice = { label: string; destructive?: boolean; onPress: () => void };

/** Options for a short list of actions; iOS shows them with the native action sheet. */
export function showIosChoices(title: string, message: string, choices: Choice[]) {
  const options = [...choices.map((choice) => choice.label), "Cancel"];
  const destructive = choices.findIndex((choice) => choice.destructive);
  ActionSheetIOS.showActionSheetWithOptions(
    {
      title,
      message,
      options,
      cancelButtonIndex: options.length - 1,
      destructiveButtonIndex: destructive >= 0 ? destructive : undefined,
    },
    (index) => choices[index]?.onPress(),
  );
}

/**
 * Android's counterpart to the iOS action sheet: a bottom sheet with a title, a short message,
 * one row per action and Cancel. Render it always; `visible` opens it. On iOS it renders
 * nothing, so call `showIosChoices` there instead.
 */
export function ChoiceSheet({
  visible,
  title,
  message,
  choices,
  onClose,
}: {
  visible: boolean;
  title: string;
  message: string;
  choices: Choice[];
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  if (Platform.OS === "ios") return null;
  const row = (label: string, onPress: () => void, tone: "fg" | "soldOut" | "muted") => (
    <Pressable
      key={label}
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.option, pressed && styles.pressed]}
    >
      <Text tone={tone}>{label}</Text>
    </Pressable>
  );
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View
        style={[styles.sheet, { paddingBottom: insets.bottom + space.m }]}
        accessibilityViewIsModal
      >
        <Text size={4} weight="medium" accessibilityRole="header">
          {title}
        </Text>
        <Text size={2} tone="muted" style={styles.message}>
          {message}
        </Text>
        {choices.map((choice) =>
          row(
            choice.label,
            () => {
              onClose();
              choice.onPress();
            },
            choice.destructive ? "soldOut" : "fg",
          ),
        )}
        {row("Cancel", onClose, "muted")}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)" },
  sheet: {
    backgroundColor: colors.panel,
    borderTopLeftRadius: radius * 3,
    borderTopRightRadius: radius * 3,
    paddingTop: space.l,
    paddingHorizontal: space.l,
  },
  message: { marginTop: space.xs, marginBottom: space.s },
  option: {
    minHeight: touchTarget + 4,
    justifyContent: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.rowLine,
  },
  pressed: { backgroundColor: colors.shade },
});
