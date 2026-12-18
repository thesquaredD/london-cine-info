import { validCalendarInput, type CalendarInput } from "@readograph/core/calendar";
import type { Showtime, Venue } from "@readograph/core/data";

const DAY = 86_400_000;
/** The account service rejects control characters other than tab and line breaks. */
const clean = (text: string, length: number) => {
  // eslint-disable-next-line no-control-regex -- removing control characters is the point.
  const kept = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
  if (kept.length <= length) return kept;
  // Never cut a surrogate pair in half: a lone high surrogate becomes U+FFFD in the .ics file.
  const last = kept.charCodeAt(length - 1);
  return kept.slice(0, last >= 0xd800 && last <= 0xdbff ? length - 1 : length);
};

/**
 * The one screening-to-CalendarInput builder, used by film details and Events (plan 04A).
 *
 * - `start` is the exact UTC instant from the catalogue, never a parsed London display time.
 * - `screen` is the raw catalogue value: it is part of the screening's identity
 *   (`screeningKey`). Display labels come from `screenLabel` only.
 * - `end` is estimated only from a known positive runtime, and only when the result passes the
 *   service's 24-hour limit; otherwise it stays null (unknown), never invented.
 *
 * Returns null when the catalogue row cannot make a valid input (for example, a booking link
 * the service would reject), so the caller can disable Save instead of sending it.
 */
export function calendarInput(
  film: { id: string; title: string; runtime: number | null | undefined },
  row: Pick<Showtime, "venue" | "time" | "bookingUrl" | "screen" | "notes" | "formats">,
  venue: Pick<Venue, "name" | "address"> | undefined,
): CalendarInput | null {
  const runtime = film.runtime && film.runtime > 0 ? film.runtime * 60_000 : null;
  const input: CalendarInput = {
    filmId: film.id,
    title: clean(film.title, 500),
    venueId: row.venue,
    venueName: clean(venue?.name || row.venue, 300),
    address: clean(venue?.address ?? "", 1000),
    start: row.time,
    end: runtime && runtime <= DAY ? Math.round(row.time + runtime) : null,
    bookingUrl: row.bookingUrl,
    screen: row.screen,
    notes: row.notes === null ? null : clean(row.notes, 2000),
    formats: row.formats.filter((format) => !/[\r\n]/.test(format)).slice(0, 31),
  };
  return validCalendarInput(input) ? input : null;
}
