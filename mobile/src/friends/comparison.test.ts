import { describe, expect, it } from "vitest";
import { compareLists, comparisonLabel, type SourceData, type SourceKey } from "./comparison";

const ready = (...slugs: string[]): SourceData => ({ status: "ready", slugs: new Set(slugs) });
const lists: Record<string, SourceData> = {
  you: ready("harakiri", "persona", "vertigo"),
  "f:sam": ready("harakiri", "persona", "come-and-see"),
  "f:mira": ready("persona", "paris-texas"),
  "f:empty": ready(),
  "f:loading": { status: "loading" },
  "f:gone": { status: "unavailable", reason: "No longer your friend" },
  "t:alice": ready("persona", "high-and-low"),
};
const data = (key: SourceKey) => lists[key];
const slugs = (keys: SourceKey[], mode: "all" | "any") => {
  const result = compareLists(keys, mode, data);
  return result.status === "ready" ? [...result.slugs].sort() : result.status;
};

describe("compareLists", () => {
  it("intersects for On everyone's list and unites for On anyone's list", () => {
    expect(slugs(["f:sam", "f:mira"], "all")).toEqual(["persona"]);
    expect(slugs(["f:sam", "f:mira"], "any")).toEqual([
      "come-and-see",
      "harakiri",
      "paris-texas",
      "persona",
    ]);
    expect(slugs(["you", "f:sam", "t:alice"], "all")).toEqual(["persona"]);
    expect(slugs(["you", "f:sam", "f:mira"], "any")).toHaveLength(5);
  });

  it("treats the reader's own list as one source, on or off, in both modes", () => {
    expect(slugs(["you", "f:sam"], "all")).toEqual(["harakiri", "persona"]);
    expect(slugs(["f:sam"], "all")).toEqual(["come-and-see", "harakiri", "persona"]);
    // Anyone with You: You's films count without restricting the others to You's list.
    expect(slugs(["you", "f:mira"], "any")).toEqual([
      "harakiri",
      "paris-texas",
      "persona",
      "vertigo",
    ]);
    expect(slugs(["f:mira"], "any")).toEqual(["paris-texas", "persona"]);
  });

  it("keeps an imported empty list as real data", () => {
    expect(slugs(["f:sam", "f:empty"], "all")).toEqual([]);
    expect(slugs(["f:sam", "f:empty"], "any")).toEqual(["come-and-see", "harakiri", "persona"]);
  });

  it("never turns nothing selected, loading or unavailable into every film", () => {
    expect(compareLists([], "all", data)).toEqual({ status: "none" });
    expect(compareLists(["f:sam", "f:loading"], "any", data)).toEqual({
      status: "loading",
      keys: ["f:loading"],
    });
    expect(compareLists(["f:sam", "f:gone", "f:loading"], "any", data)).toEqual({
      status: "unavailable",
      keys: ["f:gone"],
      reason: "No longer your friend",
    });
    expect(compareLists(["f:unknown"], "all", data).status).toBe("unavailable");
  });

  it("counts duplicate sources once", () => {
    expect(slugs(["f:sam", "f:sam", "f:mira"], "all")).toEqual(["persona"]);
  });

  it("returns the same set for the same lists, so counts can be cached", () => {
    const a = compareLists(["f:sam", "f:mira"], "all", data);
    const b = compareLists(["f:sam", "f:mira"], "all", data);
    expect(a.status === "ready" && b.status === "ready" && a.slugs === b.slugs).toBe(true);
    const c = compareLists(["f:sam", "f:mira"], "any", data);
    expect(c.status === "ready" && a.status === "ready" && c.slugs !== a.slugs).toBe(true);
  });

  it("flags stale lists", () => {
    const stale = (key: SourceKey): SourceData =>
      key === "f:sam" ? { status: "ready", slugs: new Set(["x"]), stale: true } : ready("x");
    expect(compareLists(["you", "f:sam"], "all", stale)).toMatchObject({ stale: true });
  });

  it("labels the Films chip", () => {
    expect(comparisonLabel(["sam_reads"])).toBe("With sam_reads");
    expect(comparisonLabel(["sam_reads", "mira_k", "alice"])).toBe("With 3 people");
    expect(comparisonLabel([])).toBe("Just your watchlist");
  });
});
