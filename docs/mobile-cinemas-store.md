# Mobile cinema persistence boundary

`mobile/src/cinemas/store.ts` is an injected, nonvisual persistence state machine. Plan 02B
mounts it through `mobile/src/cinemas/provider.tsx` (see "My cinemas" in `docs/mobile.md`). It implements the store portion of mobile plan 02A independently of
the authenticated resource boundary. The website and current app behaviour are unchanged.

## Adapter contract

- Bind `CinemaStorage.read/write` to AsyncStorage using `CINEMA_STORAGE`. A write resolves only
  once persisted. The store validates and de-duplicates the JSON guest record.
- Inject an SDK-supported UUID factory. A generated identity is persisted before the first
  merge. A failed storage read never generates a replacement identity. Corrupt JSON/shape from a
  successful read is repaired to an empty record, persisted before any merge so old invalid
  choices cannot be reapplied to the account.
- Call `start()` for guest hydration. Subscribe/getState follow useSyncExternalStore's model.
- Call `setAccount({ userId, generation, request })` on every auth generation change, including
  reauthentication as the same user. Call `setAccount(null)` on sign-out/expiry/deletion.
  Hide snapshots whose userId/authGeneration differs from the live session even before the
  effect updating this store runs.
- `request` accepts only path/method/body and must be bound to the supplied identity/generation.
  It must verify that generation before dispatch and use the session layer's 401/late-reply
  protections. Do not pass an unguarded client that dynamically picks up a different account's
  token before the React account-change effect runs. The forthcoming session adapter uses
  `request(path, method, body, { expectedAuthGeneration: capturedGeneration })` to check this
  before network dispatch. Keep this store's resource epochs as well. No raw token belongs here.
- Account versions stay in memory. The first successful merge POST establishes a receipt using
  the stable guest identity; subsequent reads use GET. Each account/session generation repeats
  the receipt-safe POST, so server removals remain authoritative across reauthentication.

## Drafts and failure recovery

`edit(venues)` creates a provisional selection. `save()` acknowledges it only after a successful
storage write or versioned account PUT. Failed saves keep the draft; `retry()` retries it without
advancing the acknowledged version. `reload()` does not overwrite dirty choices. A 409 requires
`discardAndReload()` to fetch the new authoritative version and explicitly discard the draft;
a failed reload preserves it. Save/edit are guarded while a mutation is in progress.

Guest choices and failed guest drafts remain separate from account choices. Unknown but valid
venue IDs are retained. Empty sets stay empty; the future filter adapter must never interpret
them as All cinemas. Snapshots contain a frozen venue-array copy.

If local storage cannot establish a stable merge identity, account loading uses GET and allows
versioned account saves. The storage warning remains visible. It never POSTs a fresh unstable
identity that could re-add an account removal. Once storage recovers, a receipt-safe merge can
run. Guest writes are serialised with their acknowledgement so a subsequent merge sees the
latest successfully persisted guest choices. Old account replies cannot change a replacement
account's snapshot.

## Integration work (done in 02B)

A dependent PR must provide the React/AsyncStorage/auth-generation adapter, route central
session expiry through it, and verify merges/conflicts against isolated real Functions/D1.
The later picker/filter PR must implement the explanation, distance/borough ordering, optional
location, selected-venue editing, explicit save/cancel and the return to Filters with My cinemas
selected. Neither provider wiring nor the picker, filter eligibility, location or UI is part of
this store PR. No new emulator/physical-phone/iOS verification is claimed here.
