import { expect, it } from "vitest";
import { canonicalRedirect } from "./canonical-host";

it.each([
  "/",
  "/film/123/a-film/",
  "/catalogue.json",
  "/data/films.hash.json",
  "/auth/verify?token=existing",
  "/unsubscribe?token=existing",
  "/watchlist?venue=abc&day=today&not_genre=horror",
])("preserves old links at %s without consuming a token", (path) => {
  const response = canonicalRedirect(new Request(`https://london-cine.info${path}`))!;
  expect(response.status).toBe(301);
  expect(response.headers.get("Location")).toBe(`https://readograph.com${path}`);
  expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
});

it("keeps API methods, cookies and bearer sessions on the original host", () => {
  for (const path of ["/api/auth/verify", "/api/unsubscribe", "/api/calendar", "/api/me"])
    expect(
      canonicalRedirect(
        new Request(`https://london-cine.info${path}`, {
          method: "POST",
          headers: { Cookie: "__Host-session=existing", Origin: "https://london-cine.info" },
          body: "{}",
        }),
      ),
    ).toBeNull();
  expect(
    canonicalRedirect(
      new Request("https://london-cine.info/api/me", {
        headers: { Authorization: "Bearer existing" },
      }),
    ),
  ).toBeNull();
});

it("does not redirect previews, local development or the canonical host", () => {
  for (const origin of [
    "https://readograph.com",
    "http://localhost:5173",
    "https://preview.london-cine-info.pages.dev",
  ])
    expect(canonicalRedirect(new Request(origin))).toBeNull();
});

it("canonicalises www and cannot turn a network-path URL into an open redirect", () => {
  expect(
    canonicalRedirect(new Request("https://www.readograph.com/api/me"))!.headers.get("Location"),
  ).toBe("https://readograph.com/api/me");
  expect(
    canonicalRedirect(
      new Request("https://www.readograph.com//elsewhere.test/path?q=1"),
    )!.headers.get("Location"),
  ).toBe("https://readograph.com//elsewhere.test/path?q=1");
});
