import { AccountError } from "@readograph/core/account";

export const CINEMA_STORAGE = "london-cine.cinemas.v1";
export type GuestCinemas = { browserId: string; venues: string[] };
export type CinemaPreferences = { venues: string[]; version: number };
/** Pass a bound authenticated client. The store never receives a bearer token. */
export type CinemaRequest = <T>(path: string, method?: string, body?: unknown) => Promise<T>;
export type CinemaAccount = { userId: string; generation: number; request: CinemaRequest };
export interface CinemaStorage {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
}
export type CinemasSnapshot = {
  venues: readonly string[];
  /** The last saved set (account or guest), without any unsaved draft. Filters read this. */
  acknowledged: readonly string[];
  version: number | null;
  userId: string | null;
  authGeneration: number | null;
  hydrated: boolean;
  storageReady: boolean;
  loading: boolean;
  busy: boolean;
  dirty: boolean;
  conflict: boolean;
  saved: boolean;
  error: string;
  storageError: string;
};
export function validVenues(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= 1000 &&
    value.every((id) => typeof id === "string" && /^[a-zA-Z0-9._:-]{1,160}$/.test(id))
  );
}
const validId = (id: unknown): id is string => typeof id === "string" && /^[a-f0-9-]{36}$/.test(id);
const cancelled = (failure: unknown) => failure instanceof Error && failure.name === "AbortError";
const unique = (venues: string[]) => [...new Set(venues)];
function preferences(value: unknown): CinemaPreferences {
  const data = value as Partial<CinemaPreferences> | null;
  if (
    !data ||
    !validVenues(data.venues) ||
    !Number.isSafeInteger(data.version) ||
    Number(data.version) < 0
  )
    throw new Error("Saved cinemas could not be read. Please retry.");
  return { venues: unique(data.venues), version: data.version! };
}

