import type { ViewState } from "@readograph/core/catalogue";
import type { Catalogue } from "@readograph/core/catalogue-loader";
import type { Film } from "@readograph/core/data";
import { EVENT_TYPES } from "@readograph/core/data/event-rules";
import {
  eventResults,
  filmResults,
  radarIndex,
  radarResults,
  type ScopeKind,
} from "../filters/results";
import { initialView } from "../films/view-store";

export const DISCOVERY_SECTIONS = [
  { value: "browse", label: "Browse" },
  { value: "events", label: "Events" },
  { value: "radar", label: "Radar" },
] as const;
export type DiscoverySection = (typeof DISCOVERY_SECTIONS)[number]["value"];
export type DiscoveryCategory = {
  id: string;
  title: string;
  description: string;
  section: DiscoverySection;
  kind: ScopeKind;
  path: string;
  fixed?: Partial<ViewState>;
};

export const DISCOVERY_CATEGORIES: readonly DiscoveryCategory[] = [
  {
    id: "new",
    title: "New releases",
    description: "Recent releases screening in London",
    section: "browse",
    kind: "films",
    path: "/new",
  },
  {
    id: "classics",
    title: "Classics",
    description: "Films released five or more years ago",
    section: "browse",
    kind: "films",
    path: "/classics",
  },
  {
    id: "retrospectives",
    title: "Retrospectives",
    description: "Explore films grouped by director",
    section: "browse",
    kind: "films",
    path: "/retrospectives",
  },
  {
    id: "calendar",
    title: "Release calendar",
    description: "Films grouped by their original release date",
    section: "browse",
    kind: "films",
    path: "/calendar",
  },
  {
    id: "events",
    title: "All events",
    description: "All listed cinema events",
    section: "events",
    kind: "events",
    path: "/events",
    fixed: { eventType: "" },
  },
  ...EVENT_TYPES.map((type) => ({
    id: `events-${type.id}`,
    title: type.label,
    description: {
      qa: "Introductions and post-screening discussions",
      score: "Screenings with live musical accompaniment",
      programme: "Double bills, marathons and short-film programmes",
      talk: "Film talks and discussions",
      other: "More cinema experiences",
    }[type.id],
    section: "events" as const,
    kind: "events" as const,
    path: "/events",
    fixed: { eventType: type.id },
  })),
  {
    id: "limited",
    title: "Few screenings soon",
    description: "Films with one to three screenings listed",
    section: "radar",
    kind: "radar",
    path: "/radar",
    fixed: { radarSection: "limited" },
  },
  {
    id: "on-film",
    title: "35mm & 70mm",
    description: "Screenings explicitly listed on film",
    section: "radar",
    kind: "radar",
    path: "/radar",
    fixed: { radarSection: "film" },
  },
  {
    id: "imax",
    title: "IMAX",
    description: "Screenings explicitly listed in IMAX",
    section: "radar",
    kind: "radar",
    path: "/radar",
    fixed: { radarSection: "imax" },
  },
];

export const discoveryCategory = (id: string | undefined) =>
  DISCOVERY_CATEGORIES.find((category) => category.id === id);
export const categoryState = (category: DiscoveryCategory): ViewState => ({
  ...initialView(category.path),
  ...category.fixed,
});

/** Covers and counts come from the same selectors as the category's results. */
export function categorySummary(
  catalogue: Catalogue,
  category: DiscoveryCategory,
  now: Date,
): { count: number; cover?: Film } {
  const state = categoryState(category);
  if (category.kind === "events") {
    const events = eventResults(catalogue, state, now);
    const films = new Map(catalogue.films.map((film) => [film.id, film]));
    const matching = events.flatMap((event) => films.get(event.filmId) ?? []);
    return { count: events.length, cover: matching.find((film) => film.po) ?? matching[0] };
  }
  const films =
    category.kind === "radar"
      ? radarResults(catalogue, radarIndex(catalogue, now), state, now)
      : filmResults(catalogue, state, now);
  return { count: films.length, cover: films.find((film) => film.po) ?? films[0] };
}
