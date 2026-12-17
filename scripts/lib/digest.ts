import {
  emailFrame,
  emailTheme,
  escapeEmail as escape,
  safeEmailUrl as safeUrl,
} from "../../server/email-template";
import type { Film, FilmShowtimes, Showtime, Venue } from "@readograph/core/data";
import { letterboxdSlug } from "@readograph/core/account";
import { addDays, londonDate } from "@readograph/core/filters";

export type Alert = {
  slug: string;
  sent_at: number;
  last_screening_at: number;
  absent_since?: number | null;
};
export type DigestFilm = {
  film: Film;
  slug: string;
  screenings: Showtime[];
  lastScreeningAt: number;
};
export type Digest = {
  cards: DigestFilm[];
  also: DigestFilm[];
  later: DigestFilm[];
  count: number;
  today: string;
  shared?: { entry: DigestFilm; usernames: string[]; friendCount: number }[];
};

// now and alert timestamps are seconds; showtime timestamps are milliseconds.
// The window includes London's date ten days ahead, even across a DST change.
export async function digestFilms(
  films: Film[],
  watchlist: Set<string>,
  alerts: Alert[],
  now: number,
  loadShowtimes: (id: string) => Promise<FilmShowtimes>,
): Promise<Digest> {
  const today = londonDate(new Date(now * 1000));
  const end = addDays(today, 10);
  const previous = new Map(alerts.map((alert) => [alert.slug, alert.last_screening_at]));
  const bySlug = new Map<string, DigestFilm>();
  for (const film of films) {
    const slug = letterboxdSlug(film.ra.lb?.url);
    if (!slug || !watchlist.has(slug)) continue;
    const data = await loadShowtimes(film.id);
    const screenings = Object.values(data.days)
      .flat()
      .filter((row) => row.time > now * 1000);
    const entry = bySlug.get(slug) ?? { film, slug, screenings: [], lastScreeningAt: 0 };
    entry.screenings.push(...screenings);
    bySlug.set(slug, entry);
  }
  const chosen: DigestFilm[] = [],
    later: DigestFilm[] = [];
  for (const entry of bySlug.values()) {
    entry.screenings = [
      ...new Map(
        entry.screenings.map((row) => [
          JSON.stringify([row.time, row.venue, row.bookingUrl, row.formats, row.screen]),
          row,
        ]),
      ).values(),
    ].sort((a, b) => a.time - b.time);
    const window = entry.screenings.filter((row) => londonDate(new Date(row.time)) <= end);
    if (!window.length) {
      if (entry.screenings.length) later.push(entry);
      continue;
    }
    const lastScreeningAt = Math.floor(window[window.length - 1]!.time / 1000);
    if (lastScreeningAt <= (previous.get(entry.slug) ?? 0)) continue;
    chosen.push({ ...entry, screenings: window, lastScreeningAt });
  }
  const soonest = (a: DigestFilm, b: DigestFilm) =>
    a.screenings[0]!.time - b.screenings[0]!.time || a.film.ti.localeCompare(b.film.ti);
  chosen.sort(soonest);
  later.sort(soonest);
  const available = chosen.filter((entry) => entry.screenings.some((row) => !row.soldOut));
  const cards = available.slice(0, 8);
  const cardSlugs = new Set(cards.map((entry) => entry.slug));
  return {
    cards,
    also: chosen.filter((entry) => !cardSlugs.has(entry.slug)),
    later,
    count: chosen.length,
    today,
  };
}

export type ScreeningLine = {
  label: string;
  url: string;
  formats: string[];
  notes: string | null;
  soldOut: boolean;
  count: number;
  time: number;
};
const shortDate = (time: number) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    weekday: "short",
    day: "numeric",
  }).format(new Date(time));
const clock = (time: number) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(time));
const shortNote = (note: string | null) =>
  note && (note.length > 36 ? `${note.slice(0, 35)}…` : note);
