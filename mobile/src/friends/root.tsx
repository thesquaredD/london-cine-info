import type { ReactNode } from "react";
import { FriendsProvider } from "./provider";
import { TogetherProvider } from "./together";
import { TogetherSheet } from "./together-sheet";

/**
 * Friends' providers, above the tabs and the Android Filters modal so Films and its sheet read
 * the same friends, public lists and comparison: saved friendships (06A) and Find a film
 * together (06B).
 */
export function FriendsRoot({ children }: { children: ReactNode }) {
  return (
    <FriendsProvider>
      <TogetherProvider sheet={TogetherSheet}>{children}</TogetherProvider>
    </FriendsProvider>
  );
}
