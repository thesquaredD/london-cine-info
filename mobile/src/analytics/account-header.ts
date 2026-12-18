import type { ConsentStore } from "./consent";

/**
 * The `X-Analytics-Enabled` header for every account API request, read per request by the
 * session provider (`src/session/provider.tsx`).
 *
 * It is always "0" for now, whatever the reader's analytics choice. With "1" the server records
 * its own events (sign-in, watchlist, email and account changes, deletion) under
 * `account:<user id>`, which contradicts the Settings promise that no event is tied to an
 * account. Pending the maintainer's decision (docs/mobile.md, "Analytics consent"); to let
 * server-side events follow the choice, make this return `() => consent.header()`.
 */
export function accountAnalyticsHeader(
  consent: ConsentStore,
): () => { "X-Analytics-Enabled": "0" | "1" } {
  void consent;
  return () => ({ "X-Analytics-Enabled": "0" });
}