/** Pure persistence state machine. Native storage, auth wiring and picker are separate adapters. */
export function createCinemasStore(storage: CinemaStorage, createBrowserId: () => string) {
  let guest: GuestCinemas | null = null;
  let persisted = false;
  let hydrated = false;
  let initialising: Promise<boolean> | null = null;
  let writes: Promise<void> = Promise.resolve();
  let account: CinemaAccount | null = null;
  let epoch = 0;
  let read = 0;
  let merged = false;
  let remote: CinemaPreferences | null = null;
  let draft: string[] | null = null;
  let guestDraft: string[] | null = null;
  /** The account version a pending draft is based on; kept for retries. */
  let draftBase: number | null = null;
  let loading = false,
    busy = false,
    conflict = false,
    saved = false;
  let error = "",
    storageError = "";
  const listeners = new Set<() => void>();
  const snapshot = (): CinemasSnapshot => ({
    venues: Object.freeze([
      ...(draft ?? (account ? (remote?.venues ?? []) : (guestDraft ?? guest?.venues ?? []))),
    ]),
    acknowledged: Object.freeze([...(account ? (remote?.venues ?? []) : (guest?.venues ?? []))]),
    version: account ? (remote?.version ?? null) : null,
    userId: account?.userId ?? null,
    authGeneration: account?.generation ?? null,
    hydrated,
    storageReady: persisted,
    loading,
    busy,
    dirty: draft !== null,
    conflict,
    saved,
    error,
    storageError,
  });
  let state = snapshot();
  const emit = () => {
    state = snapshot();
    listeners.forEach((listener) => listener());
  };
  const persist = (value: GuestCinemas) => {
    // Includes acknowledgement in the queue, so a following merge sees the completed write.
    const work = writes.then(async () => {
      await storage.write(JSON.stringify(value));
      guest = value;
      persisted = true;
      storageError = "";
    });
    writes = work.catch(() => undefined);
    return work;
  };
  const start = (): Promise<boolean> => {
    if (hydrated && persisted) return Promise.resolve(true);
    if (initialising) return initialising;
    initialising = (async () => {
      try {
        if (!guest) {
          const raw = await storage.read();
          let value: GuestCinemas | null = null;
          try {
            const parsed = raw === null ? null : (JSON.parse(raw) as GuestCinemas);
            if (parsed && validId(parsed.browserId) && validVenues(parsed.venues)) value = parsed;
          } catch {
            /* Corrupt data is replaced with an empty persisted guest record. */
          }
          if (value) {
            guest = { browserId: value.browserId, venues: unique(value.venues) };
            persisted = true;
          } else {
            const browserId = createBrowserId();
            if (!validId(browserId)) throw new Error("Invalid guest identity");
            guest = { browserId, venues: [] };
          }
        }
        if (!persisted) await persist(guest);
        hydrated = true;
        storageError = "";
        emit();
        return true;
      } catch {
        hydrated = true;
        persisted = false;
        storageError =
          "This phone could not read or save guest cinemas. Retry storage to keep guest choices after restarting.";
        emit();
        return false;
      } finally {
        initialising = null;
      }
    })();
    return initialising;
  };
  const reload = async (discardDraft = false): Promise<boolean> => {
    if (busy || (draft && !discardDraft)) return false;
    const current = epoch,
      target = account,
      request = ++read;
    loading = true;
    error = "";
    emit();
    try {
      await start();
      if (current !== epoch) return false;
      await writes;
      if (current !== epoch) return false;
      if (target) {
        const merge = !merged && persisted && guest !== null;
        const result = preferences(
          await target.request<unknown>(
            "/api/cinemas",
            merge ? "POST" : "GET",
            merge ? { browserId: guest!.browserId, venues: [...guest!.venues] } : undefined,
          ),
        );
        if (current !== epoch || request !== read) return false;
        remote = result;
        merged = merged || merge;
      }
      if (current !== epoch || request !== read) return false;
      if (discardDraft) {
        draft = null;
        draftBase = null;
        if (!target) guestDraft = null;
        conflict = false;
        saved = false;
      }
      emit();
      return true;
    } catch (failure) {
      if (target && cancelled(failure)) return false;
      if (current === epoch && request === read) {
        error = failure instanceof Error ? failure.message : "Your cinemas could not be loaded.";
        emit();
      }
      return false;
    } finally {
      if (current === epoch && request === read) {
        loading = false;
        emit();
      }
    }
  };
  /**
   * `baseVersion` is the account version the draft was started from (the picker captures it
   * when it opens). A reload while the draft was being edited must not move it: the PUT then
   * returns 409 instead of silently replacing another device's choices. Without it, the
   * current acknowledged version is used.
   */
  const save = async (baseVersion?: number): Promise<boolean> => {
    if (busy || loading || conflict || !draft || !hydrated || (account && !remote)) return false;
    if (baseVersion !== undefined) draftBase = baseVersion;
    const current = epoch,
      target = account,
      venues = [...draft];
    busy = true;
    saved = false;
    error = "";
    ++read;
    emit();
    try {
      if (target) {
        const result = preferences(
          await target.request<unknown>("/api/cinemas", "PUT", {
            venues,
            version: draftBase ?? remote!.version,
          }),
        );
        if (current !== epoch) return false;
        remote = result;
      } else {
        if (!guest) throw new Error("Retry guest storage before saving.");
        try {
          await persist({ ...guest, venues });
        } catch {
          persisted = false;
          storageError =
            "This phone could not save guest cinemas. Your choices are retained for retry.";
          throw new Error("Your guest cinemas could not be saved. Please retry.");
        }
        if (current !== epoch) return false;
      }
      draft = null;
      draftBase = null;
      if (!target) guestDraft = null;
      saved = true;
      emit();
      return true;
    } catch (failure) {
      if (target && cancelled(failure)) return false;
      if (current === epoch) {
        conflict = failure instanceof AccountError && failure.status === 409;
        error = failure instanceof Error ? failure.message : "Your cinemas could not be saved.";
        emit();
      }
      return false;
    } finally {
      if (current === epoch) {
        busy = false;
        emit();
      }
    }
  };
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start,
    /** Call for every authentication-generation change, including same-user reauthentication. */
    setAccount(next: CinemaAccount | null) {
      if (account?.userId === next?.userId && account?.generation === next?.generation) {
        account = next;
        return Promise.resolve(true);
      }
      ++epoch;
      ++read;
      account = next;
      remote = null;
      draft = next ? null : guestDraft;
      draftBase = null;
      merged = false;
      busy = false;
      loading = false;
      conflict = false;
      saved = false;
      error = "";
      emit();
      return reload();
    },
    edit(venues: string[]) {
      if (busy || loading || !validVenues(venues)) return false;
      draft = unique(venues);
      if (!account) guestDraft = [...draft];
      saved = false;
      emit();
      return true;
    },
    save,
    /** A conflict requires explicit discard/reload; retry never advances the version itself. */
    reload: () => reload(),
    discardAndReload: () => reload(true),
    retry: async () => {
      if (conflict) return false;
      if (!persisted) await start();
      if (!account && !persisted && !guest) return false;
      return draft ? save(draftBase ?? undefined) : reload();
    },
    discardDraft() {
      if (busy || conflict) return false;
      draft = null;
      draftBase = null;
      if (!account) guestDraft = null;
      saved = false;
      error = "";
      emit();
      return true;
    },
  };
}
export type CinemasStore = ReturnType<typeof createCinemasStore>;
