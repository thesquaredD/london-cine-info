import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { screeningKey, type CalendarInput } from "@readograph/core/calendar";
import {
  createCalendarExports,
  exportFileName,
  nativeEvent,
  withStableId,
  type ExportDevice,
} from "./export";

const digest = async (text: string) => createHash("sha256").update(text).digest("hex");
const input = (over: Partial<CalendarInput> = {}): CalendarInput => ({
  filmId: "harakiri",
  title: "Harakiri",
  venueId: "pcc",
  venueName: "Prince Charles Cinema",
  address: "7 Leicester Place, London",
  // 01:30 GMT on 25 October 2026, the second 01:30 of the repeated autumn hour.
  start: Date.UTC(2026, 9, 25, 1, 30),
  end: null,
  bookingUrl: "https://example.com/book",
  screen: "2",
  notes: "Q&A; with the director, in person",
  formats: ["35mm"],
  ...over,
});
function device(over: Partial<ExportDevice> = {}) {
  const files = new Map<string, string>();
  const base: ExportDevice = {
    editorAvailable: () => true,
    openEditor: vi.fn(async () => "done" as const),
    shareAvailable: vi.fn(async () => true),
    writeFile: vi.fn(async (name: string, text: string) => {
      files.set(name, text);
      return `file:///cache/calendar-export/${name}`;
    }),
    clearFiles: vi.fn(async () => files.clear()),
    share: vi.fn(async () => undefined),
    digest,
  };
  return { device: { ...base, ...over }, files };
}
const NOW = Date.UTC(2026, 11, 18, 12);

describe("calendar exports", () => {
  it("gives an unsaved screening the service's digest as its stable ID", async () => {
    const event = await withStableId(input(), digest);
    expect(event.id).toBe(await digest(screeningKey(input())));
    const saved = { ...input(), id: "a".repeat(64) };
    expect(await withStableId(saved, digest)).toBe(saved);
  });
  it("writes one .ics with exact UTC start, no end when unknown, escaping and a stable UID", async () => {
    const x = device();
    const exports = createCalendarExports(x.device, () => NOW);
    const result = await exports.shareIcs([input()]);
    expect(result).toEqual({ kind: "shared", message: "" });
    const text = x.files.get("readograph-screening.ics")!;
    expect(text).toContain("DTSTART:20261025T013000Z\r\n");
    expect(text).not.toContain("DTEND");
    // UID lines are folded at 75 octets; unfold before comparing.
    expect(text.replace(/\r\n /g, "")).toContain(
      `UID:${await digest(screeningKey(input()))}@london-cine.info`,
    );
    expect(text.replace(/\r\n /g, "")).toContain("Runtime unknown\\; no end time provided.");
    expect(text.replace(/\r\n /g, "")).toMatch(/Q&A\\; with the director\\, in person/);
    expect(text.split("\r\n").every((line) => new TextEncoder().encode(line).length <= 75)).toBe(
      true,
    );
    expect(x.device.share).toHaveBeenCalledWith(
      "file:///cache/calendar-export/readograph-screening.ics",
      "Share screening",
    );
  });
  it("keeps the same UID for the same screening whether saved or not", async () => {
    const x = device();
    const exports = createCalendarExports(x.device, () => NOW);
    await exports.shareIcs([input()]);
    const unsaved = x.files.get("readograph-screening.ics")!;
    await exports.shareIcs([await withStableId(input({ title: "Harakiri (saved copy)" }), digest)]);
    const saved = x.files.get("readograph-screening.ics")!;
    const uid = (text: string) => text.replace(/\r\n /g, "").match(/UID:(.+)\r\n/)![1];
    expect(uid(saved)).toBe(uid(unsaved));
  });
  it("exports every saved screening in one file, past included, and names it for many", async () => {
    const x = device();
    const exports = createCalendarExports(x.device, () => NOW);
    const past = { ...input({ start: NOW - 86_400_000, screen: "1" }), id: "b".repeat(64) };
    const upcoming = {
      ...input({ start: NOW + 86_400_000, end: NOW + 90_000_000 }),
      id: "c".repeat(64),
    };
    await exports.shareIcs([past, upcoming]);
    const text = x.files.get(exportFileName(2))!;
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(text).toContain("DTEND:");
    expect(x.device.clearFiles).toHaveBeenCalledBefore(x.device.writeFile as never);
  });
  it("does nothing for an empty export", async () => {
    const x = device();
    const result = await createCalendarExports(x.device).shareIcs([]);
    expect(result.kind).toBe("unavailable");
    expect(x.device.writeFile).not.toHaveBeenCalled();
  });
  it("reports an unavailable share sheet without writing a file", async () => {
    const x = device({ shareAvailable: vi.fn(async () => false) });
    const result = await createCalendarExports(x.device).shareIcs([input()]);
    expect(result).toEqual({
      kind: "unavailable",
      message: expect.stringMatching(/not available/),
    });
    expect(x.device.writeFile).not.toHaveBeenCalled();
  });
  it("reports a file failure and a share failure separately", async () => {
    const write = device({ writeFile: vi.fn(async () => Promise.reject(new Error("disk full"))) });
    expect((await createCalendarExports(write.device).shareIcs([input()])).message).toMatch(
      /could not be created/,
    );
    const share = device({ share: vi.fn(async () => Promise.reject(new Error("no app"))) });
    expect((await createCalendarExports(share.device).shareIcs([input()])).message).toMatch(
      /could not be shared/,
    );
  });
  it("ignores a second export while one is open", async () => {
    let finish!: () => void;
    const x = device({ share: vi.fn(() => new Promise<void>((resolve) => (finish = resolve))) });
    const exports = createCalendarExports(x.device);
    const first = exports.shareIcs([input()]);
    await vi.waitFor(() => expect(x.device.share).toHaveBeenCalled());
    expect(await exports.shareIcs([input()])).toEqual({ kind: "canceled", message: "" });
    finish();
    expect((await first).kind).toBe("shared");
  });
});

