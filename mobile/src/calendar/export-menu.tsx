import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Platform } from "react-native";
import { ChoiceSheet, showIosChoices, type Choice } from "@/ui/choice-sheet";
import type { ExportOutcome } from "./export";

type Menu = { title: string; message: string; choices: Choice[] };

/**
 * One action sheet at a time (native ActionSheetIOS on iOS, the bottom sheet on Android), and
 * the outcome of the export it started. A choice runs only after the sheet has gone: the
 * Android sheet is unmounted first and the work starts on a later frame, so the system
 * calendar editor or share sheet never opens underneath an app sheet.
 */
export function useActionMenu(): {
  present: (menu: Menu) => void;
  sheet: ReactNode;
  outcome: ExportOutcome | null;
  run: (work: () => Promise<ExportOutcome>) => void;
  clear: () => void;
} {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [outcome, setOutcome] = useState<ExportOutcome | null>(null);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const later = (work: () => void) =>
    requestAnimationFrame(() => requestAnimationFrame(() => work()));
  const present = useCallback((next: Menu) => {
    const choices = next.choices.map((choice) => ({
      ...choice,
      onPress: () => later(choice.onPress),
    }));
    if (Platform.OS === "ios") showIosChoices(next.title, next.message, choices);
    else setMenu({ ...next, choices });
  }, []);
  const run = useCallback((work: () => Promise<ExportOutcome>) => {
    setOutcome(null);
    void work().then((result) => {
      if (mounted.current) setOutcome(result.message ? result : null);
    });
  }, []);
  const sheet = menu ? (
    <ChoiceSheet
      visible
      title={menu.title}
      message={menu.message}
      choices={menu.choices}
      onClose={() => setMenu(null)}
    />
  ) : null;
  return { present, sheet, outcome, run, clear: () => setOutcome(null) };
}

/** The sheet's message for adding one screening to a phone calendar. */
export const COPY_NOTE =
  "Adds a copy to your phone. It is not linked to Readograph: removing a saved screening, signing out or deleting your account does not remove it.";
