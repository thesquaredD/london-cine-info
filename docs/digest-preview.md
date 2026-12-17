# Readograph email previews

The digest retains the chosen direction B: eight film cards, compact overflow/sold-out
entries, and the optional friends section. Its masthead uses the same approved letter-board
image as the phone app; walnut, ivory, curtain red and brass come from Picturehouse tokens.
Email body text is 16px with a 14px floor. Inline styles and Arial fallbacks work without
loading web fonts. Images have alternatives, and the full plain-text version remains.

The sign-in message uses the same header and colours, with a website link, six-digit phone
code and the existing 15-minute expiry. Styling does not change token or delivery behaviour.
Stored pending digest payloads remain unchanged when retried; the old sender must stay
verified until old deliveries have cleared.

Generate samples after building catalogue data (fixture data is sufficient):

```sh
npx tsx scripts/preview-digest.ts .cache/digest-sample.html 2026-10-04T13:29:00Z --friends
```

The preview uses arbitrary public catalogue films, never account watchlists. It does not
query accounts or send email. Its unsubscribe token is deliberately invalid. `SITE_URL`
can point the preview's links/assets to a local server; production defaults come from
`@readograph/core/site`.

Chromium layout checks at 600px and 390px verify overflow, image loading, text size and
links with normal and long titles, friends, sold-out entries and sign-in. Actual Gmail,
Outlook and Apple Mail delivery/rendering still need a controlled inbox check; browser
screenshots are not a substitute.

The October screenshots below record the previous template:

![Previous digest at 600px](digest-preview-600.png)

![Previous digest at 390px](digest-preview-390.png)
