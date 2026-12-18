/**
 * The reader's usage-analytics choice for this install (plan 05C). Off until the reader turns
 * it on: while the stored choice loads, when nothing valid is stored, and whenever the phone
 * cannot read or save the choice. It is independent of the display settings (which reset on
 * every start) and of the account: signing in or out never changes it.
 *
 * The stored choice fails safe. Turning analytics off first writes an "off pending" marker,
 * then the choice; while the marker exists the stored choice counts as off on every start and
 * the cleanup is retried. Turning it on counts only when the "on" record is written and any
 * marker removed; otherwise the app rewrites or removes the record, so an "on" the reader never
 * saw cannot apply after a restart.
 */

/** The AsyncStorage key. Only `{"v":1,"enabled":true|false}` counts as a choice. */
export const CONSENT_STORAGE = "readograph.analytics-consent.v1";
/** Present while an opt-out has not been confirmed in storage: the choice then counts as off. */
export const CONSENT_OFF_PENDING = "readograph.analytics-consent.off-pending.v1";

/** Key-value storage (AsyncStorage in the app). */
export interface ConsentStorage {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export type ConsentState = {
  /** False until the stored choice has been read (or failed to be read). */
  hydrated: boolean;
  /** True only after an explicit opt-in that this phone has saved. */
  enabled: boolean;
  /** The reader has made a choice that was saved (on or off). */
  chosen: boolean;
  /**
   * Set when the phone could not read or save the choice; collection is then off. "write-off":
   * an opt-out could not be stored at all, so an earlier opt-in may apply after a restart.
   */
  failure: "" | "read" | "write" | "write-off";
  /** A save is in progress. */
  saving: boolean;
};

const OFF = JSON.stringify({ v: 1, enabled: false });
const ON = JSON.stringify({ v: 1, enabled: true });

export function parseConsent(raw: string | null): boolean | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { v?: unknown; enabled?: unknown };
    return value && value.v === 1 && typeof value.enabled === "boolean" ? value.enabled : null;
  } catch {
    return null;
  }
}

const attempt = async (work: () => Promise<void>) => {
  try {
    await work();
    return true;
  } catch {
    return false;
  }
};

export function createConsentStore(storage: ConsentStorage) {
  let state: ConsentState = {
    hydrated: false,
    enabled: false,
    chosen: false,
    failure: "",
    saving: false,
  };
  let loading: Promise<void> | null = null;
  /** Bumped by every choice, so a slow first read can never override a newer choice. */
  let revision = 0;
  const listeners = new Set<() => void>();
  const update = (change: Partial<ConsentState>) => {
    state = { ...state, ...change };
    listeners.forEach((listener) => listener());
  };
  /** Makes storage say "off"; true when the record can no longer apply "on". */
  const storeOff = async () =>
    (await attempt(() => storage.set(CONSENT_STORAGE, OFF))) ||
    (await attempt(() => storage.remove(CONSENT_STORAGE)));

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Reads the stored choice once; later calls return the same promise. */
    load(): Promise<void> {
      loading ??= (async () => {
        const started = revision;
        try {
          const [pending, raw] = await Promise.all([
            storage.get(CONSENT_OFF_PENDING),
            storage.get(CONSENT_STORAGE),
          ]);
          if (started !== revision) return;
          if (pending !== null) {
            // An opt-out that was not confirmed: it is off, and storage is cleaned up again.
            update({ hydrated: true, enabled: false, chosen: true });
            if (await storeOff()) await attempt(() => storage.remove(CONSENT_OFF_PENDING));
            return;
          }
          const stored = parseConsent(raw);
          update({ hydrated: true, enabled: stored === true, chosen: stored !== null });
        } catch {
          if (started !== revision) return;
          update({ hydrated: true, enabled: false, chosen: false, failure: "read" });
        }
      })();
      return loading;
    },
    /**
     * Saves an explicit choice. Turning analytics off takes effect at once, before the save,
     * and stays off whatever happens to the save. Turning it on takes effect only after the
     * choice is saved. Returns whether the choice was saved.
     */
    async setEnabled(enabled: boolean): Promise<boolean> {
      const current = ++revision;
      update({
        hydrated: true,
        saving: true,
        failure: "",
        ...(enabled ? {} : { enabled: false }),
      });
      let saved: boolean;
      if (enabled) {
        saved =
          (await attempt(() => storage.set(CONSENT_STORAGE, ON))) &&
          (await attempt(() => storage.remove(CONSENT_OFF_PENDING)));
        // A failed opt-in must not leave an "on" record (a write can fail after it landed).
        if (!saved) await storeOff();
      } else {
        const marked = await attempt(() => storage.set(CONSENT_OFF_PENDING, "1"));
        const off = await storeOff();
        if (off && marked) await attempt(() => storage.remove(CONSENT_OFF_PENDING));
        // With the marker written, the next start treats the choice as off even if the record
        // could not be changed, so the opt-out is still honoured.
        saved = off || marked;
      }
      if (current !== revision) return false;
      update(
        saved
          ? { enabled, chosen: true, saving: false }
          : { enabled: false, saving: false, failure: enabled ? "write" : "write-off" },
      );
      return saved;
    },
    /**
     * This choice as an `X-Analytics-Enabled` value. Account requests do not use it yet: see
     * `accountAnalyticsHeader` in `account-header.ts`.
     */
    header(): { "X-Analytics-Enabled": "0" | "1" } {
      return { "X-Analytics-Enabled": state.hydrated && state.enabled ? "1" : "0" };
    },
  };
}

export type ConsentStore = ReturnType<typeof createConsentStore>;
