import { AccessibilityInfo, Pressable, StyleSheet, View } from "react-native";
import type { RatingKey } from "@readograph/core/data";
import {
  ratingName,
  setHideWatchlistRatings,
  setTitleMode,
  stepRating,
  TITLE_MODES,
} from "@/display/display";
import { useDisplay } from "@/display/provider";
import { Text } from "@/ui/text";
import { colors, space, touchTarget } from "@/ui/tokens";
import { GroupHeading, Panel, PanelRow, SwitchRow } from "./controls";

/**
 * Settings → Display (plan 05A): the title choice, the rating order with up and down buttons,
 * and Hide ratings in My watchlist. The choices apply at once on every tab and last until the
 * app restarts.
 */
export function DisplaySection() {
  const { display, setDisplay } = useDisplay();
  const order = display.ratingOrder;
  const move = (key: RatingKey, step: -1 | 1) => {
    const position = order.indexOf(key) + step;
    setDisplay((current) => stepRating(current, key, step));
    AccessibilityInfo.announceForAccessibility(
      `${ratingName(key)} is rating ${position + 1} of ${order.length}.`,
    );
  };
  return (
    <View style={styles.group}>
      <GroupHeading>Display</GroupHeading>
      <View accessibilityRole="radiogroup" accessibilityLabel="Film titles">
        <Panel>
          {TITLE_MODES.map((mode, index) => {
            const selected = display.titleMode === mode.value;
            return (
              <PanelRow key={mode.value} first={index === 0}>
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  onPress={() => setDisplay((current) => setTitleMode(current, mode.value))}
                  style={({ pressed }) => [styles.choice, pressed && styles.pressed]}
                >
                  <View style={[styles.radio, selected && styles.radioOn]}>
                    {selected ? <View style={styles.radioDot} /> : null}
                  </View>
                  <Text style={styles.flex}>{mode.label}</Text>
                </Pressable>
              </PanelRow>
            );
          })}
        </Panel>
      </View>
      <Panel>
        <Text size={1} tone="muted" style={styles.panelLabel}>
          Rating order
        </Text>
        {order.map((key, index) => (
          <PanelRow key={key} first={index === 0}>
            <View style={styles.ratingRow}>
              <Text style={styles.flex}>{ratingName(key)}</Text>
              <MoveButton
                label={`Move ${ratingName(key)} up`}
                symbol="↑"
                disabled={index === 0}
                onPress={() => move(key, -1)}
              />
              <MoveButton
                label={`Move ${ratingName(key)} down`}
                symbol="↓"
                disabled={index === order.length - 1}
                onPress={() => move(key, 1)}
              />
            </View>
          </PanelRow>
        ))}
      </Panel>
      <SwitchRow
        label="Hide ratings in My watchlist"
        value={!!display.hideWatchlistRatings}
        onChange={(hide) => setDisplay((current) => setHideWatchlistRatings(current, hide))}
      />
      <Text size={1} tone="muted">
        These display choices go back to the defaults when the app restarts.
      </Text>
    </View>
  );
}

function MoveButton({
  label,
  symbol,
  disabled,
  onPress,
}: {
  label: string;
  symbol: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.move, disabled && styles.disabled, pressed && styles.pressed]}
    >
      <Text tone="muted" accessibilityElementsHidden importantForAccessibility="no">
        {symbol}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.m },
  flex: { flex: 1 },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.m,
    minHeight: touchTarget,
    paddingVertical: space.s,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.muted,
    alignItems: "center",
    justifyContent: "center",
  },
  radioOn: { borderColor: colors.brass },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.brass },
  panelLabel: { paddingHorizontal: space.m, paddingTop: space.m },
  ratingRow: { flexDirection: "row", alignItems: "center", minHeight: touchTarget },
  move: {
    width: touchTarget,
    minHeight: touchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  disabled: { opacity: 0.35 },
  pressed: { opacity: 0.75 },
});