export function screeningLines(entry: DigestFilm, venues: Venue[]): ScreeningLine[] {
  const byId = new Map(venues.map((venue) => [venue.id, venue]));
  const groups = new Map<string, Showtime[]>();
  for (const row of entry.screenings) {
    const group = byId.get(row.venue)?.group;
    if (!group) continue;
    const key = group;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const collapsed = new Set<Showtime>();
  const lines: ScreeningLine[] = [];
  for (const rows of groups.values()) {
    const count = new Set(rows.map((row) => row.venue)).size;
    if (count < 3) continue;
    rows.forEach((row) => collapsed.add(row));
    const first = rows[0]!,
      last = rows[rows.length - 1]!;
    const dates = [...new Set(rows.map((row) => londonDate(new Date(row.time))))];
    const daily =
      dates.length > 1 && dates.every((date, i) => i === 0 || date === addDays(dates[i - 1]!, 1));
    const span =
      dates.length > 1 ? `${shortDate(first.time)}–${shortDate(last.time)}` : shortDate(first.time);
    lines.push({
      label: `${daily ? `Daily (${span})` : span} · ${count} ${byId.get(first.venue)!.group} cinemas`,
      url: "",
      formats: [...new Set(rows.flatMap((row) => row.formats))],
      notes: rows.every((row) => row.notes === first.notes) ? shortNote(first.notes) : null,
      soldOut: rows.every((row) => row.soldOut),
      count: rows.length,
      time: first.time,
    });
  }
  for (const row of entry.screenings) {
    if (collapsed.has(row)) continue;
    lines.push({
      label: `${shortDate(row.time)} · ${clock(row.time)} — ${byId.get(row.venue)?.name ?? "Cinema"}`,
      url: row.bookingUrl,
      formats: row.formats,
      notes: shortNote(row.notes),
      soldOut: row.soldOut,
      count: 1,
      time: row.time,
    });
  }
  return lines.sort((a, b) => a.time - b.time);
}
function displayFormats(formats: string[]): string[] {
  const labels: Record<string, string> = {
    "4k": "4K",
    "4dx": "4DX",
    imax: "IMAX",
    "3d": "3D",
    screenx: "ScreenX",
  };
  return [
    ...new Set(
      formats
        .filter((format) => !["standard", "2d"].includes(format.toLowerCase()))
        .map((format) => labels[format.toLowerCase()] ?? format),
    ),
  ];
}
export const digestSubject = (digest: Digest) =>
  digest.count
    ? `${digest.count} of your watchlist films screen in London this week`
    : `${digest.shared?.length ?? 0} films you and your friends can see in London`;
const filmUrl = (entry: DigestFilm, base: string) =>
  `${base}/watchlist?q=${encodeURIComponent(entry.film.ti)}`;
const info = (film: Film) =>
  [film.di.map((person) => person.name).join(", "), film.ye, film.ru ? `${film.ru} min` : null]
    .filter(Boolean)
    .join(" · ");
const flag = (entry: DigestFilm, today: string) => {
  const date = londonDate(new Date(entry.screenings[0]!.time));
  return date === today ? "Tonight" : date === addDays(today, 1) ? "Tomorrow" : "";
};
const laterText = (digest: Digest) =>
  digest.later.length
    ? `${digest.later.length} more of your films have later dates (${digest.later
        .slice(0, 5)
        .map(
          (entry) =>
            `${entry.film.ti} — ${new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" }).format(new Date(entry.screenings[0]!.time))}`,
        )
        .join("; ")}). They appear the week they screen.`
    : "";
export function digestText(
  digest: Digest,
  venues: Venue[],
  base: string,
  unsubscribe: string,
): string {
  const parts = [
    "Readograph — London cinema listings",
    digestSubject(digest),
    "Screenings in the next ten days:",
  ];
  if (digest.shared?.length)
    parts.push(
      "See something with friends",
      `${digest.shared.length} films on your watchlist are also on your friends’ lists and screening in the next ten days.`,
      ...digest.shared.slice(0, 6).map(
        ({
          entry,
          usernames,
          friendCount,
        }) => `${entry.film.ti} — with ${usernames.map((u) => `@${u}`).join(", ")}${friendCount > usernames.length ? ` and ${friendCount - usernames.length} more friends` : ""}
