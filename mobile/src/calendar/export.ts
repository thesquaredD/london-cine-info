import {
  screeningKey,
  type CalendarInput,
  type CalendarScreening,
} from "@readograph/core/calendar";
import { calendarFile } from "@readograph/core/ical";
import { screenLabel } from "../films/present";

/**
 * Phone-calendar and `.ics` exports (plan 04B), with the device behind small adapters so the
 * rules are tested without native modules. Nothing here touches the saved-screenings store:
 * a device export never saves, removes or changes a Readograph plan, and needs no account.
 */

/** SHA-256 hex of a string (expo-crypto on the phone, node:crypto in tests). */
export type Digest = (text: string) => Promise<string>;

/**
 * A screening with the stable ID the service would give it: a saved screening keeps its own;
 * an unsaved one gets the same digest of `screeningKey`, so the `.ics` UID matches if it is
 * saved later (the website's single-screening download does the same).
 */
export async function withStableId(
  item: CalendarInput | CalendarScreening,
  digest: Digest,
): Promise<CalendarScreening> {
  if ("id" in item && /^[a-f0-9]{64}$/.test(item.id)) return item;
  return { ...item, id: await digest(screeningKey(item)) };
}

export function exportFileName(count: number): string {
  return count === 1 ? "readograph-screening.ics" : "readograph-saved-screenings.ics";
}

/** What the phone's own add-event screen is pre-filled with. Times are exact instants. */
export type NativeEvent = {
  title: string;
  startDate: Date;
  /** Omitted when the runtime is unknown: the calendar app then proposes its own end. */
  endDate?: Date;
  location: string;
  notes: string;
  url: string;
  timeZone: "Europe/London";
};

export function nativeEvent(item: CalendarInput): NativeEvent {
  const notes = [
    item.formats.filter((format) => format !== "standard").join(" · "),
    screenLabel(item.screen) ?? "",
    item.notes ?? "",
    item.end !== null
      ? "End time is estimated from the film runtime; introductions and adverts may change it."
      : "End time unknown: the runtime is not listed, so check the end before saving.",
    `Book or check details: ${item.bookingUrl}`,
    "Added from Readograph. These details are a copy; confirm programme changes with the cinema.",
  ]
    .filter(Boolean)
    .join("\n");
  return {
    title: item.title,
    startDate: new Date(item.start),
    ...(item.end !== null ? { endDate: new Date(item.end) } : {}),
    location: [item.venueName, item.address].filter(Boolean).join(", "),
    notes,
    url: item.bookingUrl,
    timeZone: "Europe/London",
  };
}

/** How the system add-event screen ended, as far as the platform says. */
export type EditorResult = "saved" | "canceled" | "deleted" | "done";
export type ExportDevice = {
  /** False where the system editor would need a calendar permission (iOS before 17). */
  editorAvailable: () => boolean;
  openEditor: (event: NativeEvent) => Promise<EditorResult>;
  shareAvailable: () => Promise<boolean>;
  /** Writes a UTF-8 file in a temporary folder and returns its URI. */
  writeFile: (name: string, text: string) => Promise<string>;
  /** Removes earlier export files; called before each new export, never during a share. */
  clearFiles: () => Promise<void>;
  share: (uri: string, title: string) => Promise<void>;
  digest: Digest;
};

export type ExportOutcome = {
  kind: "added" | "opened" | "canceled" | "shared" | "unavailable" | "failed";
  /** Shown to the reader; empty when nothing needs saying (a cancelled share). */
  message: string;
};

export function createCalendarExports(device: ExportDevice, now: () => number = Date.now) {
  let busy = false;
  const once = async (work: () => Promise<ExportOutcome>): Promise<ExportOutcome> => {
    if (busy) return { kind: "canceled", message: "" };
    busy = true;
    try {
      return await work();
    } finally {
      busy = false;
    }
  };
  return {
    /** Opens the phone's own add-event screen; the reader chooses the calendar and confirms. */
    addToPhoneCalendar: (item: CalendarInput) =>
      once(async () => {
        if (!device.editorAvailable())
          return {
            kind: "unavailable",
            message:
              "This phone's calendar needs a newer system version to add events from apps. Share the .ics file instead.",
          };
        let result: EditorResult;
        try {
          result = await device.openEditor(nativeEvent(item));
        } catch {
          return {
            kind: "failed",
            message:
              "No calendar app could open this screening. Share the .ics file instead, or install a calendar app.",
          };
        }
        if (result === "saved") return { kind: "added", message: "Added to your phone calendar." };
        if (result === "canceled" || result === "deleted") return { kind: "canceled", message: "" };
        // Android only reports that its calendar app was opened, not whether the event was saved.
        return {
          kind: "opened",
          message:
            item.end === null
              ? "Your calendar app was opened. The end time is unknown, so check the end it suggests."
              : "Your calendar app was opened. Check it if you are not sure the event was saved.",
        };
      }),
    /** Shares one or more screenings as a single `.ics` file through the system share sheet. */
    shareIcs: (items: readonly (CalendarInput | CalendarScreening)[]) =>
      once(async () => {
        if (!items.length)
          return { kind: "unavailable", message: "There are no saved screenings to export." };
        if (!(await device.shareAvailable().catch(() => false)))
          return {
            kind: "unavailable",
            message: "Sharing files is not available on this phone.",
          };
        let uri: string;
        try {
          const events = await Promise.all(items.map((item) => withStableId(item, device.digest)));
          await device.clearFiles().catch(() => undefined);
          uri = await device.writeFile(exportFileName(items.length), calendarFile(events, now()));
        } catch {
          return {
            kind: "failed",
            message:
              "The calendar file could not be created. Check your phone's free space and try again.",
          };
        }
        try {
          await device.share(
            uri,
            items.length === 1 ? "Share screening" : "Share saved screenings",
          );
        } catch {
          return {
            kind: "failed",
            message: "The calendar file could not be shared. Please try again.",
          };
        }
        // The share sheet does not say whether an app was chosen; claim nothing.
        return { kind: "shared", message: "" };
      }),
  };
}
export type CalendarExports = ReturnType<typeof createCalendarExports>;
