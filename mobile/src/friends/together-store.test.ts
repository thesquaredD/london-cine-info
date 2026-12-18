import { describe, expect, it } from "vitest";
import { AccountError } from "@readograph/core/account";
import { createTogetherStore, usablePublic, type PublicRead, type Sleep } from "./together-store";

type Page = { username: string; page: number; pages: number; count: number; slugs: string[] };

/** A public-list harness: pages by username, with injectable failures. */
function harness(pages: Record<string, Page[]>) {
  const calls: string[] = [];
  const faults: Array<() => unknown> = [];
  const read: PublicRead = async ({ username, page }, signal) => {
    calls.push(`${username}:${page}`);
    const fault = faults.shift();
    if (fault) {
      const result = await fault();
      if (result instanceof Error) throw result;
      if (result !== undefined) return result;
    }
    if (signal.aborted) throw new AccountError("Cancelled");
    const found = pages[username]?.[page - 1];
    if (!found) throw new AccountError("That watchlist could not be found.", 502);
    return found;
  };
  const waits: number[] = [];
  const sleep: Sleep = async (ms, signal) => {
    waits.push(ms);
    if (signal.aborted) throw new AccountError("Cancelled");
  };
  return { read, calls, faults, waits, sleep };
}
const page = (username: string, number: number, pages: number, count: number, slugs: string[]) => ({
  username,
  page: number,
  pages,
  count,
  slugs,
});
const NOW = 1_800_000_000_000;

