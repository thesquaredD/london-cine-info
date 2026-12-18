import { describe, expect, it, vi } from "vitest";
import { createAccountApi } from "../session/api";
import { createAnalyticsClient, type AnalyticsTransport } from "./client";
import { CONSENT_STORAGE, createConsentStore, parseConsent, type ConsentStorage } from "./consent";

function memoryStorage(initial: string | null = null) {
  let value = initial;
  const storage = {
    read: vi.fn(async () => value),
    write: vi.fn(async (next: string) => {
      value = next;
    }),
    remove: vi.fn(async () => {
      value = null;
    }),
    get value() {
      return value;
    },
  };
  return storage;
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((a) => {
    resolve = a;
  });
  return { promise, resolve };
}

function harness(storage: ConsentStorage = memoryStorage()) {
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
      read: () => slow.promise,
      write: async () => {},
      remove: async () => {},
    });
    expect(consent.getState()).toMatchObject({ hydrated: false, enabled: false });
    expect(consent.header()).toEqual({ "X-Analytics-Enabled": "0" });
    const loading = consent.load();
    slow.resolve('{"v":1,"enabled":"yes"}');
    await loading;
    expect(consent.getState()).toMatchObject({ hydrated: true, enabled: false, chosen: false });
    for (const raw of [null, "", "true", "{", '{"enabled":true}', '{"v":2,"enabled":true}'])
      expect(parseConsent(raw)).toBeNull();
    expect(parseConsent('{"v":1,"enabled":true}')).toBe(true);
  });

  it("persists an explicit opt-in and opt-out, and a new start reads it back", async () => {
    const storage = memoryStorage();
    const first = createConsentStore(storage);
    await first.load();
    expect(await first.setEnabled(true)).toBe(true);
    expect(storage.write).toHaveBeenCalledWith(JSON.stringify({ v: 1, enabled: true }));
    expect(first.header()).toEqual({ "X-Analytics-Enabled": "1" });
    // Restart: a new store reads the same storage.
    const second = createConsentStore(storage);
    expect(second.header()).toEqual({ "X-Analytics-Enabled": "0" });
    await second.load();
    expect(second.getState()).toMatchObject({ enabled: true, chosen: true });
    await second.setEnabled(false);
    const third = createConsentStore(storage);
    await third.load();
    expect(third.getState()).toMatchObject({ enabled: false, chosen: true });
    expect(CONSENT_STORAGE).toBe("readograph.analytics-consent.v1");
  });

  it("stays off when the phone cannot read or save the choice", async () => {
    const unreadable = createConsentStore({
      read: async () => {
        throw new Error("disk");
      },
      write: async () => {},
      remove: async () => {},
    });
    await unreadable.load();
    expect(unreadable.getState()).toMatchObject({ enabled: false, failure: "read" });

    const unwritable = createConsentStore({
      read: async () => null,
      write: async () => {
        throw new Error("full");
      },
      remove: async () => {},
    });
    await unwritable.load();
    expect(await unwritable.setEnabled(true)).toBe(false);
    expect(unwritable.getState()).toMatchObject({ enabled: false, failure: "write" });
    expect(unwritable.header()).toEqual({ "X-Analytics-Enabled": "0" });
  });

  it("turns off at once, removes an earlier opt-in if saving off fails", async () => {
    const storage = memoryStorage('{"v":1,"enabled":true}');
    const consent = createConsentStore(storage);
    await consent.load();
    const write = deferred<void>();
    storage.write.mockImplementationOnce(() =>
      write.promise.then(() => Promise.reject(new Error())),
    );
    const turningOff = consent.setEnabled(false);
    expect(consent.header()).toEqual({ "X-Analytics-Enabled": "0" });
    write.resolve();
    expect(await turningOff).toBe(false);
    expect(storage.remove).toHaveBeenCalled();
    expect(storage.value).toBeNull();
  });

  it("does not let a slow first read override a newer choice", async () => {
    const slow = deferred<string | null>();
    const consent = createConsentStore({
      read: () => slow.promise,
      write: async () => {},
      remove: async () => {},
    });
    const loading = consent.load();
    await consent.setEnabled(false);
    slow.resolve('{"v":1,"enabled":true}');
    await loading;
    expect(consent.getState().enabled).toBe(false);
  });
});

describe("the account API's analytics header", () => {
  it("follows the consent store on every request", async () => {
    const storage = memoryStorage();
    const consent = createConsentStore(storage);
    const fetcher = vi.fn(
      async () => new Response(JSON.stringify({ user: null }), { status: 200 }),
    );
    const api = createAccountApi("https://readograph.test", fetcher as typeof fetch, () =>
      consent.header(),
    );
    await api("/api/me");
    await consent.load();
    await api("/api/me");
    await consent.setEnabled(true);
    await api("/api/me");
    await consent.setEnabled(false);
    await api("/api/me");
    const headers = fetcher.mock.calls.map(
      (call) => (call as unknown as [string, RequestInit])[1].headers as Record<string, string>,
    );
    expect(headers.map((header) => header["X-Analytics-Enabled"])).toEqual(["0", "0", "1", "0"]);
  });
});

describe("analytics capture", () => {
  it("records and sends nothing before consent or while it loads", async () => {
    const { consent, client, transport } = harness(memoryStorage('{"v":1,"enabled":true}'));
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
      on_watchlist: true,
      // None of these may leave the phone.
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
      on_watchlist: true,
      signed_in: true,
      device_type: "mobile",
      environment: "test",
      $geoip_disable: true,
      $ip: null,
      $process_person_profile: false,
      query: "contact me at [email] [url]",
    });
    expect(properties.distinct_id).toMatch(/^install-\d+$/);
    for (const key of ["email", "username", "letterboxd", "latitude", "token", "watchlist_slugs"])
      expect(properties).not.toHaveProperty(key);
    expect(JSON.stringify(body)).not.toMatch(/reader@example\.com|generation-7/);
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
    const consent = createConsentStore(memoryStorage());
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
