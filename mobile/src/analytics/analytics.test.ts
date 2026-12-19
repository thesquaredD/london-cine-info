import { describe, expect, it, vi } from "vitest";
import { safeAnalyticsProperties } from "@readograph/core/analytics";
import { createAccountApi } from "../session/api";
import { accountAnalyticsHeader } from "./account-header";
import { createAnalyticsClient, type AnalyticsTransport } from "./client";
import {
  CONSENT_OFF_PENDING,
  CONSENT_STORAGE,
  createConsentStore,
  parseConsent,
  type ConsentStorage,
} from "./consent";

const ON = '{"v":1,"enabled":true}';

/** AsyncStorage in memory; `fail` makes chosen operations throw (optionally after landing). */
function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const fail = { set: new Set<string>(), remove: new Set<string>(), landThenThrow: false };
  const storage = {
    get: vi.fn(async (key: string) => data.get(key) ?? null),
    set: vi.fn(async (key: string, value: string) => {
      if (fail.set.has(key)) {
        if (fail.landThenThrow) data.set(key, value);
        throw new Error("storage full");
      }
      data.set(key, value);
    }),
    remove: vi.fn(async (key: string) => {
      if (fail.remove.has(key)) throw new Error("storage busy");
      data.delete(key);
    }),
  };
  return { storage, data, fail };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((a) => {
    resolve = a;
  });
  return { promise, resolve };
}
const restart = async (storage: ConsentStorage) => {
  const store = createConsentStore(storage);
  await store.load();
  return store.getState();
};

function harness(storage: ConsentStorage = memoryStorage().storage) {
  const consent = createConsentStore(storage);
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  const transport = vi.fn<AnalyticsTransport>(async (url, init) => {
    sent.push({ url, body: JSON.parse(init.body) as Record<string, unknown> });
    return { ok: true };
  });
  let ids = 0;
  const client = createAnalyticsClient({
    consent,
    endpoint: "https://analytics.test",
    transport,
    randomId: () => `install-${++ids}`,
    environment: "test",
    appVersion: "0.1.0",
    flushDelay: 60_000,
  });
  return { consent, client, transport, sent };
}

