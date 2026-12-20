export const SIGN_IN_RETURN_STORAGE = "readograph.sign-in-return.v1";
/** Where sign-in lands by default. */
export const SIGN_IN_DEFAULT = "/watchlist";
/**
 * The only places sign-in may return to. A fixed list, never a value from a URL, so the
 * sign-in link cannot be made to send a reader to another site.
 */
const RETURNS = ["/account#delete"] as const;
export type SignInReturn = (typeof RETURNS)[number];
/** Sign-in links expire after 15 minutes; a remembered return lasts no longer. */
const RETURN_TTL_MS = 15 * 60 * 1000;

/** The return a sign-in started on this page should use, or null for the default. */
export function signInReturnFor(url: { pathname: string; hash: string }): SignInReturn | null {
  const path = `${url.pathname}${url.hash}`;
  return RETURNS.find((allowed) => allowed === path) ?? null;
}

/** Remembers (or forgets, with null) where the next sign-in in this browser should land. */
export function rememberSignInReturn(path: SignInReturn | null, now = Date.now()) {
  try {
    if (path) localStorage.setItem(SIGN_IN_RETURN_STORAGE, JSON.stringify({ path, at: now }));
    else localStorage.removeItem(SIGN_IN_RETURN_STORAGE);
  } catch {
    // Without storage, sign-in lands on the default page.
  }
}

/** Reads and forgets the remembered return; anything unknown or stale gives the default. */
export function takeSignInReturn(now = Date.now()): string {
  try {
    const raw = localStorage.getItem(SIGN_IN_RETURN_STORAGE);
    localStorage.removeItem(SIGN_IN_RETURN_STORAGE);
    const value: unknown = JSON.parse(raw ?? "null");
    if (value && typeof value === "object") {
      const { path, at } = value as { path?: unknown; at?: unknown };
      const fresh = typeof at === "number" && at <= now && now - at <= RETURN_TTL_MS;
      const known = RETURNS.find((allowed) => allowed === path);
      if (fresh && known) return known;
    }
  } catch {
    // Unreadable storage or a damaged value: use the default.
  }
  return SIGN_IN_DEFAULT;
}
