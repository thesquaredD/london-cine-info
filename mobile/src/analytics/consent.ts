/**
 * The reader's usage-analytics choice for this install (plan 05C). Off until the reader turns
 * it on: while the stored choice loads, when nothing valid is stored, and whenever the phone
 * cannot read or save the choice. It is independent of the display settings (which reset on
 * every start) and of the account: signing in or out never changes it.
 */

/** The AsyncStorage key. Only `{"v":1,"enabled":true|false}` counts as a choice. */
export const CONSENT_STORAGE = "readograph.analytics-consent.v1";

export interface ConsentStorage {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
  /** Used when saving "off" fails, so an earlier "on" cannot come back on the next start. */
  remove(): Promise<void>;
}

export type ConsentState = {
  /** False until the stored choice has been read (or failed to be read). */
  hydrated: boolean;
  /** True only after an explicit opt-in that this phone has saved. */
  enabled: boolean;
  /** The reader has made a choice that was saved (on or off). */
  chosen: boolean;
  /** Set when the phone could not read or save the choice; collection is then off. */
  failure: "" | "read" | "write";
  /** A save is in progress. */
  saving: boolean;
};

export function parseConsent(raw: string | null): boolean | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { v?: unknown; enabled?: unknown };
    return value && value.v === 1 && typeof value.enabled === "boolean" ? value.enabled : null;
  } catch {
    return null;
  }
}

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
          const stored = parseConsent(await storage.read());
          if (started !== revision) return;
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
     * and stays off if the save fails. Turning it on takes effect only after the save succeeds.
     * Returns whether the choice was saved.
     */
    async setEnabled(enabled: boolean): Promise<boolean> {
      const current = ++revision;
      update({
        hydrated: true,
        saving: true,
        failure: "",
        ...(enabled ? {} : { enabled: false }),
      });
      try {
        await storage.write(JSON.stringify({ v: 1, enabled }));
        if (current !== revision) return false;
        update({ enabled, chosen: true, saving: false });
        return true;
      } catch {
        if (!enabled)
          await storage.remove().catch(() => {
            /* Still off for this process; the Settings message asks the reader to retry. */
          });
        if (current !== revision) return false;
        update({ enabled: false, saving: false, failure: "write" });
        return false;
      }
    },
    /** The header every account request carries: "1" only after a saved opt-in. */
    header(): { "X-Analytics-Enabled": "0" | "1" } {
      return { "X-Analytics-Enabled": state.hydrated && state.enabled ? "1" : "0" };
    },
  };
}

export type ConsentStore = ReturnType<typeof createConsentStore>;
