import { SymbolView, type AndroidSymbol, type SFSymbol } from "expo-symbols";
import { Platform, useWindowDimensions } from "react-native";
import { colors } from "./tokens";

/**
 * Line icons from the platform's own sets: SF Symbols on iOS, Material Symbols on Android
 * (expo-symbols, already used by the tabs). The website draws its own SVG line icons; the app
 * uses the system's so they sit at the system's weight. Icons are decorative: the control next
 * to them carries the label.
 */
const ICONS = {
  filters: { ios: "slider.horizontal.3", android: "tune" },
  day: { ios: "calendar", android: "calendar_today" },
  time: { ios: "clock", android: "schedule" },
  venue: { ios: "film", android: "theaters" },
  borough: { ios: "mappin.and.ellipse", android: "location_on" },
  membership: { ios: "creditcard", android: "card_membership" },
  genre: { ios: "tag", android: "sell" },
  format: { ios: "film.stack", android: "movie" },
  language: { ios: "globe", android: "language" },
  year: { ios: "hourglass", android: "hourglass_empty" },
  accessibility: { ios: "accessibility", android: "accessibility" },
  nearby: { ios: "location", android: "near_me" },
  list: { ios: "list.bullet", android: "view_list" },
  posters: { ios: "square.grid.3x3", android: "grid_view" },
  close: { ios: "xmark", android: "close" },
  sort: { ios: "arrow.up.arrow.down", android: "swap_vert" },
  check: { ios: "checkmark", android: "check" },
  save: { ios: "bookmark", android: "bookmark" },
  saved: { ios: "bookmark.fill", android: "bookmark_added" },
  more: { ios: "ellipsis", android: "more_horiz" },
  addPerson: { ios: "person.badge.plus", android: "person_add" },
  chevron: { ios: "chevron.right", android: "chevron_right" },
} as const satisfies Record<string, { ios: SFSymbol; android: AndroidSymbol }>;

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = 20,
  color = colors.fg,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  const { fontScale } = useWindowDimensions();
  // Android SymbolView draws a font glyph in a fixed box; keep that box large enough
  // for system text scaling so the decorative symbol is not clipped. iOS uses SF Symbols.
  const box = size * (Platform.OS === "android" ? fontScale : 1);
  return (
    <SymbolView
      name={ICONS[name]}
      size={size}
      tintColor={color}
      weight="regular"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: box, height: box }}
    />
  );
}
