import {
  screeningKey,
  validCalendarInput,
  type CalendarInput,
  type CalendarScreening,
} from "@readograph/core/calendar";

/** Pass a bound authenticated client. The store never receives a bearer token. */
export type CalendarRequest = <T>(path: string, method?: string, body?: unknown) => Promise<T>;
export type CalendarAccount = { userId: string; generation: number; request: CalendarRequest };
export type CalendarAction = "save" | "remove";
export type CalendarFailure = { action: CalendarAction; message: string };
export type CalendarSnapshot = {
  userId: string | null;
  authGeneration: number | null;
  /** Null until the first successful read for this identity. Ordered by start, then ID. */
  screenings: readonly CalendarScreening[] | null;
  loading: boolean;
  /** The last read failed. With `screenings` set, they are the last good copy. */
  error: string;
  /** Mutations in flight, by `screeningKey`. */
  pending: Readonly<Record<string, CalendarAction>>;
  /** The last failed mutation per screening, kept until a retry, success or account change. */
  failures: Readonly<Record<string, CalendarFailure>>;
};

const DIGEST = /^[a-f0-9]{64}$/;
/** A saved screening as the account service returns it: a valid input with its stable ID. */
export function validSavedScreening(value: unknown): value is CalendarScreening {
  return validCalendarInput(value) && DIGEST.test((value as unknown as CalendarScreening).id ?? "");
}
const cancelled = (failure: unknown) => failure instanceof Error && failure.name === "AbortError";
const order = (a: CalendarScreening, b: CalendarScreening) =>
  a.start - b.start || a.id.localeCompare(b.id);
const message = (failure: unknown, fallback: string) =>
  failure instanceof Error && failure.message ? failure.message : fallback;

/**
 * Saved screenings for the signed-in account (plan 04A), held in memory only. Every request
 * belongs to an epoch (the authentication generation it was started for): an account change
 * clears the data at once and any late response from the old identity is ignored. A read that
 * overlaps a confirmed mutation is discarded and repeated, so it never brings back a removed
 * screening or hides a saved one. A failed read keeps the last good list.
 */
