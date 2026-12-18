import { describe, expect, it } from "vitest";
import { screeningKey, validCalendarInput } from "@readograph/core/calendar";
import { calendarInput } from "./input";

const row = {
  venue: "prince-charles",
  time: Date.UTC(2026, 11, 26, 20, 0),
  bookingUrl: "https://example.com/book/1",
  screen: "2",
  notes: "Introduced by the director",
  formats: ["35mm", "standard"],
};
const venue = { name: "Prince Charles Cinema", address: "7 Leicester Place, London WC2H 7BY" };
const film = { id: "harakiri", title: "Harakiri", runtime: 135 };

describe("calendarInput", () => {
  it("uses the exact UTC start, catalogue names, address, booking link, raw screen and notes", () => {
    const input = calendarInput(film, row, venue)!;
    expect(input).toEqual({
      filmId: "harakiri",
      title: "Harakiri",
      venueId: "prince-charles",
      venueName: "Prince Charles Cinema",
      address: venue.address,
      start: row.time,
      end: row.time + 135 * 60_000,
      bookingUrl: row.bookingUrl,
      screen: "2",
      notes: "Introduced by the director",
      formats: ["35mm", "standard"],
    });
    expect(validCalendarInput(input)).toBe(true);
  });
  it("keeps an unknown or non-positive runtime as an unknown end", () => {
    expect(calendarInput({ ...film, runtime: null }, row, venue)!.end).toBeNull();
    expect(calendarInput({ ...film, runtime: undefined }, row, venue)!.end).toBeNull();
    expect(calendarInput({ ...film, runtime: 0 }, row, venue)!.end).toBeNull();
    expect(calendarInput({ ...film, runtime: -5 }, row, venue)!.end).toBeNull();
  });
  it("leaves the end unknown for a programme longer than the service's 24-hour limit", () => {
    const day = calendarInput({ ...film, runtime: 1440 }, row, venue)!;
    expect(day.end).toBe(row.time + 86_400_000);
    const long = calendarInput({ ...film, runtime: 1441 }, row, venue)!;
    expect(long.end).toBeNull();
    expect(validCalendarInput(long)).toBe(true);
  });
  it("keeps differing screens distinct and the same screening identical from any source", () => {
    const one = calendarInput(film, row, venue)!;
    const sameFromEvents = calendarInput(
      { id: "harakiri", title: "Harakiri — Q&A", runtime: null },
      row,
      venue,
    )!;
    const otherScreen = calendarInput(film, { ...row, screen: "Screen 2" }, venue)!;
    const noScreen = calendarInput(film, { ...row, screen: null }, venue)!;
    expect(screeningKey(one)).toBe(screeningKey(sameFromEvents));
    expect(new Set([one, otherScreen, noScreen].map(screeningKey)).size).toBe(3);
  });
  it("falls back to the venue ID and an empty address when the cinema is not listed", () => {
    const input = calendarInput(film, row, undefined)!;
    expect(input.venueName).toBe("prince-charles");
    expect(input.address).toBe("");
  });
  it("removes control characters and trims over-long notes so the service accepts them", () => {
    const input = calendarInput(film, { ...row, notes: "a\u0007b\n" + "x".repeat(3000) }, venue)!;
    expect(input.notes!.startsWith("ab\n")).toBe(true);
    expect(input.notes!.length).toBe(2000);
    expect(validCalendarInput(input)).toBe(true);
  });
  it("returns null when the booking link would be rejected", () => {
    expect(calendarInput(film, { ...row, bookingUrl: "javascript:alert(1)" }, venue)).toBeNull();
    expect(calendarInput(film, { ...row, bookingUrl: "" }, venue)).toBeNull();
  });
  it("never cuts a surrogate pair in half when trimming long text", () => {
    for (let pad = 490; pad <= 510; pad++) {
      const title = "a".repeat(pad) + "🎬".repeat(10);
      const input = calendarInput({ ...film, title }, row, venue);
      if (!input) continue;
      expect(input.title).not.toMatch(/[\ud800-\udbff]$/);
      expect(validCalendarInput(input)).toBe(true);
    }
  });
});
