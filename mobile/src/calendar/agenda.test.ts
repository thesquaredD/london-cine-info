import { afterEach, describe, expect, it } from "vitest";
import type { CalendarScreening } from "@readograph/core/calendar";
import { agendaDays, agendaHeading, agendaTime, nextBoundary } from "./agenda";

const saved = (id: string, start: number): CalendarScreening => ({
  id: id.padEnd(64, "0"),
  filmId: "film",
  title: id,
  venueId: "venue",
  venueName: "Cinema",
  address: "",
  start,
  end: null,
  bookingUrl: "https://example.com",
  screen: null,
  notes: null,
  formats: [],
});
const ids = (days: ReturnType<typeof agendaDays>) =>
  days.map((day) => [day.date, day.screenings.map((item) => item.title)]);
const originalTz = process.env.TZ;
afterEach(() => {
  process.env.TZ = originalTz;
});

describe("agendaDays", () => {
  const now = Date.UTC(2026, 11, 18, 12, 0);
  const list = [
    saved("c", Date.UTC(2026, 11, 20, 18, 0)),
    saved("a", Date.UTC(2026, 11, 19, 20, 0)),
    saved("b", Date.UTC(2026, 11, 19, 14, 0)),
    saved("p1", Date.UTC(2026, 11, 10, 20, 0)),
    saved("p2", Date.UTC(2026, 11, 12, 20, 0)),
  ];
  it("lists Upcoming soonest first and Past most recent first, by London day", () => {
    expect(ids(agendaDays(list, "upcoming", now))).toEqual([
      ["2026-12-19", ["b", "a"]],
      ["2026-12-20", ["c"]],
    ]);
    expect(ids(agendaDays(list, "past", now))).toEqual([
      ["2026-12-12", ["p2"]],
      ["2026-12-10", ["p1"]],
    ]);
  });
  it("moves a screening into Past at its start instant, exactly once", () => {
    const start = Date.UTC(2026, 11, 19, 14, 0);
    const one = [saved("x", start)];
    expect(ids(agendaDays(one, "upcoming", start - 1))).toHaveLength(1);
    expect(ids(agendaDays(one, "upcoming", start))).toHaveLength(0);
    expect(ids(agendaDays(one, "past", start))).toHaveLength(1);
    expect(nextBoundary(one, start - 1)).toBe(start);
    expect(nextBoundary(one, start)).toBeNull();
  });
  it("groups by London midnight whatever the device's time zone", () => {
    process.env.TZ = "America/Los_Angeles";
    // 00:30 London on 1 July is 23:30 UTC on 30 June (BST) and 16:30 in Los Angeles.
    const late = saved("late", Date.UTC(2026, 5, 30, 23, 30));
    const days = agendaDays([late], "upcoming", Date.UTC(2026, 5, 1));
    expect(days[0]!.date).toBe("2026-07-01");
    expect(agendaTime(late.start)).toBe("00:30");
  });
  it("keeps both screenings in the repeated autumn hour, in instant order", () => {
    // 25 October 2026: 01:30 London happens twice (01:30 BST = 00:30 UTC, 01:30 GMT = 01:30 UTC).
    const first = saved("first", Date.UTC(2026, 9, 25, 0, 30));
    const second = saved("second", Date.UTC(2026, 9, 25, 1, 30));
    const days = agendaDays([second, first], "upcoming", Date.UTC(2026, 9, 1));
    expect(ids(days)).toEqual([["2026-10-25", ["first", "second"]]]);
    expect([agendaTime(first.start), agendaTime(second.start)]).toEqual(["01:30", "01:30"]);
  });
});

describe("agendaHeading", () => {
  it("omits the current year and shows other years", () => {
    const now = Date.UTC(2026, 11, 18);
    expect(agendaHeading("2026-12-26", now)).toBe("Saturday, 26 December");
    expect(agendaHeading("2027-01-02", now)).toBe("Saturday, 2 January 2027");
  });
});
