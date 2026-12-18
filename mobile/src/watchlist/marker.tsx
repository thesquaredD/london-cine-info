import { StyleSheet, View } from "react-native";
import { colors } from "@/ui/tokens";

/** Spoken after a film's own label wherever the ribbon is drawn. */
export const ON_WATCHLIST = "On your watchlist";

/**
 * The watchlist marker (board "03 · Watchlist markers"): a small brass ribbon hanging from the
 * poster's top corner, in List and Posters. Decorative for screen readers; the row or poster
 * that draws it adds `ON_WATCHLIST` to its own label. Drawn with a border notch, so it needs no
 * image or SVG and scales with the poster, not with the system text size.
 */
export function WatchlistRibbon({ size = "row" }: { size?: "row" | "poster" }) {
  const box = RIBBON[size];
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.ribbon, box.place]}
    >
      <View
        style={{
          width: 0,
          height: box.height,
          borderLeftWidth: box.width / 2,
          borderRightWidth: box.width / 2,
          borderBottomWidth: box.notch,
          borderLeftColor: colors.brass,
          borderRightColor: colors.brass,
          borderBottomColor: "transparent",
        }}
      />
    </View>
  );
}

const RIBBON = {
  // Over the 48×72 thumbnail's top-right corner, as drawn on the board.
  row: { width: 12, height: 16, notch: 5, place: { top: -2, right: -4 } },
  // Inside the grid poster's top-right corner, where the poster itself clips nothing.
  poster: { width: 14, height: 20, notch: 6, place: { top: 0, right: 8 } },
} as const;

const styles = StyleSheet.create({
  ribbon: { position: "absolute" },
});
