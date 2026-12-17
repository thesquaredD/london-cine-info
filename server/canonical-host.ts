import { LEGACY_SITE_HOST, SITE_HOST } from "@readograph/core/site";

/** Old pages/data move permanently; APIs remain callable on their original host. */
export function canonicalRedirect(request: Request): Response | null {
  const url = new URL(request.url);
  if (![LEGACY_SITE_HOST, `www.${LEGACY_SITE_HOST}`, `www.${SITE_HOST}`].includes(url.hostname))
    return null;
  // Redirecting authenticated API calls across hosts discards credentials. Keeping the old
  // API also lets already-open pages finish sign-in/unsubscribe confirmation POSTs safely.
  // The API continues enforcing its own same-origin and bearer-session checks.
  const legacy = url.hostname === LEGACY_SITE_HOST || url.hostname === `www.${LEGACY_SITE_HOST}`;
  if (legacy && (url.pathname === "/api" || url.pathname.startsWith("/api/"))) return null;
  url.protocol = "https:";
  url.hostname = SITE_HOST;
  url.port = "";
  url.username = "";
  url.password = "";
  return new Response(null, {
    status: request.method === "GET" || request.method === "HEAD" ? 301 : 308,
    headers: { Location: url.href, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}
