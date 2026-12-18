# Authenticated resource requests

`useSession()` exposes `store.request<T>(path, method?, body?, options?)` and a non-secret
`authGeneration` snapshot. Tokens remain inside the session store. Requests support only
relative `/api/` endpoints, use the existing client timeout/transport, and run independently
of profile/auth mutation busy state.

Resource providers must bind requests to the generation their snapshot belongs to. A React
effect can run after the session has changed; an unbound callback could then use the new
account's token for an old resource store. Capture the generation when setting up that
resource identity and pass it with every call:

```ts
const generation = sessionStore.getState().authGeneration;
const data = await sessionStore.request<Cinemas>("/api/cinemas", "GET", undefined, {
  signal: controller.signal,
  expectedAuthGeneration: generation,
});
if (generation !== sessionStore.getState().authGeneration) return;
// Also verify the resource's own operation generation before committing data.
```

Observe session identity/generation changes to clear private resource snapshots and abort
work. Keep resource data, loading/errors and mutation locks in the resource store. Never
persist a copy of the token or assume user ID alone identifies an authentication lifetime:
signing into the same account again has a new generation.

Cancelled, obsolete and stale-generation calls reject with `AccountRequestCancelled`
(`name: "AbortError"`). Discard them without an alert. Network/validation errors belong to
the calling resource. A current-session 401 expires the session centrally; a late 401 cannot
clear a replacement session. Expiry waits for an existing auth/profile operation to finish
and rechecks the generation before clearing storage. Auth/profile methods use the underlying
API directly so they never wait on their own resource request.

`createAccountApi` accepts a dynamic analytics-header getter as its third argument. It is
read on each call and defaults to `X-Analytics-Enabled: 0`. Consent integration can inject a
getter later; the provider currently retains the default. The existing first four API call
arguments remain valid, with optional cancellation options in the fifth position.
