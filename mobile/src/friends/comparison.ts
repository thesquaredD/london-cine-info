import { MAX_SELECTED_WATCHLISTS } from "@readograph/core/friends";

/**
 * Find a film together (plan 06B): which films are on the selected lists. Pure, so the sheet's
 * count, the Films comparison (06C) and the tests read the same answer.
 *
 * Sources have explicit identities: "you" (the reader's own imported list), "f:<friend ID>"
 * (an accepted friend's imported list) and "t:<Letterboxd username>" (a public list read for
 * this app session). On everyone's list is the intersection of every selected list; On anyone's
 * list is the union. The reader's own list is one source like any other, never an extra
 * mandatory intersection. Nothing selected, a list still loading and a list that cannot be
 * used are their own answers: none of them is "every film", and none is an empty result.
 */
export type SourceKey = "you" | `f:${string}` | `t:${string}`;
export type CompareMode = "all" | "any";

/** At most this many lists at once, including the reader's own and temporary ones. */
export const MAX_SOURCES = MAX_SELECTED_WATCHLISTS;

export type SourceData =
  | { status: "ready"; slugs: ReadonlySet<string>; stale?: boolean }
  | { status: "loading" }
  | { status: "unavailable"; reason: string };

export type CompareResult =
  | { status: "none" }
  | { status: "loading"; keys: SourceKey[] }
  | { status: "unavailable"; keys: SourceKey[]; reason: string }
  | { status: "ready"; slugs: ReadonlySet<string>; stale: boolean };

export const friendKey = (id: string): SourceKey => `f:${id}`;
export const publicKey = (username: string): SourceKey => `t:${username}`;

/** Unique keys in their first order. */
export function uniqueKeys(keys: readonly SourceKey[]): SourceKey[] {
  return [...new Set(keys)];
}

const results = new WeakMap<object, CompareResult>();

/**
 * The comparison of `keys` in `mode`. `data` answers for each key; a key it does not know is
 * unavailable. Duplicate keys count once.
 */
export function compareLists(
  keys: readonly SourceKey[],
  mode: CompareMode,
  data: (key: SourceKey) => SourceData | undefined,
): CompareResult {
  const unique = uniqueKeys(keys);
  if (!unique.length) return { status: "none" };
  const lists: ReadonlySet<string>[] = [];
  const loading: SourceKey[] = [];
  const missing: SourceKey[] = [];
  let reason = "";
  let stale = false;
  for (const key of unique) {
    const item = data(key);
    if (!item || item.status === "unavailable") {
      missing.push(key);
      reason ||= item?.reason ?? "This list is no longer available.";
    } else if (item.status === "loading") loading.push(key);
    else {
      lists.push(item.slugs);
      stale ||= !!item.stale;
    }
  }
  if (missing.length) return { status: "unavailable", keys: missing, reason };
  if (loading.length) return { status: "loading", keys: loading };
  return { status: "ready", slugs: combine(lists, mode), stale };
}

/** Intersection or union of the lists; cached per list identities so counts stay cheap. */
function combine(lists: ReadonlySet<string>[], mode: CompareMode): ReadonlySet<string> {
  // One cache entry per ordered tuple of list objects and mode.
  let node: object = combineRoot;
  for (const list of [mode, ...lists]) {
    const key = typeof list === "string" ? (list === "all" ? ALL : ANY) : list;
    let next = children.get(node)?.get(key);
    if (!next) {
      next = {};
      let map = children.get(node);
      if (!map) children.set(node, (map = new WeakMap()));
      map.set(key, next);
    }
    node = next;
  }
  const cached = results.get(node);
  if (cached?.status === "ready") return cached.slugs;
  let slugs: Set<string>;
  if (mode === "any") {
    slugs = new Set();
    for (const list of lists) for (const slug of list) slugs.add(slug);
  } else {
    const [smallest, ...rest] = [...lists].sort((a, b) => a.size - b.size);
    slugs = new Set([...(smallest ?? [])].filter((slug) => rest.every((list) => list.has(slug))));
  }
  results.set(node, { status: "ready", slugs, stale: false });
  return slugs;
}
const combineRoot = {};
const ALL = {};
const ANY = {};
const children = new WeakMap<object, WeakMap<object, object>>();

/**
 * The Films chip's label (06C): "With sam_reads", "With 3 people". `others` are the selected
 * people other than the reader; the reader alone is "Just your watchlist".
 */
export function comparisonLabel(others: readonly string[]): string {
  if (!others.length) return "Just your watchlist";
  if (others.length === 1) return `With ${others[0]}`;
  return `With ${others.length} people`;
}