${screeningLines(entry, venues)[0]?.label ?? ""}
${filmUrl(entry, base)}`,
      ),
      `View shared films: ${base}/watchlist?friends=1`,
    );
  for (const entry of digest.cards) {
    const lines = screeningLines(entry, venues);
    const shown = lines.slice(0, 4);
    const remaining = entry.screenings.length - shown.reduce((sum, line) => sum + line.count, 0);
    parts.push(
      `${entry.film.ti}${flag(entry, digest.today) ? ` · ${flag(entry, digest.today)}` : ""}\n${info(entry.film)}\n${filmUrl(entry, base)}\n${shown.map((line) => [line.label, ...displayFormats(line.formats), line.notes, line.soldOut ? "Sold out" : "", line.url].filter(Boolean).join(" · ")).join("\n")}${remaining ? `\n+${remaining} more screenings` : ""}`,
    );
  }
  if (digest.also.length)
    parts.push(
      "Also in the next ten days",
      ...digest.also.map(
        (entry) =>
          `${entry.film.ti} — ${screeningLines({ ...entry, screenings: entry.screenings.slice(0, 1) }, venues)[0]!.label}${entry.screenings.every((row) => row.soldOut) ? " · Sold out" : ""}\n${filmUrl(entry, base)}`,
      ),
    );
  parts.push(
    laterText(digest),
    `Screening data from Clusterflick: https://clusterflick.com\nAvailability can change; confirm with the cinema.`,
    `Unsubscribe: ${unsubscribe}\nChange the day: ${base}/account#emails\nPrivacy: ${base}/privacy`,
  );
  return parts.filter(Boolean).join("\n\n");
}

const c = emailTheme;
const link = (label: string, url: string) =>
  safeUrl(url)
    ? `<a href="${safeUrl(url)}" style="color:${c.red};text-decoration:underline">${escape(label)}</a>`
    : escape(label);
const chip = (label: string, soldOut = false) =>
  `<span style="display:inline-block;border:1px solid ${soldOut ? c.red : c.line};border-radius:4px;padding:1px 4px;margin:2px;font-size:14px;color:${soldOut ? c.red : c.line}">${escape(label)}</span>`;
