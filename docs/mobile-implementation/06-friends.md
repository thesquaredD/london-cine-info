# 06 — Friends and ad hoc comparisons

Execute after plan 05. Requires 01A's identity-safe API, 01B's own list and plan 03's shared
eligibility/navigation command. Read the [shared contract](README.md). Keep relationship,
public-list and Films integration work reviewable as separate slices.

## Required result

**Approved design (18 December 2026, redesigned after review):** boards _06 · Friends_ to
_06 · No friends yet_ on the [design canvas](https://claude.ai/artifact/7s9AWLXM8yA9EofancXkjY). They replace the earlier compare-first
layout. The pattern follows common social apps: your friends first, requests one tap away,
and comparison as an explicit action.

| Screen                  | What it shows                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Friends (tab root)      | An add-person button in the header (opens Add friend). A **Friend requests** row with a count badge, shown only when there are requests. **Your friends · N**: one row per accepted friend with an initial avatar, username and "N films you both want to see" (or "Hasn't connected Letterboxd yet"), opening that friend. A footer button **Find a film together**. |
| Friend requests         | **Received · N** with Accept and Decline under each name; **Sent · N** with Cancel.                                                                                                                                                                                                                                                                                   |
| Add friend              | A Readograph username field and Send request. **Your username** with a Share action (system share sheet, plain text; no invite links).                                                                                                                                                                                                                                |
| A friend                | Avatar, username and the friend's last import date. **You both want to see · N** with the first three films as ordinary film rows, **See all N films**, **Compare with more friends** (opens Find a film together with this friend ticked) and a quiet **Remove friend** at the bottom, which asks for confirmation.                                                  |
| Find a film together    | A bottom sheet built like Filters: heading with a live film count, **Who's coming** with You and each friend as tickable rows (friends without an imported list are disabled with the reason), **+ Add someone by Letterboxd username** for people not on Readograph, then **On everyone's list** / **On anyone's list**, and a Reset / Show N films footer.          |
| Films with a comparison | One ordinary removable chip in the Films chip row, beside Clear all, as for Today: "With sam_reads", or "With 3 people" for more.                                                                                                                                                                                                                                     |
| No friends yet          | "Find a film together", Add a friend, and Compare Letterboxd watchlists for comparing public lists without friends or an account.                                                                                                                                                                                                                                     |

Public Letterboxd comparisons are ad hoc: adding one does not send a friend request, import
it into the reader's own account or persist it across app restarts. On everyone's list means
membership in every ticked list; On anyone's list means membership in at least one ticked list,
including the reader's own list on the same terms. You is ticked by default when the reader has
a usable list and can be unticked. Show N films and See all open Films home and clear search
and other filters.

## Code and endpoints

- `src/lib/friends.ts`, `src/components/{friends,friends-page}.tsx`: existing behaviour and
  failure-recovery reference. Port native state/UI, not browser storage/hooks. Re-check the
  website's special handling of Mine before copying logic: the agreed mobile Anyone mode
  treats Mine as another selected source, not an additional mandatory intersection.
- `packages/core/src/{friends,friends-response}.ts`: usernames, limits and response readers.
  Reuse `readFriends`, `readFriendMutation`, `readFriendLists`, `readPublicPage`, `readMatches`.
- `server/friends.ts`, `server/public-watchlists.ts`: authoritative contracts and limits.
- `GET /api/friends` → appUsername, friendsDigest, friends (pending/accepted, direction).
- `POST /api/friends { username }`: send request by Readograph username, not email/Letterboxd.
- `PUT /api/friends { id }`: accept an incoming request; id is the other user's ID.
- `DELETE /api/friends { id }`: decline/cancel/remove the relationship as appropriate.
- `POST /api/friends/watchlists { ids }`: imported lists for selected accepted friends only;
  maximum 20 selected lists. A changed relationship can return 409. Never query private lists
  by a guessed user ID or treat outgoing requests as access grants.
- `POST /api/watchlists/public { username, page }`: public, paginated ad hoc list. No auth is
  required by the endpoint, but public writes still need Origin. Server-side rate limits,
  caching and upstream fetching stay authoritative.
- `POST /api/friends/matches { slugs }`: aggregate overlap from accepted friends, independent
  of explicit selection. It is optional display context, not a substitute for fetching the
  selected lists and implementing Everyone/Anyone correctly.

## 06A — Saved friendships

1. Replace the Friends placeholder with the approved Friends root, Friend requests, Add friend
   and friend screens. Use native stack pushes for requests, Add friend and a friend. Include
   group counts and the No friends yet state, not example accounts. A signed-out reader sees
   sign-in guidance plus the public comparison action. A reader without a Readograph username
   is directed to Profile before Add friend or Share.
   "N films you both want to see" uses the reader's own list and that friend's list under plan
   03's eligibility (screening films only); hide the count while either list is unavailable.
2. Build a resource store with validated reads, mutation locks and authentication generation.
   Retain last-good same-account data on a temporary failure. Refresh on foreground/focus
   and after mutations. Do not poll indefinitely while Friends is off screen.
3. Support send, accept, decline, cancel and remove through the existing endpoints. Use
   native confirmation for removing an accepted friend. Handle duplicate/self/unknown-user,
   limit, 409 and deleted/unavailable relationships. Preserve entered usernames on failure;
   a pending request is not an accepted friendship. Refresh after a stale mutation result.
4. Fetch only selected accepted-friend watchlists. Explain missing first imports and label
   usable stale lists. A genuinely imported empty list is selectable and has normal set
   semantics; an unavailable list must not masquerade as a successful empty import.
5. On removal/revocation invalidate affected selections and comparison results. A 409 must
   offer reload/reselection, not show data from a friendship that is no longer accepted.
   Sign-out/deletion/account change clears all private friend/list state and pending reads.

Test the real isolated D1 flow with multiple local accounts: request → accept → compare data
access; outgoing/incoming distinctions; revoke during read; duplicate request; wrong ID;
rejected accept; failed removal/retry and stale replies after identity replacement.

## 06B — Ad hoc public lists and selection state

1. Offer the public Letterboxd username input inside Find a film together (**+ Add someone
   by Letterboxd username**), separate from Add friend; it adds a tickable row for this session.
   Read every page through the existing public endpoint. Never scrape Letterboxd directly
   from the phone or put a public username into `/api/me` as a side effect of comparison.
2. Normalise/validate usernames with core helpers and responses with `readPublicPage`.
   Fetch sequentially, honour Retry-After with a cancellable timer, and bound retries/work to
   the service's pagination and list-size limits. Detect page/count changes, duplicate pages,
   incomplete imports and malformed/blocked responses. A cancelled/failed replacement does
   not publish a partial list as complete or erase a previous good ad hoc snapshot.
3. Keep ad hoc lists and selection state in memory for this app session. Navigating to Films
   and back preserves them. Removing an ad hoc source, closing the process or changing
   account removes its data. Offer remove/cancel; do not create saved friends or server-side
   preferences. Server cache behaviour remains unchanged.
4. Implement a pure comparison selector with explicit source identities and data readiness.
   De-duplicate sources and slugs; use the existing 20-list selection limit including Mine
   and temporary sources. Everyone is set intersection; Anyone is union. Mine defaults on
   for a reader with a usable own list. Otherwise show setup guidance and allow comparison
   using available public sources; never silently replace an unavailable selected list with
   All or an empty successful list. Zero selected lists prompts selection rather than
   returning the entire catalogue. Keep genuine-empty results distinct from missing data.
5. Make On everyone's list / On anyone's list a two-option radio group, and You and each
   source an accessible checkbox row in the sheet. Keep reading and
   import progress factual and cancellable; no invented percentage/ETA. The existing email
   preference lives in Settings from plan 05, so avoid a second independently managed copy.

Tests: two/three-source intersections/unions; Mine off/on in both modes; empty, unavailable,
stale and duplicate sources; invalid slugs; no selected lists; limit; pagination success,
changing page/count and cancellation; 429 retry; upstream failure; public-only guest use;
account switch and process restart clear ad hoc lists.

## 06C — Films comparison integration

1. Extend plan 03's explicit Films-home command with a comparison intent. Clear search and
   all other positive/excluded/personal filters, preserving sort/display/List-Posters; set
   page/scroll to the beginning. Keep the comparison source/mode snapshot in memory and
   navigate to Films. Discover stores remain untouched.
2. Extend the common eligibility adapter with comparison membership. Apply it before film,
   event, Radar and facet/year counting using the same protections as plan 03. Recompute when
   mode, source lists, own import, selected friendship or authentication generation changes.
   Keep global Radar qualification/counts independent of the personal subset.
3. Display the comparison as one ordinary chip in the Films chip row ("With sam_reads" or
   "With N people"); its × and Clear all remove it, and tapping the chip reopens Find a film
   together with the current selection. It is independent of the My watchlist
   filter. Mine's membership inside a comparison is not an additional `ViewState.watchlist`
   intersection; this is essential for Anyone. Own-watchlist markers still mean the reader's
   own membership, not every comparison match. Hide watchlist ratings follows the actual own
   filter rule from plan 05, not comparison source inclusion.
4. Mode/source edits update the active comparison intentionally; clearing the comparison or
   Reset all restores ordinary Films. If selected data becomes unavailable/revoked, show
   recovery instead of temporarily exposing all films. Keep comparisons private/session-only;
   standard Share film continues producing the clean public film URL without selected names,
   account IDs, private slugs or bearer/session details.

## Device evidence and completion

Before/after: Friends placeholder, request groups, add/accept/cancel/remove, ad hoc read/error,
Everyone/Anyone selection with Mine, Films comparison chip/results/clear and unavailable-list
recovery. Include keyboard, 1.6× text, Back to the correct destination and TalkBack focus.
Use local real APIs for relationships and a controlled public-list response harness for
pagination/failure without repeated external scraping. Identify live-public-list checks as
pending unless separately authorised and observed.

Run [shared checks](README.md#required-verification-for-every-implementation-pr) per slice.
Use gated public fragments `mobile-friend-requests`, `mobile-public-comparisons` and
`mobile-friend-film-filters`. Keep `mobile-app` false.