export function createCalendarStore(clock: () => number = Date.now) {
  let account: CalendarAccount | null = null;
  let epoch = 0;
  let read = 0;
  /** Bumped by every confirmed mutation; a read that started before it is out of date. */
  let revision = 0;
  let screenings: CalendarScreening[] | null = null;
  let loading = false;
  let error = "";
  let pending: Record<string, CalendarAction> = {};
  let failures: Record<string, CalendarFailure> = {};
  /** What a failure retries: the input (save) or the saved screening (remove). */
  const retryable = new Map<string, CalendarInput | CalendarScreening>();
  const listeners = new Set<() => void>();
  const snapshot = (): CalendarSnapshot => ({
    userId: account?.userId ?? null,
    authGeneration: account?.generation ?? null,
    screenings: screenings ? Object.freeze([...screenings]) : null,
    loading,
    error,
    pending: Object.freeze({ ...pending }),
    failures: Object.freeze({ ...failures }),
  });
  let state = snapshot();
  const emit = () => {
    state = snapshot();
    listeners.forEach((listener) => listener());
  };
  const without = <T>(record: Record<string, T>, key: string) =>
    Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));
  const settle = (key: string) => {
    pending = without(pending, key);
  };
  const clearFailure = (key: string) => {
    failures = without(failures, key);
    retryable.delete(key);
  };
  const fail = (key: string, action: CalendarAction, text: string, item: CalendarInput) => {
    failures = { ...failures, [key]: { action, message: text } };
    retryable.set(key, item);
  };

  const reload = async (): Promise<boolean> => {
    const target = account;
    if (!target) return false;
    const current = epoch;
    for (let attempt = 0; attempt < 3; attempt++) {
      const request = ++read;
      const base = revision;
      loading = true;
      emit();
      try {
        const result = await target.request<{ screenings?: unknown }>("/api/calendar");
        if (current !== epoch || request !== read) return false;
        if (!Array.isArray(result?.screenings))
          throw new Error("Your saved screenings could not be read. Please try again.");
        // One row that a stricter future rule rejects must not hide every other saved screening.
        const seen = new Set<string>();
        const rows = result.screenings.filter((item): item is CalendarScreening => {
          if (!validSavedScreening(item) || seen.has(item.id)) return false;
          seen.add(item.id);
          return true;
        });
        // A save or removal was confirmed while this read was running: read again.
        if (base !== revision) continue;
        screenings = rows.sort(order);
        error = "";
        loading = false;
        emit();
        return true;
      } catch (failure) {
        if (current !== epoch || request !== read) return false;
        loading = false;
        if (cancelled(failure)) {
          emit();
          return false;
        }
        error = message(failure, "Your saved screenings could not be loaded.");
        emit();
        return false;
      }
    }
    if (current === epoch) {
      loading = false;
      emit();
    }
    return false;
  };

  const save = async (input: CalendarInput): Promise<boolean> => {
    const target = account;
    if (!target) return false;
    const key = screeningKey(input);
    if (pending[key]) return false;
    clearFailure(key);
    if (!validCalendarInput(input)) {
      fail(
        key,
        "save",
        "This screening could not be saved. Reload its details and try again.",
        input,
      );
      emit();
      return false;
    }
    if (input.start <= clock()) {
      fail(key, "save", "This screening has already started, so it cannot be saved.", input);
      emit();
      return false;
    }
    const current = epoch;
    pending = { ...pending, [key]: "save" };
    emit();
    try {
      const result = await target.request<{ screening?: unknown }>("/api/calendar", "POST", {
        screening: input,
      });
      if (current !== epoch) return false;
      if (!validSavedScreening(result?.screening) || screeningKey(result.screening) !== key)
        throw new Error("The saved screening could not be read. Reload your calendar.");
      const saved = result.screening;
      revision++;
      settle(key);
      if (screenings)
        screenings = [...screenings.filter((item) => item.id !== saved.id), saved].sort(order);
      emit();
      // Without a first successful read the list is unknown; read it now rather than show a
      // list containing only this screening.
      if (!screenings) void reload();
      return true;
    } catch (failure) {
      if (current !== epoch) return false;
      settle(key);
      if (!cancelled(failure))
        fail(key, "save", message(failure, "This screening could not be saved."), input);
      emit();
      return false;
    }
  };

  const remove = async (screening: CalendarScreening): Promise<boolean> => {
    const target = account;
    if (!target || !DIGEST.test(screening.id)) return false;
    const key = screeningKey(screening);
    if (pending[key]) return false;
    clearFailure(key);
    const current = epoch;
    pending = { ...pending, [key]: "remove" };
    emit();
    try {
      const result = await target.request<{ ok?: unknown }>("/api/calendar", "DELETE", {
        id: screening.id,
      });
      if (current !== epoch) return false;
      if (result?.ok !== true)
        throw new Error("The removal could not be confirmed. Reload your calendar.");
      revision++;
      settle(key);
      if (screenings) screenings = screenings.filter((item) => item.id !== screening.id);
      emit();
      return true;
    } catch (failure) {
      if (current !== epoch) return false;
      settle(key);
      if (!cancelled(failure))
        fail(key, "remove", message(failure, "This screening could not be removed."), screening);
      emit();
      return false;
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
    /** Call for every authentication-generation change, including same-user re-sign-in. */
    setAccount(next: CalendarAccount | null) {
      if (account?.userId === next?.userId && account?.generation === next?.generation) {
        account = next;
        return Promise.resolve(true);
      }
      ++epoch;
      ++read;
      account = next;
      screenings = null;
      loading = false;
      error = "";
      pending = {};
      failures = {};
      retryable.clear();
      emit();
      return next ? reload() : Promise.resolve(true);
    },
    reload,
    save,
    remove,
    /** Repeats the failed action for this screening key. */
    retry(key: string) {
      const failure = failures[key];
      const item = retryable.get(key);
      if (!failure || !item) return Promise.resolve(false);
      return failure.action === "remove" ? remove(item as CalendarScreening) : save(item);
    },
    dismiss(key: string) {
      if (!failures[key]) return;
      clearFailure(key);
      emit();
    },
  };
}
export type CalendarStore = ReturnType<typeof createCalendarStore>;

/** The saved copy of this screening, matched by the same identity the server hashes. */
export function findSaved(
  snapshot: Pick<CalendarSnapshot, "screenings">,
  input: Pick<CalendarInput, "filmId" | "venueId" | "start" | "screen">,
): CalendarScreening | undefined {
  const key = screeningKey(input);
  return snapshot.screenings?.find((item) => screeningKey(item) === key);
}
