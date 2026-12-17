/**
 * The website's host. This file is the one place the domain is written: the website's
 * analytics and metadata and the app's API base, catalogue, share links, privacy and
 * What's new links all derive from it. Change it here when the domain changes.
 */
export const SITE_HOST = "readograph.com";
export const SITE_ORIGIN = `https://${SITE_HOST}`;

/** The previous public host remains available for redirects and older API clients. */
export const LEGACY_SITE_HOST = "london-cine.info";
/** Keep the existing verified sender while the public website moves. */
export const EMAIL_FROM = `Readograph <hello@mail.${LEGACY_SITE_HOST}>`;
