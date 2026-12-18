import { AccountError, type Account } from "@readograph/core/account";
import type { AccountApi } from "./api";

export interface SessionStorage {
  read(): Promise<string | null>;
  write(session: string): Promise<void>;
  clear(): Promise<void>;
}

export type SessionState = {
  user: Account | null;
  hasSession: boolean;
  loading: boolean;
  busy: string;
  error: string;
  notice: string;
  retryAt: number | null;
};

const expired = "Your session has expired. Please sign in again.";
const validSession = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

/** All account work is serialised, including foreground reads and secure-storage writes. */
export function createSessionStore(api: AccountApi, storage: SessionStorage) {
  let session: string | null = null;
  let started = false;
  let state: SessionState = {
    user: null,
    hasSession: false,
    loading: true,
    busy: "",
    error: "",
    notice: "",
    retryAt: null,
  };
  const listeners = new Set<() => void>();
  const update = (change: Partial<SessionState>) => {
    state = { ...state, ...change };
    listeners.forEach((listener) => listener());
  };
  const clear = async () => {
    try {
      await storage.clear();
    } catch {
      throw new AccountError(
        "This phone could not remove the saved session. Try signing out again.",
      );
    }
    session = null;
    update({ user: null, hasSession: false });
  };
  const loadUser = async () => {
    const result = await api<{ user: Account | null }>("/api/me", "GET", undefined, session);
    if (result.user === null) throw new AccountError(expired, 401);
    if (
      !result.user ||
      typeof result.user.id !== "string" ||
      typeof result.user.email !== "string" ||
      typeof result.user.pending !== "boolean"
    )
      throw new AccountError("Account data could not be read. Please try again.");
    update({ user: result.user });
  };
  const perform = async (name: string, work: () => Promise<void>, notice = "") => {
    if (state.busy) return false;
    update({ busy: name, error: "", notice: "", retryAt: null });
    try {
      await work();
      update({ notice });
      return true;
    } catch (error) {
      let failure = error;
      if (error instanceof AccountError && error.status === 401) {
        update({ user: null });
        try {
          await clear();
        } catch (cleanupError) {
          failure = cleanupError;
        }
      }
      update({
        error: failure instanceof Error ? failure.message : "Please try again later.",
        retryAt: failure instanceof AccountError ? failure.retryAt : null,
      });
      return false;
    } finally {
      update({ busy: "", loading: false });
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
    async start() {
      if (started) return;
      started = true;
      await perform("restore", async () => {
        let stored: string | null;
        try {
          stored = await storage.read();
        } catch {
          throw new AccountError("This phone could not read the saved session. Try again.");
        }
        if (!stored) return;
        if (!validSession(stored)) {
          await clear();
          return;
        }
        session = stored;
        update({ hasSession: true });
        await loadUser();
      });
    },
    async reload() {
      if (!session) {
        started = false;
        return this.start();
      }
      return perform("reload", loadUser);
    },
    requestCode(email: string) {
      return perform("request", async () => {
        await api("/api/auth/request", "POST", { email: email.trim().toLowerCase() });
      });
    },
    verifyCode(email: string, code: string) {
      return perform("verify", async () => {
        const result = await api<{ session: string; expiresAt: number }>(
          "/api/auth/verify-code",
          "POST",
          { email: email.trim().toLowerCase(), code },
        );
        if (!validSession(result.session) || !Number.isFinite(result.expiresAt))
          throw new AccountError("The sign-in response could not be read. Request a new email.");
        try {
          await storage.write(result.session);
        } catch {
          // A consumed code must never leave a usable token only in memory.
          try {
            await api("/api/auth/logout", "POST", {}, result.session);
          } catch {
            /* best effort */
          }
          throw new AccountError(
            "This phone could not save your session. Request a new email to try again.",
          );
        }
        session = result.session;
        update({ hasSession: true });
        await loadUser();
      });
    },
    saveProfile(username: string) {
      return perform(
        "profile",
        async () => {
          await api("/api/friends/profile", "PUT", { username: username.trim() }, session);
          await loadUser();
        },
        "Profile saved.",
      );
    },
    signOut() {
      return perform(
        "logout",
        async () => {
          if (session) await api("/api/auth/logout", "POST", {}, session);
          await clear();
        },
        "You are signed out.",
      );
    },
    deleteAccount() {
      return perform(
        "delete",
        async () => {
          await api("/api/me", "DELETE", {}, session);
          await clear();
        },
        "Your account has been deleted.",
      );
    },
    dismissNotice() {
      update({ error: "", notice: "", retryAt: null });
    },
  };
}

export type SessionStore = ReturnType<typeof createSessionStore>;