describe("analytics consent", () => {
  it("is off before the stored choice loads, and with nothing valid stored", async () => {
    const slow = deferred<string | null>();
    const consent = createConsentStore({
      get: (key) => (key === CONSENT_STORAGE ? slow.promise : Promise.resolve(null)),
      set: async () => {},
      remove: async () => {},
    });
    expect(consent.getState()).toMatchObject({ hydrated: false, enabled: false });
    const loading = consent.load();
    slow.resolve('{"v":1,"enabled":"yes"}');
    await loading;
    expect(consent.getState()).toMatchObject({ hydrated: true, enabled: false, chosen: false });
    for (const raw of [null, "", "true", "{", '{"enabled":true}', '{"v":2,"enabled":true}'])
      expect(parseConsent(raw)).toBeNull();
    expect(parseConsent(ON)).toBe(true);
  });

  it("persists an explicit opt-in and opt-out, and a new start reads it back", async () => {
    const { storage, data } = memoryStorage();
    const first = createConsentStore(storage);
    await first.load();
    expect(await first.setEnabled(true)).toBe(true);
    expect(data.get(CONSENT_STORAGE)).toBe(ON);
    expect(await restart(storage)).toMatchObject({ enabled: true, chosen: true });
    expect(await first.setEnabled(false)).toBe(true);
    expect(data.has(CONSENT_OFF_PENDING)).toBe(false);
    expect(await restart(storage)).toMatchObject({ enabled: false, chosen: true });
    expect(CONSENT_STORAGE).toBe("readograph.analytics-consent.v1");
  });

  it("stays off when the phone cannot read the choice", async () => {
    const unreadable = createConsentStore({
      get: async () => {
        throw new Error("disk");
      },
      set: async () => {},
      remove: async () => {},
    });
    await unreadable.load();
    expect(unreadable.getState()).toMatchObject({ enabled: false, failure: "read" });
  });

  it("turns off at once, before the save finishes", async () => {
    const { storage } = memoryStorage({ [CONSENT_STORAGE]: ON });
    const consent = createConsentStore(storage);
    await consent.load();
    const slow = deferred<void>();
    storage.set.mockImplementationOnce(() => slow.promise);
    const turningOff = consent.setEnabled(false);
    expect(consent.getState().enabled).toBe(false);
    slow.resolve();
    expect(await turningOff).toBe(true);
  });

  it("honours an opt-out after a restart even when the record could not be changed", async () => {
    const { storage, data, fail } = memoryStorage({ [CONSENT_STORAGE]: ON });
    const consent = createConsentStore(storage);
    await consent.load();
    // Neither writing "off" nor removing the record works; only the marker lands.
    fail.set.add(CONSENT_STORAGE);
    fail.remove.add(CONSENT_STORAGE);
    expect(await consent.setEnabled(false)).toBe(true);
    expect(data.get(CONSENT_STORAGE)).toBe(ON);
    expect(data.get(CONSENT_OFF_PENDING)).toBe("1");
    // Next start: off, still. Storage works again, so the cleanup is retried and completes.
    expect(await restart(storage)).toMatchObject({ enabled: false, chosen: true });
    fail.set.clear();
    fail.remove.clear();
    expect(await restart(storage)).toMatchObject({ enabled: false });
    expect(data.get(CONSENT_STORAGE)).toBe('{"v":1,"enabled":false}');
    expect(data.has(CONSENT_OFF_PENDING)).toBe(false);
  });

  it("reports a failed opt-out only when nothing could record it", async () => {
    const { storage, fail } = memoryStorage({ [CONSENT_STORAGE]: ON });
    const consent = createConsentStore(storage);
    await consent.load();
    fail.set.add(CONSENT_STORAGE).add(CONSENT_OFF_PENDING);
    fail.remove.add(CONSENT_STORAGE);
    expect(await consent.setEnabled(false)).toBe(false);
    expect(consent.getState()).toMatchObject({ enabled: false, failure: "write-off" });
  });

  it("never leaves an unseen opt-in behind when saving it fails", async () => {
    // The write lands but reports a failure: the record is set back to off.
    const landed = memoryStorage();
    landed.fail.set.add(CONSENT_STORAGE);
    landed.fail.landThenThrow = true;
    const first = createConsentStore(landed.storage);
    await first.load();
    expect(await first.setEnabled(true)).toBe(false);
    expect(first.getState()).toMatchObject({ enabled: false, failure: "write" });
    expect(await restart(landed.storage)).toMatchObject({ enabled: false });

    // An old opt-out marker that cannot be removed: the opt-in is not honoured, now or later.
    const marked = memoryStorage({ [CONSENT_OFF_PENDING]: "1" });
    marked.fail.remove.add(CONSENT_OFF_PENDING);
    const second = createConsentStore(marked.storage);
    await second.load();
    expect(await second.setEnabled(true)).toBe(false);
    expect(second.getState().enabled).toBe(false);
    expect(await restart(marked.storage)).toMatchObject({ enabled: false });
  });

  it("does not let a slow first read override a newer choice", async () => {
    const slow = deferred<string | null>();
    const consent = createConsentStore({
      get: (key) => (key === CONSENT_STORAGE ? slow.promise : Promise.resolve(null)),
      set: async () => {},
      remove: async () => {},
    });
    const loading = consent.load();
    await consent.setEnabled(false);
    slow.resolve(ON);
    await loading;
    expect(consent.getState().enabled).toBe(false);
  });
});

describe("the account API's analytics header", () => {
  it("is 0 on every request whatever the choice, pending the maintainer's decision", async () => {
    const consent = createConsentStore(memoryStorage().storage);
    const fetcher = vi.fn(
      async () => new Response(JSON.stringify({ user: null }), { status: 200 }),
    );
    const api = createAccountApi(
      "https://readograph.test",
      fetcher as typeof fetch,
      accountAnalyticsHeader(consent),
    );
    await api("/api/me");
    await consent.load();
    await api("/api/me");
    await consent.setEnabled(true);
    expect(consent.header()).toEqual({ "X-Analytics-Enabled": "1" });
    await api("/api/me");
    await consent.setEnabled(false);
    await api("/api/me");
    const headers = fetcher.mock.calls.map(
      (call) => (call as unknown as [string, RequestInit])[1].headers as Record<string, string>,
    );
    expect(headers.map((header) => header["X-Analytics-Enabled"])).toEqual(["0", "0", "0", "0"]);
    expect(headers.every((header) => !("X-Analytics-Id" in header))).toBe(true);
  });
});

