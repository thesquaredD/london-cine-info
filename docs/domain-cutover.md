# Readograph domain cutover

The final domain is `readograph.com`. This change prepares the service, metadata, email
sender and phone-app origin for that address. Merge only when the external setup below is
verified; the current production service stays on `london-cine.info` until deployment.

## Before merging

- Cloudflare zone for `readograph.com` is active. Its assigned nameservers are configured
  at Porkbun, and imported parking records have been replaced.
- Pages project `london-cine-info` has active `readograph.com` and `www.readograph.com`
  custom domains, with HTTPS valid on both. The apex and `www` CNAME records target
  `london-cine-info.pages.dev` and are proxied.
- Keep the existing verified `hello@mail.london-cine.info` sender. The sender display name,
  HTML branding and links say Readograph; this cutover does not move the sender domain or
  require a new Resend API key.
- Keep the existing PostHog managed reverse proxy at `works.london-cine.info`. The public
  production hostname changes, but proxy identity, project, event names and ingestion token
  remain unchanged. A proxy-domain migration can be done separately.
- Keep the old domain attached to the same Pages project for at least a year, and keep its
  Resend sender verified while previously queued deliveries can still be retried.
- Typecheck, lint, tests, website build, catalogue/website/account/analytics browser checks
  and both phone bundling exports pass. Browser email previews cover 600px and 390px.

External setup uses the existing accounts and project. The repository, Cloudflare project, D1/KV bindings, browser
storage key names, analytics event names, data schema and calendar event UIDs retain their
identities.

## Compatibility

Old page and data requests redirect permanently to the same path and query on the new
HTTPS origin. `www.readograph.com` redirects to the apex. Static routes remain static at
the destination; the host middleware does not alter their cache headers or content.

Old `/api/*` endpoints remain available on their original host. Redirecting an authenticated
API request across origins can drop cookies or bearer headers, and converting a POST to GET
can break a confirmation. The existing API keeps its normal same-origin and bearer-session
checks; no additional cross-origin allowance is introduced. Old email links first reach
their confirmation page at the new origin with their token intact. Any already-open old
confirmation page can still POST to the old API.

Users sign in again on the new domain because session cookies belong to their origin.
Signed-in cinema and calendar data remain in the existing database. Guest cinema choices,
browser display preferences and analytics choices belong to the old browser origin and do
not move automatically; review them on the new site. Calendar UIDs deliberately retain
their old suffix to avoid creating duplicate calendar events.

## Deployment and verification

The Deploy workflow still applies migrations and verifies the exact deployed revision,
changelog, uncached catalogue manifest, every named catalogue asset and readable film/search
output. It checks the new domain, old domain and immutable deployment URL. The additional
legacy HEAD checks require a 301 with an exact destination for page, filter, old sign-in,
unsubscribe and catalogue links. They never redeem a real token. The deployment receipt is
written only after those checks pass.

After deployment, verify sign-in on the new host, an old sign-in link, unsubscribe confirmation,
account cinema/calendar data, analytics opt-out and one consented analytics visit. Use a
controlled inbox for email rendering checks; do not send a digest batch to test a template.

If external setup is incomplete, keep the PR unmerged. A rollback restores the previous
revision/configuration on the same Pages project; do not delete either domain or database.