describe("phone calendar editor", () => {
  it("pre-fills title, place, notes, the exact start and no end when the runtime is unknown", () => {
    const event = nativeEvent(input());
    expect(event.startDate.toISOString()).toBe("2026-10-25T01:30:00.000Z");
    expect(event).not.toHaveProperty("endDate");
    expect(event.location).toBe("Prince Charles Cinema, 7 Leicester Place, London");
    expect(event.notes).toMatch(/End time unknown/);
    expect(event.notes).toContain("Screen 2");
    expect(event.notes).toContain("https://example.com/book");
    expect(event.timeZone).toBe("Europe/London");
    const known = nativeEvent(input({ end: Date.UTC(2026, 9, 25, 3, 45) }));
    expect(known.endDate!.toISOString()).toBe("2026-10-25T03:45:00.000Z");
    expect(known.notes).toMatch(/estimated from the film runtime/);
  });
  it("distinguishes saved, cancelled, opened-only and failure", async () => {
    const outcome = async (over: Partial<ExportDevice>, item = input()) =>
      createCalendarExports(device(over).device).addToPhoneCalendar(item);
    expect(await outcome({ openEditor: vi.fn(async () => "saved" as const) })).toEqual({
      kind: "added",
      message: "Added to your phone calendar.",
    });
    expect(await outcome({ openEditor: vi.fn(async () => "canceled" as const) })).toEqual({
      kind: "canceled",
      message: "",
    });
    const opened = await outcome({ openEditor: vi.fn(async () => "done" as const) });
    expect(opened.kind).toBe("opened");
    expect(opened.message).toMatch(/end time is unknown/);
    expect(
      (await outcome({ openEditor: vi.fn(async () => Promise.reject(new Error("no activity"))) }))
        .kind,
    ).toBe("failed");
    const old = device({ editorAvailable: () => false });
    const result = await createCalendarExports(old.device).addToPhoneCalendar(input());
    expect(result.kind).toBe("unavailable");
    expect(old.device.openEditor).not.toHaveBeenCalled();
  });
});

describe("device exports and saved screenings", () => {
  it("never call the account service or change saved screenings", async () => {
    const { createCalendarStore } = await import("./store");
    const request = vi.fn(async () => ({ screenings: [] }));
    const store = createCalendarStore(() => NOW);
    await store.setAccount({ userId: "a", generation: 1, request: request as never });
    const before = store.getState();
    request.mockClear();
    const exports = createCalendarExports(device().device, () => NOW);
    await exports.addToPhoneCalendar(input());
    await exports.shareIcs([input()]);
    expect(request).not.toHaveBeenCalled();
    expect(store.getState()).toBe(before);
  });
});
