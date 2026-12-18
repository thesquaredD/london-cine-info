/**
 * Weekly email choices for the signed-in account (plan 05B), shared with the website.
 *
 * The server is the only source of truth: `GET /api/me` returns the watchlist email day
 * (`digestWeekday`, 0 = Sunday … 6 = Saturday, or null for Off), the Letterboxd username it
 * needs, the Readograph username and the friends option (`friendsDigest`). Saves send exactly
 * one field each: `{ digestWeekday }` to `PUT /api/me` and `{ friendsDigest }` to
 * `PUT /api/friends/profile`, whose handlers keep every other field. There is no server
 * versioning: the last save from either the app or the website wins.
 *
 * Unsaved choices are kept apart from the server values, so a background read never replaces
 * them. Every request belongs to an epoch (the authentication generation); an account change
 * clears everything and late responses are ignored. A read that overlaps a confirmed save is
 * repeated, so it cannot bring back the old value.
 */

/** Pass a bound authenticated client. The store never receives a bearer token. */
export type EmailRequest = <T>(path: string, method?: string, body?: unknown) => Promise<T>;
export type EmailAccount = { userId: string; generation: number; request: EmailRequest };

export type EmailServer = {
  digestWeekday: number | null;
  /** The saved Letterboxd username; the watchlist email needs one. */
  letterboxd: string | null;
  /** The Readograph username; the friends option needs one. */
  appUsername: string | null;
  friendsDigest: boolean;
};
export type EmailDraft = { digestWeekday?: number | null; friendsDigest?: boolean };

export type EmailSnapshot = {
  userId: string | null;
  authGeneration: number | null;
  /** Null until the first successful read for this identity. */
  server: EmailServer | null;
  /** Unsaved choices only; a key is absent when it matches the server. */
  draft: EmailDraft;
  loading: boolean;
  /** The last read failed; with `server` set, it is the last good copy. */
  readError: string;
  saving: boolean;
  saveError: string;
  /** Set after a confirmed save, cleared by the next change or save. */
  saved: boolean;
};

/** The website's weekday order: the server stores 0 = Sunday. */
export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;
/** The day offered first when a reader turns the email on without a previous day. */
export const SUGGESTED_WEEKDAY = 3;

const validDay = (value: unknown): value is number | null =>
  value === null || (Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 6);

/** The email fields of `/api/me`, or null when the response is not a usable account. */
export function readEmailServer(value: unknown): EmailServer | null {
  const user = (value as { user?: Record<string, unknown> } | null)?.user;
  if (!user || typeof user !== "object" || typeof user.id !== "string") return null;
  const optionalText = (text: unknown) =>
    text === null || text === undefined || typeof text === "string";
  if (
    !validDay(user.digestWeekday) ||
    !optionalText(user.username) ||
    !optionalText(user.appUsername) ||
    (user.friendsDigest !== undefined && typeof user.friendsDigest !== "boolean")
  )
    return null;
  return {
    digestWeekday: user.digestWeekday as number | null,
    letterboxd: (user.username as string | null | undefined) || null,
    appUsername: (user.appUsername as string | null | undefined) || null,
    // The server column defaults to on, matching the website's default.
    friendsDigest: user.friendsDigest !== false,
  };
}

/** The values the form shows: the unsaved choice where there is one, else the server's. */
export function shownValues(server: EmailServer, draft: EmailDraft) {
  return {
    digestWeekday: "digestWeekday" in draft ? draft.digestWeekday! : server.digestWeekday,
    friendsDigest: draft.friendsDigest ?? server.friendsDigest,
  };
}

const without = (draft: EmailDraft, key: keyof EmailDraft): EmailDraft => {
  const next = { ...draft };
  delete next[key];
  return next;
};
const cancelled = (failure: unknown) => failure instanceof Error && failure.name === "AbortError";
const message = (failure: unknown, fallback: string) =>
  failure instanceof Error && failure.message ? failure.message : fallback;

