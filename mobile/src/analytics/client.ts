import {
  ANALYTICS_EVENTS,
  POSTHOG_TOKEN,
  safeAnalyticsProperties,
  safePath,
  type AnalyticsEvent,
  type AnalyticsProperties,
} from "@readograph/core/analytics";
import type { ConsentStore } from "./consent";

/**
 * The app's only analytics capture boundary (plan 05C). No analytics SDK is used: events the
 * app chooses to record are checked against core's event list, reduced to core's allowlisted
 * properties (`safeAnalyticsProperties`) and sent, a few at a time, to the PostHog capture
 * endpoint behind `POSTHOG_HOST` with the same payload shape as the website's server.
 *
 * - Nothing is queued or sent unless the consent store says a saved opt-in exists.
 * - Turning analytics off drops queued events and cancels a delivery in progress.
 * - The distinct ID is a random ID held only in memory. It is replaced whenever the reader
 *   signs in, signs out or changes account, and when analytics is turned off, so no event is
 *   tied to an account, an email or a previous reader. GeoIP and person profiles are off.
 * - Every failure is swallowed: analytics can never break browsing or account requests.
 */

export type AnalyticsTransport = (
  url: string,
  init: { method: "POST"; headers: Record<string, string>; body: string; signal: AbortSignal },
) => Promise<{ ok: boolean }>;

export type AnalyticsClientOptions = {
  consent: ConsentStore;
  /** The capture endpoint's origin; null disables delivery (development without a stub). */
  endpoint: string | null;
  transport: AnalyticsTransport;
  randomId: () => string;
  environment: "production" | "test";
  appVersion: string;
  /** Delay before a queued event is sent; tests pass 0. */
  flushDelay?: number;
  timeout?: number;
};

type Queued = { event: AnalyticsEvent; properties: AnalyticsProperties; timestamp: string };
const MAX_QUEUE = 50;
const events = new Set<string>(ANALYTICS_EVENTS);
/**
 * Core's allowlist is shared with the website, which records whether a film is on the reader's
 * watchlist (`on_watchlist`) and whether the My watchlist filter is on (`watchlist`). The app
 * sends neither: Settings tells readers it never sends their watchlist, and the filter flag
 * with a film ID would reveal it too.
 */
const APP_EXCLUDED_PROPERTIES = ["on_watchlist", "watchlist"] as const;

export function createAnalyticsClient(options: AnalyticsClientOptions) {
  const { consent, endpoint, transport, randomId } = options;
  const flushDelay = options.flushDelay ?? 5000;
  let distinctId = randomId();
  let signedIn = false;
  let accountKey: string | null = null;
  let queue: Queued[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** The generation whose flush is running (one at a time; opting out starts a new one). */
  let delivering: number | null = null;
  /** The request being sent, so opting out can cancel it. */
  let inflight: AbortController | null = null;
  let generation = 0;

  const allowed = () => {
    const state = consent.getState();
    return state.hydrated && state.enabled;
  };
  const cancelTimer = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  /** Drops every queued event and stops a delivery in progress. */
  const purge = () => {
    generation++;
    queue = [];
    cancelTimer();
    inflight?.abort();
    inflight = null;
  };
  const resetIdentity = () => {
    purge();
    distinctId = randomId();
  };

  const flush = async () => {
    cancelTimer();
    if (!endpoint || !allowed() || !queue.length || delivering === generation) return;
    const current = generation;
    const batch = queue;
    queue = [];
    delivering = current;
    try {
      for (const item of batch) {
        if (current !== generation || !allowed()) return;
        // Each request has its own timeout, so one slow request never drops the rest.
        const controller = new AbortController();
        inflight = controller;
        const timeout = setTimeout(() => controller.abort(), options.timeout ?? 10000);
        try {
          await transport(`${endpoint}/capture/`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              api_key: POSTHOG_TOKEN,
              event: item.event,
              timestamp: item.timestamp,
              properties: {
                ...item.properties,
                distinct_id: distinctId,
                environment: options.environment,
                $lib: "readograph-app",
                $lib_version: options.appVersion,
                $geoip_disable: true,
                $ip: null,
                $process_person_profile: false,
              },
            }),
            signal: controller.signal,
          });
        } catch {
          /* A failed or cancelled delivery is dropped; nothing is retried or reported. */
        } finally {
          clearTimeout(timeout);
          if (inflight === controller) inflight = null;
        }
      }
    } finally {
      if (delivering === current) delivering = null;
      if (current === generation && queue.length) schedule();
    }
  };
  const schedule = () => {
    if (timer || !endpoint) return;
    timer = setTimeout(() => void flush(), flushDelay);
  };

  // Turning analytics off stops everything at once and forgets this install's ID.
  consent.subscribe(() => {
    if (!allowed()) resetIdentity();
  });

  return {
    /** Records one event when the reader has opted in; otherwise does nothing at all. */
    capture(event: AnalyticsEvent, properties: Record<string, unknown> = {}) {
      try {
        if (!allowed() || !events.has(event)) return;
        const safe = safeAnalyticsProperties({
          ...properties,
          path: typeof properties.path === "string" ? safePath(properties.path) : "/",
          signed_in: signedIn,
          device_type: "mobile",
        });
        for (const key of APP_EXCLUDED_PROPERTIES) delete safe[key];
        queue.push({ event, properties: safe, timestamp: new Date().toISOString() });
        if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
        schedule();
      } catch {
        /* Analytics never interrupts the app. */
      }
    },
    /**
     * Follows the session: any change of account or authentication (sign-in, sign-out,
     * another account) starts a new anonymous ID and drops events from the previous one.
     */
    setAccount(key: string | null) {
      if (key === accountKey) return;
      accountKey = key;
      signedIn = key !== null;
      resetIdentity();
    },
    flush,
    /** For tests and evidence: what would be sent now, never including the ID. */
    pending: () => queue.length,
  };
}

export type AnalyticsClient = ReturnType<typeof createAnalyticsClient>;

/** The website's name for a booking-link tap: a booking page, or the cinema's details page. */
export function bookingEvent(label: "Book" | "Details"): AnalyticsEvent {
  return label === "Book" ? "booking_clicked" : "screening_details_clicked";
}