describe("analytics capture", () => {
  it("records and sends nothing before consent or while it loads", async () => {
    const { consent, client, transport } = harness(
      memoryStorage({ [CONSENT_STORAGE]: ON }).storage,
    );
    client.capture("film_opened", { film_id: "f1", path: "/" });
    expect(client.pending()).toBe(0);
    await consent.load();
    client.capture("film_opened", { film_id: "f1", path: "/" });
    expect(client.pending()).toBe(1);
    await client.flush();
    expect(transport).toHaveBeenCalledTimes(1);
  });

  it("sends only allowlisted, sanitised properties with an anonymous ID", async () => {
    const { consent, client, sent } = harness();
    await consent.load();
    await consent.setEnabled(true);
    client.setAccount("generation-7");
    client.capture("film_opened", {
      film_id: "the-devils-1971",
      path: "/a/private/path?email=reader@example.com",
      // None of these may leave the phone. Core allows on_watchlist for the website only.
      on_watchlist: true,
      email: "reader@example.com",
      username: "reader",
      letterboxd: "reader",
      latitude: 51.5,
      token: "a".repeat(64),
      watchlist_slugs: ["come-and-see"],
      query: "contact me at reader@example.com https://example.com/x",
    });
    await client.flush();
    expect(sent).toHaveLength(1);
    const { url, body } = sent[0]!;
    expect(url).toBe("https://analytics.test/capture/");
    expect(body.event).toBe("film_opened");
    const properties = body.properties as Record<string, unknown>;
    expect(properties).toMatchObject({
      film_id: "the-devils-1971",
      path: "/",
      $pathname: "/",
      signed_in: true,
      device_type: "mobile",
      environment: "test",
      $geoip_disable: true,
      $ip: null,
      $process_person_profile: false,
      query: "contact me at [email] [url]",
    });
    expect(properties.distinct_id).toMatch(/^install-\d+$/);
    for (const key of [
      "on_watchlist",
      "watchlist",
      "email",
      "username",
      "letterboxd",
      "latitude",
      "token",
      "watchlist_slugs",
    ])
      expect(properties).not.toHaveProperty(key);
    expect(JSON.stringify(body)).not.toMatch(/reader@example\.com|generation-7/);
  });

  it("drops the watchlist flags that core allows for the website", async () => {
    // Core's shared allowlist keeps both for the website, so the app must remove them.
    expect(safeAnalyticsProperties({ on_watchlist: true })).toHaveProperty("on_watchlist", true);
    expect(safeAnalyticsProperties({ watchlist: true })).toHaveProperty("watchlist", true);
    const { consent, client, sent } = harness();
    await consent.load();
    await consent.setEnabled(true);
    for (const event of ["film_opened", "booking_clicked"] as const)
      client.capture(event, { film_id: "f1", path: "/", on_watchlist: false, watchlist: true });
    await client.flush();
    expect(sent).toHaveLength(2);
    for (const { body } of sent) {
      expect(body.properties).not.toHaveProperty("on_watchlist");
      expect(body.properties).not.toHaveProperty("watchlist");
    }
  });

  it("rejects events that are not in core's list", async () => {
    const { consent, client } = harness();
    await consent.load();
    await consent.setEnabled(true);
    client.capture("screen_viewed" as never, {});
    expect(client.pending()).toBe(0);
  });

  it("drops queued events and stops a delivery in progress on opt-out", async () => {
    const { consent, client, transport } = harness();
    await consent.load();
    await consent.setEnabled(true);
    client.capture("film_opened", { film_id: "a" });
    client.capture("film_opened", { film_id: "b" });
    const inFlight = deferred<{ ok: boolean }>();
    let aborted = false;
    transport.mockImplementationOnce((_url, init) => {
      init.signal.addEventListener("abort", () => (aborted = true));
      return inFlight.promise;
    });
    const flushing = client.flush();
    client.capture("film_opened", { film_id: "c" });
    await consent.setEnabled(false);
    expect(aborted).toBe(true);
    expect(client.pending()).toBe(0);
    inFlight.resolve({ ok: true });
    await flushing;
    // Only the first request had started; the second queued event was never sent.
    expect(transport).toHaveBeenCalledTimes(1);
    client.capture("film_opened", { film_id: "d" });
    expect(client.pending()).toBe(0);
  });

  it("starts a new ID and forgets queued events when the account changes", async () => {
    const { consent, client, sent } = harness();
    await consent.load();
    await consent.setEnabled(true);
    client.setAccount("1");
    client.capture("film_opened", { film_id: "a" });
    await client.flush();
    client.capture("film_opened", { film_id: "queued-before-sign-out" });
    client.setAccount(null);
    expect(client.pending()).toBe(0);
    client.capture("film_opened", { film_id: "b" });
    await client.flush();
    client.setAccount("2");
    client.capture("film_opened", { film_id: "c" });
    await client.flush();
    const ids = sent.map((item) => (item.body.properties as { distinct_id: string }).distinct_id);
    expect(new Set(ids).size).toBe(3);
    expect(sent.map((item) => (item.body.properties as { signed_in: boolean }).signed_in)).toEqual([
      true,
      false,
      true,
    ]);
  });

  it("times out each request on its own, so a slow one does not drop the rest", async () => {
    const consent = createConsentStore(memoryStorage().storage);
    const delivered: string[] = [];
    const transport = vi.fn<AnalyticsTransport>((_url, init) => {
      const event = (JSON.parse(init.body) as { event: string }).event;
      // The first request hangs until its own timeout aborts it; the others answer at once.
      if (event === "film_opened")
        return new Promise((_resolve, reject) =>
          init.signal.addEventListener("abort", () => reject(new Error("aborted"))),
        );
      // A request started with an already aborted signal never reaches the service.
      if (init.signal.aborted) return Promise.reject(new Error("aborted"));
      delivered.push(event);
      return Promise.resolve({ ok: true });
    });
    const client = createAnalyticsClient({
      consent,
      endpoint: "https://analytics.test",
      transport,
      randomId: () => "id",
      environment: "test",
      appVersion: "0",
      flushDelay: 60_000,
      timeout: 20,
    });
    await consent.load();
    await consent.setEnabled(true);
    client.capture("film_opened", {});
    await new Promise((resolve) => setTimeout(resolve, 30));
    client.capture("booking_clicked", {});
    client.capture("film_view_changed", {});
    await client.flush();
    await client.flush();
    expect(transport).toHaveBeenCalledTimes(3);
    expect(delivered).toEqual(["booking_clicked", "film_view_changed"]);
  });

  it("never throws when the analytics service fails or is unreachable", async () => {
    const { consent, client, transport } = harness();
    await consent.load();
    await consent.setEnabled(true);
    transport.mockRejectedValueOnce(new TypeError("Network request failed"));
    transport.mockResolvedValueOnce({ ok: false });
    client.capture("film_opened", { film_id: "a" });
    client.capture("booking_clicked", { film_id: "a" });
    await expect(client.flush()).resolves.toBeUndefined();
    expect(client.pending()).toBe(0);
  });

  it("does nothing without a delivery endpoint (a development bundle without a stub)", async () => {
    const consent = createConsentStore(memoryStorage().storage);
    const transport = vi.fn<AnalyticsTransport>();
    const client = createAnalyticsClient({
      consent,
      endpoint: null,
      transport,
      randomId: () => "id",
      environment: "test",
      appVersion: "0",
    });
    await consent.load();
    await consent.setEnabled(true);
    client.capture("film_opened", {});
    await client.flush();
    expect(transport).not.toHaveBeenCalled();
  });
});