export function createEmailStore() {
  let account: EmailAccount | null = null;
  let epoch = 0;
  let read = 0;
  /** Bumped by every confirmed save; a read that started before it is out of date. */
  let revision = 0;
  let server: EmailServer | null = null;
  let draft: EmailDraft = {};
  let loading = false;
  let readError = "";
  let saving = false;
  let saveError = "";
  let saved = false;
  const listeners = new Set<() => void>();
  const snapshot = (): EmailSnapshot => ({
    userId: account?.userId ?? null,
    authGeneration: account?.generation ?? null,
    server,
    draft,
    loading,
    readError,
    saving,
    saveError,
    saved,
  });
  let state = snapshot();
  const emit = () => {
    state = snapshot();
    listeners.forEach((listener) => listener());
  };
  /** Drops unsaved keys that now equal the server's values. */
  const prune = () => {
    if (!server) return;
    const next: EmailDraft = { ...draft };
    if ("digestWeekday" in next && next.digestWeekday === server.digestWeekday)
      delete next.digestWeekday;
    if ("friendsDigest" in next && next.friendsDigest === server.friendsDigest)
      delete next.friendsDigest;
    draft = next;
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
        const result = await target.request<unknown>("/api/me");
        if (current !== epoch || request !== read) return false;
        const value = readEmailServer(result);
        if (!value) throw new Error("Your email settings could not be read. Please try again.");
        if (base !== revision) continue;
        // A change made elsewhere since the last save: "saved" no longer describes the form.
        if (
          server &&
          (server.digestWeekday !== value.digestWeekday ||
            server.friendsDigest !== value.friendsDigest)
        )
          saved = false;
        server = value;
        readError = "";
        loading = false;
        prune();
        emit();
        return true;
      } catch (failure) {
        if (current !== epoch || request !== read) return false;
        loading = false;
        if (!cancelled(failure))
          readError = message(failure, "Your email settings could not be loaded.");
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

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Binds the store to an identity, or clears it (signed out). Same identity: no change. */
    async setAccount(next: EmailAccount | null) {
      if (
        next &&
        account &&
        next.userId === account.userId &&
        next.generation === account.generation
      )
        return;
      account = next;
      epoch++;
      read++;
      server = null;
      draft = {};
      loading = false;
      readError = "";
      saving = false;
      saveError = "";
      saved = false;
      emit();
      if (next) await reload();
    },
    reload,
    /** Records an unsaved choice; choosing the server's value again removes it. */
    change(update: EmailDraft) {
      if (!account) return;
      draft = { ...draft, ...update };
      saved = false;
      saveError = "";
      prune();
      emit();
    },
    /** Puts the form back to the server's values. */
    discard() {
      draft = {};
      saveError = "";
      emit();
    },
    /**
     * Saves the unsaved choices, the watchlist day first, then the friends option, each as its
     * own request, then reads the account again. A failure keeps what was not yet confirmed.
     */
    async save(): Promise<boolean> {
      const target = account;
      if (!target || saving || !server) return false;
      const current = epoch;
      const pendingDay = "digestWeekday" in draft;
      const pendingFriends = "friendsDigest" in draft;
      if (!pendingDay && !pendingFriends) return false;
      if (pendingDay && draft.digestWeekday !== null && !server.letterboxd) {
        saveError = "Connect your Letterboxd watchlist in Profile before choosing a day.";
        emit();
        return false;
      }
      if (pendingFriends && !server.appUsername) {
        saveError = "Choose a Readograph username in Profile before changing this.";
        emit();
        return false;
      }
      saving = true;
      saved = false;
      saveError = "";
      emit();
      try {
        if (pendingDay) {
          const day = draft.digestWeekday ?? null;
          const result = await target.request<{ ok?: unknown }>("/api/me", "PUT", {
            digestWeekday: day,
          });
          if (current !== epoch) return false;
          if (result?.ok !== true) throw new Error("The change could not be confirmed.");
          revision++;
          server = { ...server!, digestWeekday: day };
          draft = without(draft, "digestWeekday");
          emit();
        }
        if (pendingFriends && "friendsDigest" in draft) {
          const value = !!draft.friendsDigest;
          const result = await target.request<{ ok?: unknown }>("/api/friends/profile", "PUT", {
            friendsDigest: value,
          });
          if (current !== epoch) return false;
          if (result?.ok !== true) throw new Error("The change could not be confirmed.");
          revision++;
          server = { ...server!, friendsDigest: value };
          draft = without(draft, "friendsDigest");
        }
        saving = false;
        saved = true;
        emit();
        await reload();
        return true;
      } catch (failure) {
        if (current !== epoch) return false;
        saving = false;
        if (!cancelled(failure))
          saveError = message(failure, "Your email settings could not be saved. Try again.");
        emit();
        return false;
      }
    },
  };
}

export type EmailStore = ReturnType<typeof createEmailStore>;
