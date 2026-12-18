import type { CalendarScreening } from "@readograph/core/calendar";
import { londonDate } from "@readograph/core/filters";

export type AgendaView = "upcoming" | "past";
export type AgendaDay = { date: string; screenings: CalendarScreening[] };

/**
 * Account → Calendar's agenda (plan 04A): Upcoming is `start > now`, soonest first; Past is
 * `start <= now`, most recent first. Days are London dates, so a 00:30 screening belongs to
 * the day it is printed on whatever the phone's own time zone.
 */
export function agendaDays(
  screenings: readonly CalendarScreening[],
  view: AgendaView,
  now: number,
): AgendaDay[] {
  const rows = screenings
    .filter((item) => (view === "upcoming" ? item.start > now : item.start <= now))
    .sort((a, b) =>
      view === "upcoming"
        ? a.start - b.start || a.id.localeCompare(b.id)
        : b.start - a.start || a.id.localeCompare(b.id),
    );
  const days: AgendaDay[] = [];
  for (const item of rows) {
    const date = londonDate(new Date(item.start));
    const last = days.at(-1);
    if (last?.date === date) last.screenings.push(item);
    else days.push({ date, screenings: [item] });
  }
  return days;
}

/** The next instant at which an upcoming screening moves into Past, or null. */
export function nextBoundary(screenings: readonly CalendarScreening[], now: number): number | null {
  let next: number | null = null;
  for (const item of screenings)
    if (item.start > now && (next === null || item.start < next)) next = item.start;
  return next;
}

// One field per formatter: engines disagree on the commas of a combined weekday-date format.
const part = (option: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { ...option, timeZone: "Europe/London" });
const weekdayFormat = part({ weekday: "long" });
const dayFormat = part({ day: "numeric" });
const monthFormat = part({ month: "long" });
const timeFormat = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Europe/London",
});

/** "Saturday, 26 December", with the year when it is not the current London year. */
export function agendaHeading(date: string, now: number): string {
  const noon = new Date(`${date}T12:00:00Z`);
  const year = date.slice(0, 4);
  const heading = `${weekdayFormat.format(noon)}, ${dayFormat.format(noon)} ${monthFormat.format(noon)}`;
  return year === londonDate(new Date(now)).slice(0, 4) ? heading : `${heading} ${year}`;
}

/** "20:00" in London. */
export function agendaTime(start: number): string {
  return timeFormat.format(start);
}