describe("together store", () => {
  it("reads every page of a public list and ticks it", async () => {
    const h = harness({
      alice: [page("alice", 1, 2, 3, ["persona", "harakiri"]), page("alice", 2, 2, 3, ["vertigo"])],
    });
    const store = createTogetherStore(h.read, { sleep: h.sleep, now: () => NOW });
    store.setIdentity("guest");
    expect(await store.add(" @Alice ")).toBe(true);
    const state = store.getState();
    expect(h.calls).toEqual(["alice:1", "alice:2"]);
    const list = usablePublic(state.publicLists.get("alice"));
    expect(list && [...list.slugs]).toEqual(["persona", "harakiri", "vertigo"]);
    expect(state.selected).toEqual(["t:alice"]);
  });

  it("accepts an empty public list as a real list", async () => {
    const h = harness({ empty: [page("empty", 1, 1, 0, [])] });
    const store = createTogetherStore(h.read, { sleep: h.sleep, now: () => NOW });
    store.setIdentity("guest");
    expect(await store.add("empty")).toBe(true);
    expect(store.getState().publicLists.get("empty")).toMatchObject({ status: "ready", count: 0 });
  });

  it("rejects a list whose pages or count change, or that repeats films", async () => {
    for (const second of [
      page("bob", 2, 3, 3, ["b"]),
      page("bob", 2, 2, 4, ["b"]),
      page("bob", 2, 2, 3, ["a"]),
      page("bob", 2, 2, 3, []),
    ]) {
      const h = harness({ bob: [page("bob", 1, 2, 3, ["a", "c"]), second] });
      const store = createTogetherStore(h.read, { sleep: h.sleep, now: () => NOW });
      store.setIdentity("guest");
      expect(await store.add("bob")).toBe(false);
      expect(store.getState().publicLists.get("bob")).toMatchObject({
        status: "failed",
        previous: null,
      });
      expect(store.getState().selected).toEqual([]);
    }
  });

  it("rejects an incomplete read and a response for another user or page", async () => {
    const short = harness({ c: [page("c", 1, 1, 5, ["a"])] });
    const store = createTogetherStore(short.read, { sleep: short.sleep, now: () => NOW });
    store.setIdentity("guest");
    expect(await store.add("c")).toBe(false);
    expect(store.getState().publicLists.get("c")).toMatchObject({ status: "failed" });

    const wrong = harness({ d: [page("someone-else", 1, 1, 1, ["a"])] });
    const other = createTogetherStore(wrong.read, { sleep: wrong.sleep, now: () => NOW });
    other.setIdentity("guest");
    expect(await other.add("d")).toBe(false);
  });

  it("rejects a malformed response", async () => {
    const h = harness({});
    h.faults.push(() => ({ username: "e", page: 1, pages: 1, count: 1, slugs: ["Not A Slug"] }));
    const store = createTogetherStore(h.read, { sleep: h.sleep, now: () => NOW });
    store.setIdentity("guest");
    expect(await store.add("e")).toBe(false);
  });

  it("waits out a short Retry-After and retries", async () => {
    const h = harness({ f: [page("f", 1, 1, 1, ["a"])] });
    h.faults.push(() => new AccountError("Busy", 429, NOW / 1000 + 2));
    const store = createTogetherStore(h.read, { sleep: h.sleep, now: () => NOW });
    store.setIdentity("guest");
    expect(await store.add("f")).toBe(true);
    expect(h.waits).toEqual([2000]);
    expect(h.calls).toEqual(["f:1", "f:1"]);
  });

  it("says when to try again after a long rate limit, and bounds retries", async () => {
    const h = harness({ g: [page("g", 1, 1, 1, ["a"])] });
    h.faults.push(() => new AccountError("Busy", 429, NOW / 1000 + 600));
    const store = createTogetherStore(h.read, { sleep: h.sleep, now: () => NOW });
    store.setIdentity("guest");
    expect(await store.add("g")).toBe(false);
    const list = store.getState().publicLists.get("g");
    expect(list?.status === "failed" && list.message).toMatch(
      /limiting requests from this connection\. Try again after \d\d:\d\d/,
    );
    const busy = harness({ h: [page("h", 1, 1, 1, ["a"])] });
    for (let i = 0; i < 10; i++)
      busy.faults.push(() => new AccountError("Busy", 429, NOW / 1000 + 1));
    const other = createTogetherStore(busy.read, { sleep: busy.sleep, now: () => NOW });
    other.setIdentity("guest");
    expect(await other.add("h")).toBe(false);
    expect(busy.calls).toHaveLength(5);
  });

  it("shows an upstream failure and retries it on request", async () => {
    const h = harness({ i: [page("i", 1, 1, 1, ["a"])] });
    h.faults.push(() => new AccountError("That watchlist could not be found.", 502));
    const store = createTogetherStore(h.read, { sleep: h.sleep, now: () => NOW });
    store.setIdentity("guest");
    expect(await store.add("i")).toBe(false);
    expect(store.getState().publicLists.get("i")).toMatchObject({
      status: "failed",
      message: "That watchlist could not be found.",
    });
    expect(await store.retry("i")).toBe(true);
    expect(store.getState().publicLists.get("i")?.status).toBe("ready");
  });

  it("cancels a read without publishing a partial list", async () => {
    const h = harness({
      j: [page("j", 1, 2, 2, ["a"]), page("j", 2, 2, 2, ["b"])],
    });
    let release!: () => void;
    h.faults.push(() => undefined);
    h.faults.push(() => new Promise<undefined>((resolve) => (release = () => resolve(undefined))));
    const store = createTogetherStore(h.read, { sleep: h.sleep, now: () => NOW });
    store.setIdentity("guest");
    const reading = store.add("j");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.getState().publicLists.get("j")).toMatchObject({ status: "reading", page: 2 });
    store.cancel("j");
    release();
    expect(await reading).toBe(false);
    expect(store.getState().publicLists.has("j")).toBe(false);
    expect(store.getState().selected).toEqual([]);
  });

  it("keeps an earlier good copy when a re-read fails", async () => {
    const h = harness({ k: [page("k", 1, 1, 1, ["a"])] });
    const store = createTogetherStore(h.read, { sleep: h.sleep, now: () => NOW });
    store.setIdentity("guest");
    await store.add("k");
    h.faults.push(() => new AccountError("Upstream", 502));
    expect(await store.retry("k")).toBe(false);
    const list = store.getState().publicLists.get("k");
    expect(list).toMatchObject({ status: "failed", previous: { status: "ready", count: 1 } });
    // The earlier good copy is still what the comparison reads.
    expect(usablePublic(list)?.slugs.has("a")).toBe(true);
    expect(store.getState().selected).toEqual(["t:k"]);
  });

  it("refuses invalid, repeated and over-limit lists", async () => {
    const pages: Record<string, Page[]> = {};
    for (let i = 0; i < 21; i++) pages[`u${i}`] = [page(`u${i}`, 1, 1, 1, [`s${i}`])];
    const h = harness(pages);
    const store = createTogetherStore(h.read, { sleep: h.sleep, now: () => NOW });
    store.setIdentity("guest");
    expect(await store.add("https://letterboxd.com/u0/")).toBe(false);
    expect(store.getState().error).toMatch(/not a profile URL/);
    await store.add("u0");
    expect(await store.add("U0")).toBe(false);
    expect(store.getState().error).toMatch(/already in the list/);
    for (let i = 1; i < 20; i++) await store.add(`u${i}`);
    expect(store.getState().selected).toHaveLength(20);
    expect(await store.add("u20")).toBe(false);
    expect(store.getState().error).toMatch(/Up to 20 public lists/);
  });

  it("limits the selection to 20 lists including the reader's own", () => {
    const store = createTogetherStore(harness({}).read);
    store.setIdentity("me:1");
    store.setOwnUsable(true);
    for (let i = 0; i < 19; i++) store.toggle(`f:${i}`);
    expect(store.getState().error).toBe("");
    store.toggle("f:19");
    expect(store.getState().error).toMatch(/up to 20 lists/);
    expect(store.getState().selected).toHaveLength(19);
    store.toggle("you");
    expect(store.getState().you).toBe("off");
    store.toggle("f:19");
    expect(store.getState().selected).toHaveLength(20);
    store.toggle("you");
    expect(store.getState().you).toBe("off");
    expect(store.getState().error).toMatch(/up to 20 lists/);
  });

  it("ticks You by default only while the reader's list is usable; it can be unticked", () => {
    const store = createTogetherStore(harness({}).read);
    store.setIdentity("me:1");
    expect(store.getState().you).toBe("default");
    store.toggle("you", true);
    expect(store.getState().you).toBe("off");
    store.toggle("you", true);
    expect(store.getState().you).toBe("on");
    store.reset();
    expect(store.getState()).toMatchObject({ you: "default", selected: [], mode: "all" });
  });

  it("selects a given friend for Compare with more friends and drops removed friends", () => {
    const store = createTogetherStore(harness({}).read);
    store.setIdentity("me:1");
    store.select(["f:sam", "f:sam", "you"], "default", "all");
    expect(store.getState().selected).toEqual(["f:sam"]);
    store.toggle("f:mira");
    store.keepOnly((key) => key !== "f:sam");
    expect(store.getState().selected).toEqual(["f:mira"]);
  });

  it("clears public lists and choices on account change, and cancels reads", async () => {
    const h = harness({ l: [page("l", 1, 1, 1, ["a"])] });
    let release!: () => void;
    h.faults.push(() => new Promise<undefined>((resolve) => (release = () => resolve(undefined))));
    const store = createTogetherStore(h.read, { sleep: h.sleep, now: () => NOW });
    store.setIdentity("guest");
    store.setMode("any");
    const reading = store.add("l");
    store.setIdentity("me:1");
    release();
    expect(await reading).toBe(false);
    expect(store.getState()).toMatchObject({ identity: "me:1", selected: [], mode: "all" });
    expect(store.getState().publicLists.size).toBe(0);
  });

  it("a new store (a new app process) starts empty", () => {
    const store = createTogetherStore(harness({}).read);
    expect(store.getState().publicLists.size).toBe(0);
    expect(store.getState().selected).toEqual([]);
  });
});

describe("the comparison Films shows (plan 06C)", () => {
  it("is applied, kept by the sheet's Reset, and cleared on request or account change", () => {
    const store = createTogetherStore(harness({}).read);
    store.setIdentity("me:1");
    store.apply({ keys: ["you", "f:2", "f:2"], mode: "any" });
    expect(store.getState().applied).toEqual({ keys: ["you", "f:2"], mode: "any" });
    store.reset();
    expect(store.getState().applied).not.toBeNull();
    store.clearApplied();
    expect(store.getState().applied).toBeNull();
    store.apply({ keys: ["f:2"], mode: "all" });
    store.setIdentity("guest");
    expect(store.getState().applied).toBeNull();
  });
});