const poster = (film: Film, width: number) => {
  const url = film.po?.startsWith("https://image.tmdb.org/")
    ? film.po.replace(/\/w\d+\//, "/w342/")
    : null;
  return url
    ? `<img src="${safeUrl(url)}" alt="" width="${width}" style="display:block;width:${width}px;max-width:${width}px;height:auto;border-radius:4px" />`
    : "";
};

export function digestHtml(
  digest: Digest,
  venues: Venue[],
  base: string,
  unsubscribe: string,
): string {
  const intro = `<tr><td style="padding:24px 20px"><h1 style="margin:0;font-size:24px;font-weight:500;line-height:1.3">${escape(digestSubject(digest))}</h1><p style="margin:12px 0 0;color:${c.muted}">Your next ten days at the cinema.</p></td></tr>`;
  const shared = digest.shared?.length
    ? `<tr><td style="padding:0 16px 20px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="${c.paper}" style="table-layout:fixed;color:${c.ink};border-radius:4px;border-top:3px solid ${c.brass}"><tr><td style="padding:16px 12px 12px"><div style="font-size:14px;letter-spacing:1px;text-transform:uppercase;color:${c.line};margin-bottom:6px">Your shared watchlist</div><h2 style="margin:0;font-size:20px;font-weight:500;line-height:1.3">See something with friends</h2><p style="font-size:16px;line-height:1.5;color:${c.line};margin:8px 0 0">${digest.shared.length === 1 ? "1 film on your watchlist is" : `${digest.shared.length} films on your watchlist are`} on friends’ lists too. Catch ${digest.shared.length === 1 ? "it" : "them"} in the next ten days.</p></td></tr><tr><td style="padding:0 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed">${digest.shared
        .slice(0, 6)
        .map(({ entry, usernames, friendCount }) => {
          const first = screeningLines(entry, venues)[0];
          return `<tr><td width="48" valign="top" style="padding:12px 0;border-top:1px solid ${c.brass}">${poster(entry.film, 36)}</td><td valign="top" style="padding:12px 0;border-top:1px solid ${c.brass};overflow-wrap:anywhere;word-wrap:break-word"><div style="font-size:18px;font-weight:500;line-height:1.4">${link(entry.film.ti, filmUrl(entry, base))}</div><div style="font-size:14px;line-height:1.5;color:${c.line};margin-top:4px">On the watchlists of ${escape(usernames.map((u) => `@${u}`).join(", "))}${friendCount > usernames.length ? ` and ${friendCount - usernames.length} more friends` : ""}</div>${first ? `<div style="font-size:14px;line-height:1.6;color:${c.line};margin-top:4px">${escape(first.label)}${first.soldOut ? ` ${chip("Sold out", true)}` : ""}</div>` : ""}</td></tr>`;
        })
        .join(
          "",
        )}</table></td></tr><tr><td style="padding:8px 12px 16px"><a href="${safeUrl(`${base}/watchlist?friends=1`)}" style="display:inline-block;background:${c.red};color:${c.paper};border-radius:4px;padding:12px 14px;font-size:16px;line-height:22px;text-decoration:none">View films in common &rarr;</a></td></tr></table></td></tr>`
    : "";
  const cards = digest.cards
    .map((entry) => {
      const lines = screeningLines(entry, venues).slice(0, 4);
      const remaining = entry.screenings.length - lines.reduce((sum, line) => sum + line.count, 0);
      return `<tr><td style="padding:0 16px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="${c.paper}" style="table-layout:fixed;color:${c.ink};border-radius:4px"><tr><td width="72" valign="top" style="padding:16px 8px 16px 12px">${poster(entry.film, 60)}</td><td valign="top" style="padding:16px 12px 16px 0;overflow-wrap:anywhere;word-wrap:break-word"><h2 style="margin:0;font-size:20px;line-height:1.3;font-weight:500">${link(entry.film.ti, filmUrl(entry, base))} ${flag(entry, digest.today) ? chip(flag(entry, digest.today)) : ""}</h2><div style="font-size:14px;color:${c.line};margin:8px 0 12px">${escape(info(entry.film))}</div>${lines
        .map(
          (line) =>
            `<div style="font-size:16px;line-height:1.55;margin-top:8px">${link(line.label, line.url)} ${displayFormats(
              line.formats,
            )
              .map((format) => chip(format))
              .join(
                "",
              )} ${line.soldOut ? chip("Sold out", true) : ""}${line.notes ? `<div style="font-size:14px;color:${c.line}">${escape(line.notes)}</div>` : ""}</div>`,
        )
        .join(
          "",
        )}${remaining ? `<div style="font-size:14px;margin-top:12px">${link(`+${remaining} more screenings`, filmUrl(entry, base))}</div>` : ""}</td></tr></table></td></tr>`;
    })
    .join("");
  const also = digest.also.length
    ? `<tr><td style="padding:12px 20px 24px"><h2 style="margin:0 0 12px;font-size:20px;font-weight:500">Also in the next ten days</h2><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="table-layout:fixed">${digest.also.map((entry) => `<tr><td width="36" valign="top" style="padding:8px 8px 8px 0">${poster(entry.film, 28)}</td><td style="padding:8px 0;overflow-wrap:anywhere"><a href="${safeUrl(filmUrl(entry, base))}" style="color:${c.fg}">${escape(entry.film.ti)}</a> ${entry.screenings.every((row) => row.soldOut) ? `<span style="color:${c.brass};font-size:14px">Sold out</span>` : ""}<div style="font-size:14px;color:${c.muted}">${escape(screeningLines({ ...entry, screenings: entry.screenings.slice(0, 1) }, venues)[0]!.label)}</div></td></tr>`).join("")}</table></td></tr>`
    : "";
  const footerLink = (label: string, url: string) =>
    `<a href="${safeUrl(url)}" style="color:${c.brass}">${escape(label)}</a>`;
  const footer = `${laterText(digest) ? `<p style="margin:0 0 12px">${escape(laterText(digest))}</p>` : ""}<p style="margin:0 0 12px">Screening data from ${footerLink("Clusterflick", "https://clusterflick.com")}. Availability can change; confirm with the cinema.</p>${footerLink("Unsubscribe", unsubscribe)} · ${footerLink("Change the day", `${base}/account#emails`)} · ${footerLink("Privacy", `${base}/privacy`)}`;
  return emailFrame(digestSubject(digest), base, `${intro}${shared}${cards}${also}`, footer);
}
