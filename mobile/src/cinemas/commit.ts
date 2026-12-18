import type { ViewState } from "@readograph/core/catalogue";
import { myCinemasChanges } from "./my-cinemas";
import type { CinemasStore } from "./store";

/** The list store that opened the picker: Films home or one Discover category. */
export type PickerTarget = {
  getState: () => ViewState;
  update: (changes: Partial<ViewState>) => void;
};

export type CommitResult = "saved" | "conflict" | "failed" | "blocked";

/**
 * Save from the picker. The draft is saved against the version it was started from, so a newer
 * set from another device produces a 409 rather than being overwritten. On success the change
 * goes to `target` (the store that opened the picker), even if the sheet was closed meanwhile,
 * because the reader tapped Save. The store reports no success for a save that an identity
 * change overtook, so another account's or the guest's result never reaches the list.
 */
export async function commitPicker(
  cinemas: CinemasStore,
  draft: readonly string[],
  baseVersion: number | null,
  target: PickerTarget,
): Promise<CommitResult> {
  if (!cinemas.edit([...draft])) return "blocked";
  const ok = await cinemas.save(baseVersion ?? undefined);
  if (ok) {
    target.update(myCinemasChanges(target.getState(), draft));
    return "saved";
  }
  return cinemas.getState().conflict ? "conflict" : "failed";
}
