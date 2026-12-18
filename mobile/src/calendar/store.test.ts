import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { AccountError } from "@readograph/core/account";
import {
  screeningKey,
  type CalendarInput,
  type CalendarScreening,
} from "@readograph/core/calendar";
import { createCalendarStore, findSaved, type CalendarRequest } from "./store";

const NOW = Date.UTC(2026, 11, 18, 12);
const input = (start = NOW + 86_400_000, screen: string | null = "1"): CalendarInput => ({
  filmId: "film",
  title: "Film",
  venueId: "venue",
  venueName: "Cinema",
  address: "1 Street",
  start,
  end: null,
  bookingUrl: "https://example.com/book",
  screen,
  notes: null,
  formats: [],
});
const savedFrom = (value: CalendarInput): CalendarScreening => ({
  ...value,
  id: createHash("sha256").update(screeningKey(value)).digest("hex"),
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}
/** A fake account service with the real API's shape and duplicate-safe upsert. */
function server(initial: CalendarScreening[] = []) {
  let rows = [...initial];
  const request = vi.fn(async (path: string, method = "GET", body?: unknown) => {
    expect(path).toBe("/api/calendar");
    if (method === "POST") {
      const screening = savedFrom((body as { screening: CalendarInput }).screening);
      rows = [...rows.filter((row) => row.id !== screening.id), screening];
      return { screening };
    }
    if (method === "DELETE") {
      rows = rows.filter((row) => row.id !== (body as { id: string }).id);
      return { ok: true };
    }
    return { screenings: [...rows].sort((a, b) => a.start - b.start) };
  });
  return { request, rows: () => rows };
}
const account = (request: unknown, userId = "a", generation = 1) => ({
  userId,
  generation,
  request: request as CalendarRequest,
});

describe("saved screenings store", () => {
  it("reads on sign-in, validates IDs and keeps nothing for a guest", async () => {
    const one = savedFrom(input());
    const api = server([one]);
    const store = createCalendarStore(() => NOW);
    expect(store.getState().screenings).toBeNull();
    await store.setAccount(account(api.request));
    expect(store.getState().screenings).toEqual([one]);
    expect(findSaved(store.getState(), input())).toEqual(one);
  });
  it("rejects malformed payloads and keeps the last good list on a failed read", async () => {
    const one = savedFrom(input());
    const request = vi
      .fn()
      .mockResolvedValueOnce({ screenings: [one] })
      .mockResolvedValueOnce({ screenings: "not a list" })
      .mockRejectedValueOnce(new AccountError("We could not reach the account service."));
    const store = createCalendarStore(() => NOW);
    await store.setAccount(account(request));
    await store.reload();
    expect(store.getState().screenings).toEqual([one]);
    expect(store.getState().error).toMatch(/could not be read/);
    await store.reload();
    expect(store.getState().screenings).toEqual([one]);
    expect(store.getState().error).toBe("We could not reach the account service.");
    expect(store.getState().loading).toBe(false);
  });
  it("drops rows that fail validation or repeat an ID and keeps the rest", async () => {
    const one = savedFrom(input());
    const two = savedFrom(input(NOW + 86_400_000));
    const request = vi
      .fn()
      .mockResolvedValueOnce({ screenings: [{ ...one, id: "not-a-digest" }, two, two] });
    const store = createCalendarStore(() => NOW);
    await store.setAccount(account(request));
    expect(store.getState().screenings).toEqual([two]);
    expect(store.getState().error).toBe("");
  });
  it("saves only after the service confirms, de-duplicates and keeps start order", async () => {
    const api = server();
    const store = createCalendarStore(() => NOW);
    await store.setAccount(account(api.request));
    const later = input(NOW + 3 * 86_400_000);
    const sooner = input(NOW + 86_400_000);
    const pending = store.save(later);
    expect(store.getState().pending[screeningKey(later)]).toBe("save");
    expect(store.getState().screenings).toEqual([]);
    await pending;
    await store.save(sooner);
    await store.save(sooner);
    expect(store.getState().screenings!.map((row) => row.start)).toEqual([
      sooner.start,
      later.start,
    ]);
    expect(api.rows()).toHaveLength(2);
  });
  it("keeps differing screens as separate saved screenings", async () => {
    const api = server();
    const store = createCalendarStore(() => NOW);
    await store.setAccount(account(api.request));
    await store.save(input(undefined, "1"));
    await store.save(input(undefined, "2"));
    await store.save(input(undefined, null));
    expect(store.getState().screenings).toHaveLength(3);
  });
  it("ignores a second tap while a save is running", async () => {
    const gate = deferred<unknown>();
    const request = vi.fn(async (_path: string, method = "GET") =>
      method === "POST" ? gate.promise : { screenings: [] },
    );
    const store = createCalendarStore(() => NOW);
    await store.setAccount(account(request));
    const first = store.save(input());
    expect(await store.save(input())).toBe(false);
    gate.resolve({ screening: savedFrom(input()) });
    expect(await first).toBe(true);
    expect(request.mock.calls.filter((call) => call[1] === "POST")).toHaveLength(1);
  });
  it("refuses a screening that has started without calling the service", async () => {
    const api = server();
    const store = createCalendarStore(() => NOW);
    await store.setAccount(account(api.request));
    expect(await store.save(input(NOW))).toBe(false);
    expect(store.getState().failures[screeningKey(input(NOW))]?.message).toMatch(/already started/);
    expect(api.request.mock.calls.some((call) => call[1] === "POST")).toBe(false);
  });
  it("keeps state on an API rejection, then succeeds on retry", async () => {
    const one = savedFrom(input());
    let fail = true;
    const request = vi.fn(async (_path: string, method = "GET") => {
      if (method === "GET") return { screenings: [one] };
      if (fail) {
        fail = false;
        throw new AccountError(
          "Your calendar has reached 1,000 screenings. Remove a screening before adding another.",
          400,
        );
      }
      return method === "DELETE" ? { ok: true } : { screening: savedFrom(input(NOW + 2e8)) };
    });
    const store = createCalendarStore(() => NOW);
    await store.setAccount(account(request));
    const key = screeningKey(one);
    expect(await store.remove(one)).toBe(false);
    expect(store.getState().screenings).toEqual([one]);
    expect(store.getState().failures[key]).toEqual({
      action: "remove",
      message: expect.stringMatching(/1,000/),
    });
    expect(await store.retry(key)).toBe(true);
    expect(store.getState().screenings).toEqual([]);
    expect(store.getState().failures[key]).toBeUndefined();
  });
  it("never lets an overlapping read undo a confirmed removal or hide a save", async () => {
    const one = savedFrom(input());
    const stale = deferred<unknown>();
    let reads = 0;
    const request = vi.fn(async (_path: string, method = "GET") => {
      if (method === "DELETE") return { ok: true };
      reads++;
      return reads === 2 ? stale.promise : { screenings: reads === 1 ? [one] : [] };
    });
    const store = createCalendarStore(() => NOW);
    await store.setAccount(account(request));
    const reading = store.reload();
    await store.remove(one);
    stale.resolve({ screenings: [one] });
    await reading;
    expect(store.getState().screenings).toEqual([]);
    expect(reads).toBe(3);
  });
  it("clears at once on an account change and ignores the old account's late save", async () => {
    const gate = deferred<unknown>();
    const first = vi.fn(async (_path: string, method = "GET") =>
      method === "POST" ? gate.promise : { screenings: [] },
    );
    const second = server([savedFrom(input(NOW + 9e7, "9"))]);
    const store = createCalendarStore(() => NOW);
    await store.setAccount(account(first, "a", 1));
    const saving = store.save(input());
    await store.setAccount(account(second.request, "b", 2));
    gate.resolve({ screening: savedFrom(input()) });
    expect(await saving).toBe(false);
    expect(store.getState().userId).toBe("b");
    expect(store.getState().screenings).toHaveLength(1);
    expect(store.getState().pending).toEqual({});
  });
  it("treats the same user with a new authentication generation as a new identity", async () => {
    const gate = deferred<unknown>();
    const request = vi.fn(async () => gate.promise);
    const store = createCalendarStore(() => NOW);
    void store.setAccount(account(request, "a", 1));
    await store.setAccount(account(server().request, "a", 2));
    gate.resolve({ screenings: [savedFrom(input())] });
    await Promise.resolve();
    expect(store.getState().screenings).toEqual([]);
  });
  it("discards everything on sign-out or successful account deletion", async () => {
    const store = createCalendarStore(() => NOW);
    await store.setAccount(account(server([savedFrom(input())]).request));
    expect(store.getState().screenings).toHaveLength(1);
    await store.setAccount(null);
    expect(store.getState()).toMatchObject({
      userId: null,
      screenings: null,
      error: "",
      pending: {},
      failures: {},
    });
  });
  it("does not show an alert for a cancelled request", async () => {
    const cancelled = Object.assign(new Error("Account request cancelled."), {
      name: "AbortError",
    });
    const request = vi.fn(async (_path: string, method = "GET") => {
      if (method === "POST") throw cancelled;
      return { screenings: [] };
    });
    const store = createCalendarStore(() => NOW);
    await store.setAccount(account(request));
    await store.save(input());
    expect(store.getState().failures).toEqual({});
  });
  it("rejects a confirmation for a different screening", async () => {
    const request = vi.fn(async (_path: string, method = "GET") =>
      method === "POST" ? { screening: savedFrom(input(undefined, "other")) } : { screenings: [] },
    );
    const store = createCalendarStore(() => NOW);
    await store.setAccount(account(request));
    expect(await store.save(input())).toBe(false);
    expect(store.getState().screenings).toEqual([]);
    expect(store.getState().failures[screeningKey(input())]?.action).toBe("save");
  });
});
