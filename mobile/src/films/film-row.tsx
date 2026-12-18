import { memo } from "react";
import { StyleSheet, View } from "react-native";
import type { TitleMode } from "@readograph/core/display";
import type { Film } from "@readograph/core/data";
import type { Href } from "expo-router";
import { LinkPressable } from "@/ui/link-pressable";
import { Poster } from "@/ui/poster";
import { Text } from "@/ui/text";
import { colors, space, thumbnail } from "@/ui/tokens";
import { ON_WATCHLIST, WatchlistRibbon } from "@/watchlist/marker";
import { titleLines } from "@/display/display";
import { DetailLink, ZoomSource } from "./detail-link";
import type { NextScreening } from "./present";

/** One row's height: 14 + 72 (thumbnail) + 14, the mock-up's 100-point rows. */
export const ROW_HEIGHT = 100;

export type FilmRowProps = {
  film: Film;
  titleMode: TitleMode;
  director: string;
  next: NextScreening | null;
  /** Null while ratings are hidden (Hide ratings in My watchlist): no text, no label. */
  rating: { short: string; value: string } | null;
  /** Radar's line under the title: "Only 2 screenings listed · 14 November 2026". */
  note?: string;
  href: Href;
  canOpen?: () => boolean;
  /** The morph overlay draws the row's text without its poster. */
  posterHidden?: boolean;
  /** On the reader's own watchlist: the brass ribbon on the thumbnail. */
  marked?: boolean;
};

/**
 * A Films list row (mock-up 1): the 48×72 poster thumbnail, then the website's two-line
 * layout: title and original title, director and year, the next screening, and the rating at
 * the right edge.
 *
 * The List ⇄ Posters morph places its overlay poster on the thumbnail: a `Poster` with the
 * film ID as its `recyclingKey`, the component the grid renders, at a fixed 16-point left inset
 * and 14 points from the row's top (`rowThumbnailRect` in morph.ts).
 */
export const FilmRow = memo(function FilmRow({
  film,
  titleMode,
  director,
  next,
  rating,
  note,
  href,
  canOpen,
  posterHidden,
  marked,
}: FilmRowProps) {
  const { title, original } = titleLines(film, titleMode);
  const label = [
    title,
    original,
    marked ? ON_WATCHLIST : null,
    director,
    note,
    next ? `Next: ${next.when}, ${next.where}` : null,
    rating ? `${rating.short} ${rating.value}` : null,
  ]
    .filter(Boolean)
    .join(". ");
  const body = (
    <LinkPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Opens the film's screenings"
      disabled={posterHidden}
      style={styles.row}
      pressedStyle={styles.pressed}
    >
      <View style={thumbnail}>
        {posterHidden ? null : (
          <ZoomSource>
            <Poster film={film} width={thumbnail.width} height={thumbnail.height} />
          </ZoomSource>
        )}
        {marked && !posterHidden ? <WatchlistRibbon /> : null}
      </View>
      <View style={styles.text}>
        <Text size={5} numberOfLines={2}>
          {title}
        </Text>
        {original ? (
          <Text tone="muted" numberOfLines={1}>
            {original}
          </Text>
        ) : null}
        {director ? (
          <Text tone="muted" numberOfLines={1} style={styles.director}>
            {director}
          </Text>
        ) : null}
        {note ? (
          <Text size={2} tone="brass" numberOfLines={2} style={styles.next}>
            {note}
          </Text>
        ) : null}
        {next ? (
          <Text size={2} numberOfLines={1} style={styles.next}>
            <Text size={2} weight="medium" tone="brass">
              {next.when}
            </Text>{" "}
            {next.where}
          </Text>
        ) : null}
      </View>
      {rating ? (
        <Text tone="muted" style={styles.rating}>
          {rating.short} <Text weight="medium">{rating.value}</Text>
        </Text>
      ) : null}
    </LinkPressable>
  );
  return posterHidden ? (
    body
  ) : (
    <DetailLink href={href} canOpen={canOpen}>
      {body}
    </DetailLink>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: space.m,
    minHeight: ROW_HEIGHT,
    paddingVertical: 14,
    paddingHorizontal: space.l,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.rowLine,
  },
  pressed: { backgroundColor: colors.panel },
  text: { flex: 1, minWidth: 0 },
  director: { marginTop: 2 },
  next: { marginTop: space.xs },
  rating: { flexShrink: 0 },
});
