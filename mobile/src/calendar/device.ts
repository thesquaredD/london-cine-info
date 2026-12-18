import { Platform } from "react-native";
import { createEventInCalendarAsync } from "expo-calendar/legacy";
import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { createCalendarExports, type ExportDevice } from "./export";

const folder = () => new Directory(Paths.cache, "calendar-export");

/**
 * The phone's side of 04B. The add-event screen is the system's own (`createEventInCalendarAsync`):
 * on Android an ACTION_INSERT intent and on iOS 17+ EKEventEditViewController, neither of which
 * needs a calendar permission, so the app never requests one and never reads calendars. iOS
 * 16 would need full calendar access for the same screen; there the app offers the `.ics` file
 * instead. Export files live in the cache folder and are removed before the next export.
 */
export const deviceExports: ExportDevice = {
  editorAvailable: () =>
    Platform.OS === "android" ||
    (Platform.OS === "ios" && Number.parseInt(String(Platform.Version), 10) >= 17),
  openEditor: async (event) => {
    const result = await createEventInCalendarAsync(event, { startNewActivityTask: false });
    return result.action as "saved" | "canceled" | "deleted" | "done";
  },
  shareAvailable: () => Sharing.isAvailableAsync(),
  writeFile: async (name, text) => {
    const directory = folder();
    if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
    const file = new File(directory, name);
    if (file.exists) file.delete();
    file.create();
    file.write(text, { encoding: "utf8" });
    return file.uri;
  },
  clearFiles: async () => {
    const directory = folder();
    if (directory.exists) directory.delete();
  },
  share: (uri, title) =>
    Sharing.shareAsync(uri, {
      mimeType: "text/calendar",
      UTI: "com.apple.ical.ics",
      dialogTitle: title,
    }),
  digest: (text) => digestStringAsync(CryptoDigestAlgorithm.SHA256, text),
};

export const calendarExports = createCalendarExports(deviceExports);
